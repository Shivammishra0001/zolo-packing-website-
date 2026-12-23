// WhatsApp sales automation on top of the assistant: product cards with
// buttons, "more options", bulk-quote and custom-packaging leads (as RFQs in
// the existing quotation module), and a hand-off to the sales team.
//
// Nothing here invents a product, price or stock figure: cards show catalogue
// rows only, "more options" text comes from describeProduct(), and a lead is a
// quotation REQUEST that the sales team prices in the existing RFQ module.
import { randomBytes } from "node:crypto";
import { prisma } from "../lib/prisma.mjs";
import { ensureWhatsAppCustomer } from "./crm.mjs";
import { createRfq } from "./rfq.mjs";
import { describeProduct, searchProducts } from "./whatsapp-context.mjs";
import { interactiveButtons } from "./whatsapp.mjs";
import { tappedId } from "./waste-pickup/flow.mjs";
import { advanceStage } from "./whatsapp-leads.mjs";

const SALES_INTENTS = new Set(["product_enquiry", "price_enquiry", "place_order", "custom_packaging"]);
const MAX_CARD_PRODUCTS = 3;
const MAX_REQUIREMENT_CHARS = 600;
const MAX_INTERACTIVE_BODY = 1000;
const RECENT_DAYS = 30;
const MS_PER_DAY = 86_400_000;
const LIST_LIMIT = 50;

export const salesIds = {
  quote: (t) => `sl:quote:${t}`,
  custom: (t) => `sl:custom:${t}`,
  more: (t) => `sl:more:${t}`,
  human: (t) => `sl:human:${t}`,
};
const parseSalesId = (id) => {
  const m = /^sl:(quote|custom|more|human):([A-Za-z0-9_-]{6,32})$/.exec(String(id ?? ""));
  return m ? { action: m[1], token: m[2] } : null;
};
const newToken = () => randomBytes(9).toString("base64url");

/** Public HTTPS image only: WhatsApp fetches it from Meta's servers. */
const publicImage = (products) => products.map((p) => p.image).find((u) => typeof u === "string" && u.startsWith("https://")) ?? null;

const NEXT_STEP_PROMPT = "What would you like to do next?";

/**
 * Message(s) for a sales reply: `text` (shown and stored in the history), the
 * buttons, and `rec` — stored on the outbound row (raw.rec) so a later tap can
 * act on it. WhatsApp caps an interactive body at 1024 characters, so a longer
 * text goes first as plain text and the buttons follow under a short prompt.
 */
function salesMessages(text, list, imageUrl, rec) {
  if (text.length <= MAX_INTERACTIVE_BODY) return [{ body: text, payload: interactiveButtons(text, list, { imageUrl }), rec }];
  return [{ body: text }, { body: NEXT_STEP_PROMPT, payload: interactiveButtons(NEXT_STEP_PROMPT, list, { imageUrl }), rec }];
}

const productButtons = (token) => [[salesIds.quote(token), "Get bulk quote"], [salesIds.more(token), "More options"], [salesIds.human(token), "Talk to sales"]];
const customButtons = (token) => [[salesIds.custom(token), "Custom quote"], [salesIds.human(token), "Talk to sales"]];

/**
 * How to send the assistant's reply. Catalogue matches: the reply with the top
 * product's image and Bulk quote / More options / Talk to sales. A buying
 * question with no match: Custom quote / Talk to sales. Any other intent, or a
 * reply that hands off to a person: null (the caller sends plain text as before).
 */
export function assistantMessages(answer, requirement) {
  if (!SALES_INTENTS.has(answer.intent) || answer.handoff) return null;
  const products = (answer.products ?? []).slice(0, MAX_CARD_PRODUCTS);
  const token = newToken();
  const ids = products.map((p) => p.id);
  const rec = { token, intent: answer.intent, products: ids, shown: ids, quantity: answer.quantity ?? null, requirement: String(requirement ?? "").slice(-MAX_REQUIREMENT_CHARS) };
  return products.length
    ? salesMessages(answer.reply, productButtons(token), publicImage(products), rec)
    : salesMessages(answer.reply, customButtons(token), null, rec);
}

/** The sales button tapped in this turn's last message, if any. */
export const salesTap = (pending) => parseSalesId(tappedId(pending[pending.length - 1]));

/** The recommendation a button belongs to, only within THIS conversation. */
const findRec = (conversationId, token) =>
  prisma.whatsAppMessage.findFirst({
    where: { conversationId, direction: "OUTBOUND", raw: { path: ["rec", "token"], equals: token } },
    select: { id: true, raw: true, createdAt: true },
  });

async function customerFor(conversation) {
  const user = await prisma.$transaction((tx) => ensureWhatsAppCustomer(tx, conversation, "whatsapp_sales"));
  if (!conversation.userId) await prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { userId: user.id } });
  return user;
}

const isUniqueViolation = (e) => e?.code === "P2002";

// RFQ notes and specs are shown to matched sellers, so contact details the
// customer typed into WhatsApp are removed before they are stored there.
const PHONE_RE = /\+?\d[\d\s-]{8,}\d/g;
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
export const redactContacts = (text) => String(text ?? "").replace(EMAIL_RE, "[email removed]").replace(PHONE_RE, "[number removed]");

