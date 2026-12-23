// What the WhatsApp assistant is allowed to know, gathered fresh per message.
//
// The model answers ONLY from the context built here, and everything in it is
// read from the live database at question time:
//   - products: keyword match (rfq-assist, reused) + multilingual embedding
//     match (bge-m3) so Hindi/Hinglish questions find English catalogue names;
//     prices from the product + tier ladder via pricing.mjs
//   - knowledge: admin-written WhatsAppKnowledge facts and FAQs, plus approved
//     corrected replies (EXAMPLE) returned separately as few-shot examples
//   - memory: what this customer told us and their own open records
//   - recycling rates: ACTIVE RecyclingRule rows
//   - payment methods: enabled methods from Settings
//   - orders: only the linked customer's own orders, and only when asked
//
// buildContext() also returns `allowedAmounts`: every rupee figure that appears
// in the context. The agent rejects a reply quoting any other amount.
import { prisma } from "../lib/prisma.mjs";
import { assist } from "./rfq-assist.mjs";
import { resolveUnitPriceMinor } from "./pricing.mjs";
import { listPaymentMethods, getNotificationSettings } from "./settings.mjs";
import { embed, cosine } from "./ollama.mjs";
import { searchText } from "./whatsapp-language.mjs";
import { findItemSize, fittingProducts, sizeNote, wantsBox } from "./packaging-fit.mjs";
import { memorySection } from "./whatsapp-memory.mjs";
import { RETURN_WINDOW_DAYS } from "./returns.mjs";
import { CUSTOMER_CANCELLABLE } from "../lib/commerce.mjs";

const MAX_PRODUCTS = 4;
const MAX_KNOWLEDGE = 3;
const PRODUCT_MIN_SCORE = 0.5;
const KNOWLEDGE_MIN_SCORE = 0.45;
// Examples steer tone and structure, so only a close match is worth the tokens.
const EXAMPLE_MIN_SCORE = 0.62;
const MAX_EXAMPLES = 2;
const EMBED_BATCH = 16;
// "order" alone is ambiguous: "place order" is buying, "my order" is tracking.
// Tracking wins when both appear, so "order status" never becomes a sales pitch.
const TRACK_WORDS = /\btrack|deliver|dispatch|shipped|parcel|courier|\bstatus\b|kab\s*(aa|aay|mil)|\bwhere\s+is\b|\bORD-|डिलीवरी|कब/i;
const BUY_WORDS = /\b(place|book|buy|purchase)\b|order\s*(karna|karni|karen|karo|dena|deni|krna|krni)|order\s+\d+|want\s+to\s+order|ऑर्डर\s*(करना|देना)/i;
const ORDER_MENTION = /\border\b|ऑर्डर/i;

/** "buy", "track" or null: which order facts, if any, the message needs. */
export function orderTopic(message) {
  const text = String(message ?? "");
  if (TRACK_WORDS.test(text)) return "track";
  if (BUY_WORDS.test(text)) return "buy";
  return ORDER_MENTION.test(text) ? "track" : null;
}

const BUYING_FACTS = [
  "How to buy (orders cannot be placed, confirmed or paid for on WhatsApp):",
  "- Catalogue products: open the product on zolopacking.com/products, add it to the cart and check out there.",
  "- Custom sizes, printing or bulk quantities: request a quotation at zolopacking.com/rfq; the team replies with a quote.",
  "- If the customer wants help ordering, offer that a Zolo team member will contact them here.",
].join("\n");
// Services Zolo actually offers, each pointing at the page that delivers it
// (same destinations as the homepage Services row). No 3D designer exists in
// the app, so 3D/custom design is a quotation request handled by the team.
const SERVICE_WORDS = /brand|logo|label|design|3d|mock\s*up|promot|marketing|advert|\bads?\b|social\s*media|export|import|abroad|overseas|international|videsh|ब्रांड|डिज़ाइन|प्रचार|निर्यात|एक्सपोर्ट|विदेश/i;
const SERVICE_FACTS = [
  "Zolo services and where they start:",
  "- Branding (logos, labels, brand identity): AdSens by Zolo at zolopacking.com/adsens#services",
  "- Promotion (social media, ads, content): zolopacking.com/adsens",
  "- Custom packaging design and 3D mockups: our design team prepares them after a quotation request at zolopacking.com/rfq (share size, quantity, artwork or logo).",
  "- Export guidance (export-ready packaging and documentation): apply at zolopacking.com/marketplace/apply?journey=BUSINESS&support=export",
].join("\n");
// Also the things people try to sell as scrap ("purana laptop loge?"), so the
// accepted-materials list is in front of the model when it says no.
const RECYCLE_WORDS = /recycl|waste|scrap|raddi|kabaad|kabad|cardboard|carton|paper|pickup|pick\s*up|reward|credit|gatt[ae]|purana|purane|e-?waste|electronic|laptop|mobile|batter|कबाड़|रद्दी|कचरा|रीसायकल|गत्त|पुरान|लैपटॉप|मोबाइल|बेचन/i;
// Problems after buying. The facts below are what the code enforces, read from
// the same constants, so the assistant cannot drift from the real rules.
const SUPPORT_WORDS = /return|refund|cancel|damage|broken|torn|wrong|missing|defect|replace|late|delay|not\s+(received|delivered)|complain|bill|invoice|overcharg|kharab|toot|phat|galat|wapas|vapas|nahi\s+(aaya|mila)|वापस|रिफंड|कैंसल|खराब|टूट|गलत|शिकायत|बिल/i;
const statusList = (set) => [...set].map((s) => s.toLowerCase()).join(", ");
const SUPPORT_FACTS = [
  "Order problems (rules the website enforces):",
  `- Cancel: the customer cancels on zolopacking.com/account/orders (open the order, Cancel) while it is ${statusList(CUSTOMER_CANCELLABLE)}. After it has shipped it cannot be cancelled online; the team can help.`,
  `- Return or replacement: for a delivered order, request it per item from the order page within ${RETURN_WINDOW_DAYS} days of delivery, with photos. The team reviews each request; approval is not automatic.`,
  "- Refunds: the team processes them after reviewing the request. No refund timeline is promised on WhatsApp.",
  "- Damaged, wrong or missing items, late delivery, billing or payment problems: our team checks them; a support ticket number is shared with the customer.",
].join("\n");
const PAYMENT_WORDS = /pay|payment|upi|cod|cash|bank|neft|cheque|paisa|भुगतान|पेमेंट/i;
const PRODUCT_SELECT = {
  id: true, name: true, slug: true, category: true, subcategory: true, material: true, productType: true, sizeLabel: true,
  gsm: true, color: true, printing: true, customizable: true, basePriceMinor: true, salePriceMinor: true, moq: true,
  stock: true, reservedStock: true, updatedAt: true, images: true, sku: true,
  length: true, width: true, height: true, dimUnit: true,
  priceTiers: { select: { minQty: true, unitPriceMinor: true }, orderBy: { minQty: "asc" } },
};

/** Embed the live catalogue ahead of the first customer message. */
export async function warmProductVectors() {
  const live = await prisma.product.findMany({ where: { status: "active", deletedAt: null }, select: PRODUCT_SELECT });
  await vectorsFor("product", live, productText);
  return live.length;
}