/**
 * One RFQ per recommendation and action: a double tap returns the first one.
 * Not auto-matched to sellers: the sales team reviews a WhatsApp lead first and
 * matches it from the quotation page (POST /admin/rfqs/:id/match).
 */
async function createLead(conversation, rec, kind) {
  const sourceRef = `wa:${rec.token}:${kind}`;
  const existing = await prisma.rfq.findUnique({ where: { sourceRef }, select: { rfqNumber: true } });
  if (existing) return { rfqNumber: existing.rfqNumber, duplicate: true };
  const user = await customerFor(conversation);
  const requirement = redactContacts(rec.requirement);
  const qty = Number.isInteger(rec.quantity) && rec.quantity > 0 ? rec.quantity : null;
  let items;
  if (kind === "quote" && rec.products.length) {
    const rows = await prisma.product.findMany({ where: { id: { in: rec.products } }, select: { id: true, name: true, moq: true } });
    items = rows.map((p) => ({
      productId: p.id, quantity: qty && qty >= p.moq ? qty : p.moq, unit: "pcs",
      notes: qty ? (qty >= p.moq ? `Customer asked for ${qty} pcs on WhatsApp.` : `Customer asked for ${qty} pcs; below the ${p.moq} pcs minimum.`) : `Quantity not stated on WhatsApp; minimum order (${p.moq} pcs) used — confirm with the customer.`,
    }));
  } else {
    // Not in the catalogue: a sourcing / custom packaging enquiry, never an invented listing.
    items = [{ productName: "Custom packaging (WhatsApp enquiry)", quantity: qty ?? 1, unit: qty ? "pcs" : "to confirm", specs: { requirement }, notes: qty ? null : "Quantity not stated — confirm with the customer." }];
  }
  try {
    const rfq = await createRfq(user.id, {
      items, title: kind === "quote" ? "WhatsApp bulk quote request" : "WhatsApp custom packaging enquiry",
      notes: `From the WhatsApp assistant. Customer said: “${requirement}”`, source: "whatsapp", sourceRef, autoMatch: false,
    });
    return { rfqNumber: rfq.rfqNumber, duplicate: false };
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const again = await prisma.rfq.findUnique({ where: { sourceRef }, select: { rfqNumber: true } });
    return { rfqNumber: again?.rfqNumber ?? null, duplicate: true };
  }
}

const leadText = (rfqNumber, kind) =>
  `Thank you! Your ${kind === "quote" ? "quotation" : "custom packaging"} request ${rfqNumber} is with our sales team. They will send the quote here or by email. Prices depend on size, quantity and printing.\n` +
  `धन्यवाद! आपकी रिक्वेस्ट ${rfqNumber} हमारी सेल्स टीम को मिल गई है।`;

const NO_MORE_TEXT = "We have no more matching products in our catalogue. Our team can source or make it for you.";

function moreOptionsMessages(products, quantity, linkBase, rec) {
  if (!products.length) return salesMessages(NO_MORE_TEXT, customButtons(rec.token), null, rec);
  const text = ["More options from our catalogue:", ...products.map((p) => describeProduct(p, quantity, linkBase).text.replace(/^- /, "• "))].join("\n\n");
  return salesMessages(text, productButtons(rec.token), publicImage(products.map((p) => ({ image: p.images?.[0] }))), rec);
}

/**
 * Handle a sales button tap. Returns undefined when the turn has none, null
 * for a repeated tap that was already answered.
 * @param deps.send    (conversation, [{ body, payload?, rec? }], meta) => send result
 * @param deps.handOff (conversation, preview) => void
 */
export async function handleSalesTurn(conversation, pending, { send, handOff }) {
  const tap = salesTap(pending);
  if (!tap) return undefined;
  const row = await findRec(conversation.id, tap.token);
  const rec = row?.raw?.rec;
  const meta = { intent: `sales_${tap.action}` };
  if (!rec) return send(conversation, [{ body: EXPIRED_TEXT }], meta);

  if (tap.action === "human") {
    const sent = await send(conversation, [{ body: HUMAN_TEXT }], meta);
    await handOff(conversation, `Sales: ${rec.requirement}`);
    return sent;
  }
  if (tap.action === "quote" || tap.action === "custom") {
    const lead = await createLead(conversation, rec, tap.action);
    if (lead.duplicate) return null; // the first tap already answered
    await advanceStage(conversation, "QUOTATION_REQUESTED", `rfq:${lead.rfqNumber}`);
    return send(conversation, [{ body: leadText(lead.rfqNumber, tap.action) }], meta);
  }
  // more: the next catalogue matches for the same requirement, never repeating one shown.
  const { products, quantity, linkBase } = await searchProducts(rec.requirement, { exclude: rec.shown });
  const next = products.slice(0, MAX_CARD_PRODUCTS);
  const ids = next.map((p) => p.id);
  const nextRec = { ...rec, token: newToken(), products: ids.length ? ids : rec.products, shown: [...rec.shown, ...ids] };
  return send(conversation, moreOptionsMessages(next, quantity ?? rec.quantity, linkBase, nextRec), meta);
}