export const rupees = (minor) => `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------------------
// Embedding cache: vectors are recomputed only when a row's updatedAt changes.
// In-process, so it is rebuilt after a restart (a few seconds for a catalogue
// this size).
// ---------------------------------------------------------------------------
const vectorCache = new Map();

async function vectorsFor(kind, rows, toText) {
  const keyOf = (r) => `${kind}:${r.id}:${new Date(r.updatedAt).getTime()}`;
  const missing = rows.filter((r) => !vectorCache.has(keyOf(r)));
  // Small batches: one large /api/embed request crashed the Ollama runner.
  for (let i = 0; i < missing.length; i += EMBED_BATCH) {
    const batch = missing.slice(i, i + EMBED_BATCH);
    const vectors = await embed(batch.map(toText));
    batch.forEach((r, j) => vectorCache.set(keyOf(r), vectors[j]));
  }
  return rows.map((r) => vectorCache.get(keyOf(r)));
}

const productText = (p) => [p.name, p.category, p.subcategory, p.material, p.productType, p.sizeLabel].filter(Boolean).join(" | ");

/** Semantic ranking; on any embedding failure it returns [] so keyword search still answers. */
async function rankBySimilarity(kind, rows, toText, queryVector, minScore, limit) {
  if (!rows.length || !queryVector) return [];
  let vectors;
  try {
    vectors = await vectorsFor(kind, rows, toText);
  } catch (e) {
    console.error(`[WhatsApp context] ${kind} embeddings unavailable:`, e.message);
    return [];
  }
  return rows
    .map((row, i) => ({ row, score: cosine(queryVector, vectors[i]) }))
    .filter((x) => x.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export function describeProduct(p, quantity, linkBase) {
  const available = Math.max(0, p.stock - p.reservedStock);
  const lines = [`- ${p.name} (${p.category}${p.subcategory && p.subcategory !== "General" ? ` / ${p.subcategory}` : ""})`];
  const specs = [p.material && `material ${p.material}`, p.sizeLabel && `size ${p.sizeLabel}`, p.gsm && `${p.gsm} GSM`, p.color && `colour ${p.color}`, p.customizable && "custom printing available"].filter(Boolean);
  if (specs.length) lines.push(`  ${specs.join(", ")}`);
  const amounts = [];
  const unit = p.salePriceMinor && p.salePriceMinor > 0 ? p.salePriceMinor : p.basePriceMinor;
  if (unit > 0) {
    lines.push(`  price ${rupees(unit)} per piece; minimum order ${p.moq} pcs`);
    amounts.push(unit);
    for (const t of p.priceTiers) { lines.push(`  ${t.minQty}+ pcs: ${rupees(t.unitPriceMinor)} per piece`); amounts.push(t.unitPriceMinor); }
    if (quantity && quantity >= p.moq) {
      const each = resolveUnitPriceMinor({ basePriceMinor: unit, priceTiers: p.priceTiers }, quantity);
      lines.push(`  for ${quantity} pcs: ${rupees(each)} per piece, total ${rupees(each * quantity)} (before GST and shipping)`);
      amounts.push(each, each * quantity);
    }
  } else {
    lines.push(`  no fixed price — quotation on request; minimum order ${p.moq} pcs`);
  }
  lines.push(`  ${available > 0 ? `in stock (${available} available)` : "currently out of stock"}`);
  if (linkBase) lines.push(`  link: ${linkBase}/product/${p.slug}`);
  return { text: lines.join("\n"), amounts };
}

// Printing/branding words describe a service, not a product: they would lift
// every "Custom Printed …" item equally, so they earn no name-match bonus.
const NO_BONUS_WORDS = new Set(["print", "printed", "printing", "custom", "logo", "brand", "branding", "design", "box", "boxes"]);
const NAME_MATCH_BONUS = 0.08;

/** Words (4+ letters) the customer used that appear in a product's name or category. */
function nameMatches(product, words) {
  const haystack = `${product.name} ${product.category}`.toLowerCase().split(/[^a-z0-9]+/);
  return words.filter((w) => haystack.some((h) => h.startsWith(w))).length;
}

/** `exclude`: products already shown in this conversation ("More options"). */
export async function findProducts(message, queryVector, { exclude = [] } = {}) {
  // The size is read first and cut out, so "20 x 15 x 8 cm" is never taken as 20 pieces.
  const item = findItemSize(message);
  const brief = await assist(item ? message.replace(item.text, " ") : message);
  const keywordIds = brief.products.map((p) => p.id);
  const skip = new Set(exclude);
  const live = (await prisma.product.findMany({ where: { status: "active", deletedAt: null }, select: PRODUCT_SELECT })).filter((p) => !skip.has(p.id));
  const byId = new Map(live.map((p) => [p.id, p]));
  const words = [...new Set(searchText(message).toLowerCase().match(/[a-z]{4,}/g) ?? [])].filter((w) => !NO_BONUS_WORDS.has(w));
  const ranked = await rankBySimilarity("product", live, productText, queryVector, 0, live.length);
  const semantic = ranked
    .map((x) => ({ row: x.row, score: x.score + NAME_MATCH_BONUS * nameMatches(x.row, words) }))
    .filter((x) => x.score >= PRODUCT_MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PRODUCTS);
  // The keyword matcher treats any 4+ letter word as a search term ("rate",
  // "chahiye"), so its matches are used only when semantic search finds none.
  const ordered = semantic.length ? semantic.map((x) => x.row.id) : keywordIds.filter((id) => !skip.has(id));
  // A size the customer typed outranks wording: boxes that can hold the item come first.
  const fits = fittingProducts(live, item, { boxesOnly: wantsBox(message) });
  const products = [...new Set([...fits.map((p) => p.id), ...ordered])].map((id) => byId.get(id)).filter(Boolean).slice(0, MAX_PRODUCTS);
  return { products, quantity: brief.quantity, sizeNote: sizeNote(item, fits) };
}

// ---------------------------------------------------------------------------
// Live facts
// ---------------------------------------------------------------------------

async function recyclingFacts() {
  const rules = await prisma.recyclingRule.findMany({ where: { isActive: true, archivedAt: null }, orderBy: { material: "asc" } });
  if (!rules.length) return "Zolo Rewards recycling: no materials are being accepted right now (no active rates).";
  const lines = rules.map((r) => `- ${r.material}: ${(r.creditsPerUnitX100 / 100).toLocaleString("en-IN")} Eco Credits per ${r.unit}`);
  const accepted = [...new Set(rules.map((r) => r.material))].join(", ");
  return [
    "Zolo Rewards recycling rates (Eco Credits, not cash). Final credits are set only after the team verifies the material and weight:",
    ...lines,
    `Accepted for recycling: ${accepted} ONLY. Every other material is NOT accepted right now.`,
    "Waste pickup on WhatsApp: the customer sends a clear photo of the material in this chat; our system replies with an estimated weight range and value from these rates, then offers a pickup slot. The final amount is set only after the collector weighs the material at pickup.",
  ].join("\n");
}

// Disabled methods are named too: told only what is accepted, the model still
// agreed to "COD to hoga hi".
async function paymentFacts() {
  const all = await listPaymentMethods();
  const names = (list) => list.map((m) => m.displayName).join(", ");
  const on = all.filter((m) => m.enabled);
  const off = all.filter((m) => !m.enabled);
  return [
    on.length ? `Payment methods accepted at checkout: ${names(on)}.` : "Payment methods: none enabled at checkout right now.",
    off.length ? `NOT offered: ${names(off)}.` : null,
  ].filter(Boolean).join(" ");
}

async function orderFacts(userId) {
  if (!userId) return "Orders: this WhatsApp number is not linked to a Zolo account, so no order details can be shared. Ask for the order number and say the team will check, or ask them to sign in at the website's Order tracking page.";
  const orders = await prisma.order.findMany({
    where: { userId }, orderBy: { placedAt: "desc" }, take: 3,
    select: { orderNumber: true, status: true, placedAt: true, _count: { select: { items: true } } },
  });
  if (!orders.length) return "Orders: the linked account has no orders.";
  const lines = orders.map((o) => `- ${o.orderNumber}: ${o.status.replace(/_/g, " ").toLowerCase()}, placed ${o.placedAt.toISOString().slice(0, 10)}, ${o._count.items} item(s)`);
  return ["This customer's own recent orders:", ...lines].join("\n");
}

const knowledgeText = (k) => (k.kind === "FAQ" ? `${k.title}\nQ: ${k.question}\nA: ${k.content}` : `${k.title}\n${k.content}`);

async function knowledgeFacts(queryVector) {
  const entries = await prisma.whatsAppKnowledge.findMany({ where: { active: true, kind: { in: ["FACT", "FAQ"] } } });
  const ranked = await rankBySimilarity("knowledge", entries, knowledgeText, queryVector, KNOWLEDGE_MIN_SCORE, MAX_KNOWLEDGE);
  return ranked.map((x) => (x.row.kind === "FAQ" ? `[FAQ: ${x.row.title}]\nQ: ${x.row.question}\nApproved answer: ${x.row.content}` : `[${x.row.title}]\n${x.row.content}`));
}

/** Approved corrected replies whose customer question is close to this one. */
async function approvedExamples(queryVector) {
  const entries = await prisma.whatsAppKnowledge.findMany({ where: { active: true, kind: "EXAMPLE" } });
  const ranked = await rankBySimilarity("example", entries, (k) => k.question ?? k.title, queryVector, EXAMPLE_MIN_SCORE, MAX_EXAMPLES);
  return ranked.map((x) => ({ question: x.row.question, answer: x.row.content }));
}

/** Never put a localhost link into a customer's WhatsApp. */
async function linkBase() {
  const base = (await getNotificationSettings()).publicBaseUrl;
  return /localhost|127\.0\.0\.1/.test(base) ? null : base;
}

/**
 * Catalogue search without the model: for "More options" taps. Embedding
 * failure falls back to keyword search inside findProducts.
 */
export async function searchProducts(message, { exclude = [] } = {}) {
  let queryVector = null;
  try { [queryVector] = await embed(searchText(message)); } catch { /* keyword search only */ }
  const { products, quantity } = await findProducts(message, queryVector, { exclude });
  return { products, quantity, linkBase: await linkBase() };
}

/**
 * Build the context for one customer turn.
 * @returns {{ text: string, allowedAmounts: number[], sources: string[] }}
 */
export async function buildContext({ message, userId = null, conversation = null }) {
  const sources = [];
  const sections = [];
  const allowedMinor = [];

  let queryVector = null;
  try {
    [queryVector] = await embed(searchText(message));
  } catch (e) {
    console.error("[WhatsApp context] embedding failed, using keyword search only:", e.message);
  }

  const base = await linkBase();
  const memory = await memorySection(conversation);
  if (memory) { sections.push(memory); sources.push("memory"); }
  const { products, quantity, sizeNote: sizeHint } = await findProducts(message, queryVector);
  if (sizeHint) { sections.push(sizeHint); sources.push("size"); }
  if (products.length) {
    const described = products.map((p) => describeProduct(p, quantity, base));
    described.forEach((d) => allowedMinor.push(...d.amounts));
    sections.push(["Matching products from the live catalogue:", ...described.map((d) => d.text)].join("\n"));
    sources.push(`products:${products.length}`);
  } else {
    sections.push("Matching products: none found in the catalogue for this message.");
  }

  const [knowledge, examples] = queryVector ? await Promise.all([knowledgeFacts(queryVector), approvedExamples(queryVector)]) : [[], []];
  if (examples.length) sources.push(`examples:${examples.length}`);
  if (knowledge.length) { sections.push(["Business information:", ...knowledge].join("\n")); sources.push(`knowledge:${knowledge.length}`); }
  if (RECYCLE_WORDS.test(message)) { sections.push(await recyclingFacts()); sources.push("recycling"); }
  if (PAYMENT_WORDS.test(message)) { sections.push(await paymentFacts()); sources.push("payments"); }
  const topic = orderTopic(message);
  if (topic === "track") { sections.push(await orderFacts(userId)); sources.push("orders"); }
  if (topic === "buy") { sections.push(BUYING_FACTS); sources.push("buying"); }
  if (SUPPORT_WORDS.test(message)) { sections.push(SUPPORT_FACTS); sources.push("support"); }
  if (SERVICE_WORDS.test(message)) { sections.push(SERVICE_FACTS); sources.push("services"); }

  return {
    text: sections.join("\n\n"), allowedAmounts: [...new Set(allowedMinor)].map((m) => m / 100), sources, orderTopic: topic, memory, examples,
    // For product cards and lead capture: ids and display facts only, straight from the catalogue.
    products: products.map((p) => ({ id: p.id, sku: p.sku, name: p.name, slug: p.slug, category: p.category, image: p.images?.[0] ?? null, moq: p.moq, available: Math.max(0, p.stock - p.reservedStock) })),
    quantity: quantity ?? null, linkBase: base,
  };
}