const EXPIRED_TEXT = "That option has expired. Please tell us what packaging you need and we will suggest products again.";
const HUMAN_TEXT = "Our sales team will reply here soon.\nहमारी सेल्स टीम जल्द ही यहाँ जवाब देगी।";

// ---------------------------------------------------------------------------
// Admin: recommendation log, leads and conversions
// ---------------------------------------------------------------------------
const maskPhone = (p) => (p && p.length > 4 ? `•••• ${p.slice(-4)}` : p ?? "");

const REC_INTENTS = [...SALES_INTENTS, "sales_more"];

/** First order per recommendation: same customer, placed after it, containing a recommended product. */
async function conversions(recs, since) {
  const userIds = [...new Set(recs.map((r) => r.conversation.userId).filter(Boolean))];
  if (!userIds.length) return new Map();
  const orders = await prisma.order.findMany({
    where: { userId: { in: userIds }, placedAt: { gte: since } }, orderBy: { placedAt: "asc" },
    select: { orderNumber: true, userId: true, placedAt: true, items: { select: { productId: true } } },
  });
  const result = new Map();
  for (const r of recs) {
    const wanted = new Set(r.raw.rec.products ?? []);
    const hit = orders.find((o) => o.userId === r.conversation.userId && o.placedAt >= r.createdAt && o.items.some((i) => wanted.has(i.productId)));
    if (hit) result.set(r.id, hit.orderNumber);
  }
  return result;
}

const leadKind = (sourceRef) => (sourceRef?.endsWith(":custom") ? "custom" : "quote");

export async function salesOverview() {
  const since = new Date(Date.now() - RECENT_DAYS * MS_PER_DAY);
  const rows = await prisma.whatsAppMessage.findMany({
    where: { direction: "OUTBOUND", intent: { in: REC_INTENTS }, createdAt: { gte: since } },
    orderBy: { createdAt: "desc" }, take: LIST_LIMIT * 2,
    select: { id: true, createdAt: true, status: true, intent: true, raw: true, conversation: { select: { id: true, phone: true, contactName: true, userId: true } } },
  });
  const recs = rows.filter((r) => r.raw?.rec?.token).slice(0, LIST_LIMIT);
  const productIds = [...new Set(recs.flatMap((r) => r.raw.rec.products ?? []))];
  const [productRows, leads, orderByRec] = await Promise.all([
    prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, sku: true } }),
    prisma.rfq.findMany({
      where: { source: "whatsapp", createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: LIST_LIMIT,
      select: { id: true, rfqNumber: true, status: true, title: true, sourceRef: true, createdAt: true, user: { select: { firstName: true, lastName: true } }, items: { select: { productName: true, quantity: true, unit: true } } },
    }),
    conversions(recs, since),
  ]);
  const products = new Map(productRows.map((p) => [p.id, p]));
  const leadByToken = new Map(leads.map((l) => [l.sourceRef?.split(":")[1], l]));

  const log = recs.map((r) => {
    const { rec } = r.raw;
    const lead = leadByToken.get(rec.token);
    return {
      id: r.id, at: r.createdAt, delivery: r.status, intent: rec.intent ?? r.intent, requirement: rec.requirement,
      customer: { name: r.conversation.contactName ?? null, phone: maskPhone(r.conversation.phone), conversationId: r.conversation.id },
      products: (rec.products ?? []).map((id) => products.get(id)).filter(Boolean),
      lead: lead ? { id: lead.id, rfqNumber: lead.rfqNumber, status: lead.status } : null,
      order: orderByRec.get(r.id) ?? null,
    };
  });
  const custom = leads.filter((l) => leadKind(l.sourceRef) === "custom").length;
  return {
    days: RECENT_DAYS,
    totals: { recommendations: log.length, quoteRequests: leads.length - custom, customLeads: custom, ordersAfterRecommendation: log.filter((l) => l.order).length },
    catalogue: catalogueStatus(),
    leads: leads.map((l) => ({
      id: l.id, rfqNumber: l.rfqNumber, status: l.status, title: l.title, kind: leadKind(l.sourceRef), createdAt: l.createdAt,
      customer: [l.user?.firstName, l.user?.lastName].filter(Boolean).join(" "), items: l.items,
    })),
    log,
  };
}

/**
 * Native Meta catalogue: not connected. Kapso's API can SEND catalogue messages
 * but does not expose catalogue management, and no catalogue id / Commerce
 * token is configured, so product cards use images + website links instead.
 */
export function catalogueStatus() {
  const configured = Boolean(process.env.META_CATALOG_ID);
  return {
    native: configured ? "configured" : "not_connected",
    mode: "website_cards",
    note: configured
      ? "A Meta catalogue id is set, but catalogue sync is not enabled in this build."
      : "No Meta product catalogue is connected. Product cards are sent as WhatsApp messages with the product image (when it is a public HTTPS URL) and a zolopacking.com product link.",
  };
}
