// The upgraded WhatsApp agent: customer memory (grounded in the customer's own
// words, isolated per customer, forgotten on STOP), lead stages, support
// tickets, escalation rules, versioned configuration, the corrections loop and
// metrics. The model and Kapso are local stubs — nothing reaches a live service.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { startServer, stopServer, api, adminToken } from "./helpers.mjs";
import { prisma } from "../src/lib/prisma.mjs";
import { _invalidateAllSettingsCaches } from "../src/services/settings.mjs";
import { groundedIn, mergeProfile } from "../src/services/whatsapp-memory.mjs";
import { asksForDiscount, escalationKeyword, DEFAULT_ESCALATION } from "../src/services/whatsapp-agent-config.mjs";
import { stageFromProfile, isForward } from "../src/services/whatsapp-leads.mjs";
import { supportCategory, escalationDecision, finalReply } from "../src/services/whatsapp-outcome.mjs";
import { packagingTerms, searchText, replyLanguage } from "../src/services/whatsapp-language.mjs";
import { checkReply, languageIssue, whatsappText } from "../src/services/whatsapp-guards.mjs";
import { introduce } from "../src/services/whatsapp-agent.mjs";

const SECRET = "test-webhook-secret";
const PHONE_NUMBER_ID = "100200300400501";
let BASE, ADMIN, stub;
const sent = [];
const aiCalls = [];
let aiPlan = [];
const answer = (over = {}) => ({ intent: "other", support_category: "none", facts: {}, reply: "Thank you for your message.", handoff: false, ...over });

function startStub() {
  return new Promise((resolve) => {
    stub = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        const body = JSON.parse(raw || "{}");
        res.setHeader("Content-Type", "application/json");
        if (req.url === "/api/embed") {
          const input = Array.isArray(body.input) ? body.input : [body.input];
          return res.end(JSON.stringify({ embeddings: input.map(() => [1, 0, 0]) }));
        }
        if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "qwen3:8b" }, { name: "bge-m3:latest" }] }));
        if (req.url.startsWith("/api/")) {
          aiCalls.push(body);
          const next = aiPlan.length ? aiPlan.shift() : answer();
          return res.end(JSON.stringify({ message: { role: "assistant", content: JSON.stringify(next) }, eval_count: 20, prompt_eval_count: 300 }));
        }
        if (body.status === "read") return res.end(JSON.stringify({ success: true }));
        sent.push(body);
        res.end(JSON.stringify({ messaging_product: "whatsapp", messages: [{ id: `wamid.out.${sent.length}.${Date.now()}` }] }));
      });
    });
    stub.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${stub.address().port}`));
  });
}

before(async () => {
  const stubUrl = await startStub();
  Object.assign(process.env, {
    WHATSAPP_PROVIDER: "kapso", KAPSO_API_KEY: "kapso-test-key", KAPSO_PHONE_NUMBER_ID: PHONE_NUMBER_ID,
    KAPSO_WEBHOOK_SECRET: SECRET, KAPSO_API_BASE_URL: stubUrl, OLLAMA_BASE_URL: stubUrl, OLLAMA_TIMEOUT_MS: "5000",
  });
  BASE = (await startServer()).replace(/\/api\/v1$/, "");
  ADMIN = await adminToken();
  await prisma.notificationSetting.updateMany({ data: { whatsappProvider: null, whatsappPhoneNumberId: null, whatsappAccessTokenEnc: null } });
  _invalidateAllSettingsCaches();
});

async function wipe() {
  await prisma.supportTicket.deleteMany({});
  await prisma.whatsAppMessage.deleteMany({});
  await prisma.whatsAppConversation.deleteMany({});
  await prisma.whatsAppKnowledge.deleteMany({});
  await prisma.whatsAppAgentVersion.deleteMany({});
  await prisma.whatsAppBotSetting.deleteMany({});
}

after(async () => {
  await wipe();
  stub.close();
  await stopServer();
});

beforeEach(async () => {
  sent.length = 0;
  aiCalls.length = 0;
  aiPlan = [];
  await wipe();
});

const tag = () => Math.random().toString(36).slice(2, 10);
const randomPhone = () => `9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const sign = (raw) => createHmac("sha256", SECRET).update(raw).digest("hex");
const enableBot = (testNumbers) => api("/admin/whatsapp/settings", { method: "PUT", token: ADMIN, body: { enabled: true, testMode: true, testNumbers } });
const conversationOf = (phone) => prisma.whatsAppConversation.findUnique({ where: { phoneNumberId_phone: { phoneNumberId: PHONE_NUMBER_ID, phone } } });
const outboundOf = (conversationId) => prisma.whatsAppMessage.findMany({ where: { conversationId, direction: "OUTBOUND" }, orderBy: { createdAt: "asc" } });

async function say(phone, text) {
  const raw = JSON.stringify({
    message: { id: `wamid.in.${tag()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text }, kapso: { direction: "inbound", status: "received" } },
    conversation: { id: `conv_${tag()}`, phone_number: `+${phone}`, phone_number_id: PHONE_NUMBER_ID, kapso: { contact_name: "Agent Test" } },
    phone_number_id: PHONE_NUMBER_ID,
  });
  const res = await fetch(`${BASE}/api/v1/webhooks/kapso/whatsapp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Event": "whatsapp.message.received", "X-Webhook-Signature": sign(raw), "X-Webhook-Payload-Version": "v2" },
    body: raw,
  });
  assert.equal(res.status, 200);
}

/** Wait until the conversation has `expect` settled outbound messages. */
async function settle(phone, expect, timeoutMs = 4000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const c = await conversationOf(phone);
    const rows = c ? await outboundOf(c.id) : [];
    if ((rows.length >= expect && rows.every((r) => r.status !== "sending")) || Date.now() > until) return { conversation: await conversationOf(phone), rows };
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** The hand-off is written just after the reply is sent: wait for it. */
async function modeOf(phone, want, timeoutMs = 3000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const c = await conversationOf(phone);
    if (c?.mode === want || Date.now() > until) return c?.mode;
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** The conversation once `ready(c)` holds: memory and lead stage are written after the send. */
async function conversationWhen(phone, ready, timeoutMs = 3000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const c = await conversationOf(phone);
    if ((c && ready(c)) || Date.now() > until) return c;
    await new Promise((r) => setTimeout(r, 50));
  }
}

const systemOf = (call) => call.messages.find((m) => m.role === "system").content;
const lastUserOf = (call) => call.messages.at(-1).content;

// ---- pure rules -------------------------------------------------------------

test("memory keeps a fact only when the customer's own words contain it", () => {
  assert.equal(groundedIn("500", "need 500 mailer boxes"), true);
  assert.equal(groundedIn("5000", "need 500 mailer boxes"), false, "a changed number is not grounded");
  assert.equal(groundedIn("Mumbai", "need 500 mailer boxes"), false);
  const { profile, changed } = mergeProfile({}, { product: "mailer boxes", quantity: "500", city: "Mumbai", customerType: "ecommerce", hack: "x" }, "need 500 mailer boxes for my online store");
  assert.deepEqual(profile, { product: "mailer boxes", quantity: "500", customerType: "ecommerce" });
  assert.deepEqual(changed.sort(), ["customerType", "product", "quantity"]);
  assert.deepEqual(mergeProfile({}, { customerType: "astronaut" }, "x").profile, {}, "customer type must be one of the fixed list");
});

test("escalation keywords and discount asks are matched as phrases, tier-price questions are not discount asks", () => {
  assert.equal(escalationKeyword("I will go to Consumer Court!", DEFAULT_ESCALATION), "consumer court");
  assert.equal(escalationKeyword("courtesy call please", DEFAULT_ESCALATION), null);
  assert.equal(asksForDiscount("kuch discount milega?"), true);
  assert.equal(asksForDiscount("rate kam karo"), true);
  assert.equal(asksForDiscount("what is your best price for 1000 boxes"), false);
});

test("lead stages: a requirement alone is identified, with quantity and context it is qualified; parked stages re-enter", () => {
  assert.equal(stageFromProfile({}), null);
  assert.equal(stageFromProfile({ product: "pouch" }), "REQUIREMENT_IDENTIFIED");
  assert.equal(stageFromProfile({ product: "pouch", quantity: "1000", city: "Delhi" }), "QUALIFIED_LEAD");
  assert.equal(isForward("QUOTATION_SHARED", "QUALIFIED_LEAD"), false);
  assert.equal(isForward("CLOSED_LOST", "REQUIREMENT_IDENTIFIED"), true);
});

// ---- through the webhook ------------------------------------------------------

test("problems named in the customer's words set the ticket category; the customer's own wrong pick does not", () => {
  const complaint = { intent: "complaint", supportCategory: null };
  assert.equal(supportCategory(complaint, "Half the boxes arrived crushed"), "DAMAGED");
  assert.equal(supportCategory({ intent: "complaint", supportCategory: "ORDER_STATUS" }, "डिब्बे गीले और फटे हुए आए हैं"), "DAMAGED");
  assert.equal(supportCategory({ intent: "payment", supportCategory: null }, "I was charged twice for the same order"), "PAYMENT_DISPUTE");
  assert.equal(supportCategory(complaint, "My order was supposed to arrive by now"), "DELIVERY");
  assert.equal(supportCategory(complaint, "galat size aaya hai"), "WRONG_ITEM");
  assert.equal(supportCategory(complaint, "return kaise karu, galat size ka order kar diya tha"), null);
  assert.equal(supportCategory({ intent: "order_status", supportCategory: "ORDER_STATUS" }, "where is my order"), "ORDER_STATUS");
  assert.equal(supportCategory(complaint, "You sent silver lid jars, I ordered golden lid"), "WRONG_ITEM");
  assert.equal(supportCategory(complaint, "maine 12x14 mailer manga tha, 10x12 aa gaya"), "WRONG_ITEM");
  assert.equal(supportCategory(complaint, "बिल में GST गलत लगा है"), "BILLING");
  assert.equal(supportCategory(complaint, "refund abhi tak nahi aaya"), "REFUND", "a late refund is a refund, not a delivery");
  assert.equal(supportCategory(complaint, "ghatiya quality hai tape ki, chipakta hi nahi"), "PRODUCT_COMPLAINT");
  // A buyer asking about a product is not filing a complaint.
  assert.equal(supportCategory({ intent: "product_enquiry", supportCategory: null }, "is this box crush resistant?"), null);

  const d = escalationDecision({ intent: "complaint", supportCategory: "ORDER_STATUS", handoff: false }, "boxes arrived crushed", DEFAULT_ESCALATION);
  assert.deepEqual([d.ticketCategory, d.handoff, d.forced], ["DAMAGED", true, "category:DAMAGED"]);
});

test("every hand-off tells the customer a person is coming, once", () => {
  const ask = { reply: "Could you share your order number?", language: "en" };
  assert.match(finalReply(ask, { handoff: true, forced: null, ticket: null }), /A Zolo team member will reply here soon\./);
  const said = { reply: "Our team will reply here soon.", language: "en" };
  assert.equal(finalReply(said, { handoff: true, forced: null, ticket: null }), said.reply);
  assert.equal(finalReply(ask, { handoff: false, forced: null, ticket: null }), ask.reply);
});

test("a zolopacking.com link must exist in CONTEXT or the instructions", () => {
  const ground = { allowedAmounts: [], groundText: "link: zolopacking.com/product/kraft-mailer" };
  assert.equal(checkReply("Track it at zolopacking.com/track-my-parcel.", ground), "ungrounded_link");
  assert.equal(checkReply("See https://zolopacking.com/product/kraft-mailer.", ground), null);
  assert.equal(checkReply("Request a quote at zolopacking.com/rfq", ground), null, "links in the system prompt are known");
  assert.equal(checkReply("Visit www.zolopacking.com", ground), null);
  assert.equal(checkReply("Track it at zolopacking.com/order-tracking.", ground), null, "real public pages are known");
  assert.equal(checkReply("See zolopacking.com/product/other-thing", ground), "ungrounded_link");
});

test("invented percentages and business claims are caught unless CONTEXT states them", () => {
  const ground = { allowedAmounts: [], groundText: "Customer: I get 20% off, right?" };
  assert.equal(checkReply("The Glass Jar is 20% off on 2000 units.", { allowedAmounts: [], groundText: "none" }), "ungrounded_percent");
  assert.equal(checkReply("A 20% discount is not standard; our team decides pricing.", ground), null, "echoing the customer's own figure");
  assert.equal(checkReply("All our products pass strict quality checks.", ground), "ungrounded_claim");
  assert.equal(checkReply("Ji, humare Delhi mein bhi office hai.", ground), "ungrounded_claim");
  assert.equal(checkReply("Every box is ISO certified.", { allowedAmounts: [], groundText: "[FAQ] Our boxes are ISO 9001 certified." }), null);
  assert.equal(checkReply("We can resend the jars and arrange the correct shipment right away.", ground), "ungrounded_promise");
  assert.equal(checkReply("Hum refund kar denge.", ground), "ungrounded_promise");
  assert.equal(checkReply("Haan, aap WhatsApp se bhi order kar sakte hain.", ground), "ungrounded_promise");
  assert.equal(checkReply("Our team will review it and reply here.", ground), null);
  assert.equal(checkReply("We will replace damaged items after review.", { allowedAmounts: [], groundText: "SALES POLICY: We will replace damaged items after review." }), null);
  assert.equal(languageIssue("Hi, we have the Magnetic Flap Gift Box.", "hinglish"), "language");
  assert.equal(languageIssue("Ji, Magnetic Flap Gift Box available hai.", "hinglish"), null);
  assert.equal(languageIssue("We have glass jars.", "hi"), "language");
  assert.equal(languageIssue("हमारे पास Clear Glass Jar है।", "hi"), null);
});

test("only the first reply introduces the assistant, after any greeting, in the reply language", () => {
  assert.equal(introduce("Hello! How can we help?", "en"), "Hello! I'm Zolo AI Assistant from Zolo Packing. How can we help?");
  assert.equal(introduce("नमस्ते! कैसे मदद करें?", "hi"), "नमस्ते! मैं Zolo Packing का Zolo AI Assistant हूँ। कैसे मदद करें?");
  assert.equal(introduce("We have glass jars.", "en"), "I'm Zolo AI Assistant from Zolo Packing. We have glass jars.");
});

test("numbers-only messages keep the customer's language; WhatsApp bold uses one star", () => {
  const history = [{ direction: "INBOUND", type: "text", body: "bhai cosmetic tube chahiye" }];
  assert.equal(replyLanguage("100ml, 2000 pcs", history), "hinglish");
  assert.equal(replyLanguage("ok thanks", history), "en");
  assert.equal(replyLanguage("kisi insaan se baat karao"), "hinglish");
  assert.equal(whatsappText("1. **Classic Kraft Mailer Box** – sturdy"), "1. *Classic Kraft Mailer Box* – sturdy");
});

test("Hindi and Hinglish packaging words reach product search in English", () => {
  assert.deepEqual(packagingTerms("अचार रखने के लिए कांच की बरनी चाहिए"), ["glass", "jar", "glass jar food container"]);
  assert.match(searchText("bhai kapde bhejne ke liye kya best rahega"), /poly mailer bag clothing/);
  assert.match(searchText("डिब्बे पर लगाने वाला फ्रेजाइल टेप है?"), /box tape fragile/);
  // English product words are not doubled, and plain words add nothing.
  assert.equal(searchText("500 jar"), "500 jar");
  assert.deepEqual(packagingTerms("hello"), []);
});

test("a damaged-goods complaint opens one high-priority ticket, hands off, and tells the customer the reference", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  aiPlan = [answer({ intent: "complaint", support_category: "DAMAGED", reply: "We are sorry the boxes arrived damaged. Our team will look into it." })];
  await say(phone, "my boxes arrived damaged, very bad");
  const { conversation, rows } = await settle(phone, 1);
  assert.equal(await modeOf(phone, "HUMAN"), "HUMAN");
  const tickets = await prisma.supportTicket.findMany({ where: { conversationId: conversation.id } });
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].category, "DAMAGED");
  assert.equal(tickets[0].priority, "high");
  assert.equal(tickets[0].summary, "my boxes arrived damaged, very bad", "the ticket keeps the customer's words, not a model summary");
  assert.match(rows[0].body, new RegExp(`Your reference number: ${tickets[0].ticketNumber}`));

  // Repeating the complaint (after staff hand it back) reuses the open ticket.
  await prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { mode: "BOT" } });
  aiPlan = [answer({ intent: "complaint", support_category: "DAMAGED", reply: "Sorry again." })];
  await say(phone, "still damaged!!");
  const again = await settle(phone, 2);
  assert.equal(await prisma.supportTicket.count({ where: { conversationId: conversation.id } }), 1);
  assert.match(again.rows[1].body, new RegExp(tickets[0].ticketNumber));
});

test("an escalation keyword forces a person even when the model did not ask for one", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  aiPlan = [answer({ reply: "We understand your concern." })];
  await say(phone, "this is fraud, I will file a police complaint");
  const { conversation, rows } = await settle(phone, 1);
  assert.equal(await modeOf(phone, "HUMAN"), "HUMAN");
  assert.match(rows[0].body, /A Zolo team member will reply here soon\./);
  const ticket = await prisma.supportTicket.findFirst({ where: { conversationId: conversation.id } });
  assert.equal(ticket.category, "OTHER");
  assert.equal(ticket.priority, "high");
});

test("memory: stated facts are kept and reach the next prompt, a fact the model made up is dropped, and another customer never sees it", async () => {
  const phone = randomPhone();
  const other = randomPhone();
  await enableBot([phone, other]);
  aiPlan = [answer({ facts: { product: "mailer boxes", quantity: "500", city: "Mumbai" } })];
  await say(phone, "need 500 mailer boxes");
  await settle(phone, 1);
  let conversation = await conversationWhen(phone, (c) => c.profile?.quantity === "500");
  assert.deepEqual(conversation.profile, { product: "mailer boxes", quantity: "500" });
  assert.equal(conversation.leadStage, "REQUIREMENT_IDENTIFIED");

  aiPlan = [answer({ facts: { city: "Pune" } })];
  await say(phone, "deliver to Pune");
  await settle(phone, 2);
  conversation = await conversationWhen(phone, (c) => c.profile?.city === "Pune");
  assert.equal(conversation.profile.city, "Pune");
  assert.equal(conversation.leadStage, "QUALIFIED_LEAD");
  assert.match(lastUserOf(aiCalls[1]), /What this customer already told us .*quantity: 500/);

  await say(other, "hello");
  await settle(other, 1);
  assert.doesNotMatch(lastUserOf(aiCalls[2]), /already told us|mailer boxes|Pune/, "memory is per customer");

  // STOP forgets the requirement memory.
  await say(phone, "STOP");
  await settle(phone, 3);
  assert.equal((await conversationWhen(phone, (c) => c.profile === null)).profile, null);
});

test("a rupee amount the customer stated may be repeated; an invented one is rewritten once, then replaced", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  aiPlan = [answer({ reply: "We can suggest options within your ₹5,000 budget." })];
  await say(phone, "my budget is ₹5000");
  let { rows } = await settle(phone, 1);
  assert.match(rows[0].body, /₹5,000 budget/);
  assert.equal(aiCalls.length, 1);

  // The rewrite drops the figure: the customer gets it, and the row says it was rewritten.
  aiPlan = [answer({ reply: "That costs ₹99 per piece." }), answer({ reply: "Our team will share the price in a quotation." })];
  await say(phone, "how much?");
  ({ rows } = await settle(phone, 2));
  assert.equal(rows[1].body, "Our team will share the price in a quotation.");
  assert.equal(rows[1].guard, "rewritten:ungrounded_price");
  assert.equal(aiCalls.length, 3);
  assert.match(aiCalls[2].messages.at(-1).content, /rupee amount that is not in CONTEXT/);

  // A rewrite that invents again never ships.
  aiPlan = [answer({ reply: "That costs ₹99 per piece." }), answer({ reply: "Fine, ₹89 then." })];
  await say(phone, "and for 1000?");
  ({ rows } = await settle(phone, 3));
  assert.doesNotMatch(rows[2].body, /₹99|₹89/);
  assert.equal(rows[2].guard, "ungrounded_price");

  const data = (await api("/admin/whatsapp/agent/metrics", { token: ADMIN })).body.data;
  assert.equal(data.replies.rewritten, 1);
  assert.equal(data.replies.guardReplaced, 1);
});

test("versions: publishing keeps unchanged fields, the policy reaches the prompt, discount asks follow the rule, and rollback restores", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  // Default rules: an explicit discount ask goes to a person.
  aiPlan = [answer({ reply: "Our sales team decides special pricing." })];
  await say(phone, "please give discount");
  let { conversation } = await settle(phone, 1);
  assert.equal(await modeOf(phone, "HUMAN"), "HUMAN");
  assert.match(systemOf(aiCalls[0]), /SALES POLICY: none published/);

  const v1 = await api("/admin/whatsapp/agent/versions", { method: "POST", token: ADMIN, body: { instructions: "Greet with Namaste.", note: "first" } });
  assert.equal(v1.status, 201);
  const v2 = await api("/admin/whatsapp/agent/versions", {
    method: "POST", token: ADMIN,
    body: { salesPolicy: "Orders above 2,000 pcs may get 5% off after sales approval.", escalation: { ...DEFAULT_ESCALATION, discountRequests: false } },
  });
  assert.equal(v2.body.data.active.version, 2);
  assert.equal(v2.body.data.active.instructions, "Greet with Namaste.", "fields left out keep their value");

  await prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { mode: "BOT" } });
  aiPlan = [answer({ reply: "Above 2,000 pcs, 5% off is possible after sales approval." })];
  await say(phone, "discount milega?");
  ({ conversation } = await settle(phone, 2));
  assert.equal(conversation.mode, "BOT", "the published rule lets the assistant answer from the policy");
  assert.match(systemOf(aiCalls[1]), /SALES POLICY \(authorised by Zolo[^]*5% off/);
  assert.match(systemOf(aiCalls[1]), /ADMIN INSTRUCTIONS:\nGreet with Namaste\./);

  const back = await api("/admin/whatsapp/agent/versions/1/activate", { method: "POST", token: ADMIN });
  assert.equal(back.body.data.active.version, 1);
  assert.equal(back.body.data.active.salesPolicy, null);
  assert.equal(back.body.data.versions.length, 2, "history is kept");
  assert.equal((await api("/admin/whatsapp/agent/versions/9/activate", { method: "POST", token: ADMIN })).status, 404);
  assert.equal((await api("/admin/whatsapp/agent/versions", { method: "POST", token: ADMIN, body: { escalation: { categories: ["NOPE"], keywords: [], discountRequests: true } } })).status, 400);
});

test("corrections: a staff correction is used as an example only after approval, and only an unapproved one can be deleted", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  aiPlan = [answer({ reply: "We do not know." })];
  await say(phone, "do you make pizza boxes?");
  const { rows } = await settle(phone, 1);

  const made = await api(`/admin/whatsapp/messages/${rows[0].id}/correction`, { method: "POST", token: ADMIN, body: { answer: "Yes, we make food-grade pizza boxes; share size and quantity for a quote." } });
  assert.equal(made.status, 201);
  assert.equal(made.body.data.active, false);
  assert.equal(made.body.data.question, "do you make pizza boxes?");
  assert.equal((await api(`/admin/whatsapp/messages/${rows[0].id}/correction`, { method: "POST", token: ADMIN, body: { answer: "again" } })).status, 409);

  aiPlan = [answer()];
  await say(phone, "pizza boxes available?");
  await settle(phone, 2);
  assert.doesNotMatch(systemOf(aiCalls[1]), /APPROVED EXAMPLES/, "an unapproved correction is never used");

  const approved = await api(`/admin/whatsapp/knowledge/${made.body.data.id}`, { method: "PATCH", token: ADMIN, body: { active: true } });
  assert.ok(approved.body.data.approvedAt);
  aiPlan = [answer()];
  await say(phone, "pizza box chahiye");
  await settle(phone, 3);
  assert.match(systemOf(aiCalls[2]), /APPROVED EXAMPLES[^]*food-grade pizza boxes/);
  assert.equal((await api(`/admin/whatsapp/knowledge/${made.body.data.id}`, { method: "DELETE", token: ADMIN })).status, 400);

  const detail = await api(`/admin/whatsapp/conversations/${(await conversationOf(phone)).id}`, { token: ADMIN });
  assert.equal(detail.body.data.messages.find((m) => m.id === rows[0].id).correction.approved, true);
  assert.equal((await api("/admin/whatsapp/messages/nope/correction", { method: "POST", token: ADMIN, body: { answer: "x y" } })).status, 404);
});

test("FAQ entries need a question and reach the assistant as an approved answer", async () => {
  const bad = await api("/admin/whatsapp/knowledge", { method: "POST", token: ADMIN, body: { title: "Samples", kind: "FAQ", content: "Samples are charged and adjusted in the first order." } });
  assert.equal(bad.status, 400);
  const ok = await api("/admin/whatsapp/knowledge", { method: "POST", token: ADMIN, body: { title: "Samples", kind: "FAQ", question: "Do you give samples?", content: "Samples are charged and adjusted in the first order." } });
  assert.equal(ok.status, 201);
  const phone = randomPhone();
  await enableBot([phone]);
  await say(phone, "sample milega?");
  await settle(phone, 1);
  assert.match(lastUserOf(aiCalls[0]), /\[FAQ: Samples\]\nQ: Do you give samples\?\nApproved answer: Samples are charged/);
  const faqs = await api("/admin/whatsapp/knowledge?kind=FAQ", { token: ADMIN });
  assert.equal(faqs.body.data.length, 1);
});

test("staff set the lead stage and follow-up, work tickets, and the metrics count it all", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  aiPlan = [answer({ intent: "complaint", support_category: "WRONG_ITEM", reply: "Sorry, we will check." })];
  await say(phone, "you sent the wrong item");
  const { conversation } = await settle(phone, 1);

  const lead = await api(`/admin/whatsapp/conversations/${conversation.id}/lead`, { method: "PATCH", token: ADMIN, body: { stage: "FOLLOW_UP_REQUIRED", followUpAt: new Date(Date.now() - 60_000).toISOString() } });
  assert.equal(lead.status, 200);
  assert.equal(lead.body.data.leadStage, "FOLLOW_UP_REQUIRED");
  assert.equal((await api(`/admin/whatsapp/conversations/${conversation.id}/lead`, { method: "PATCH", token: ADMIN, body: { stage: "WON" } })).status, 400);
  assert.equal((await api("/admin/whatsapp/conversations/nope/lead", { method: "PATCH", token: ADMIN, body: { stage: "CLOSED_LOST" } })).status, 404);

  const list = await api("/admin/whatsapp/tickets?status=OPEN", { token: ADMIN });
  assert.equal(list.body.data.open, 1);
  const ticket = list.body.data.rows[0];
  const done = await api(`/admin/whatsapp/tickets/${ticket.id}`, { method: "PATCH", token: ADMIN, body: { status: "RESOLVED", resolution: "Replacement sent." } });
  assert.ok(done.body.data.resolvedAt);

  const m = (await api("/admin/whatsapp/agent/metrics?days=7", { token: ADMIN })).body.data;
  assert.equal(m.funnel.FOLLOW_UP_REQUIRED, 1);
  assert.equal(m.conversations.followUpsDue, 1);
  assert.equal(m.conversations.waitingForPerson, 1);
  assert.equal(m.tickets.open, 0);
  assert.equal(m.tickets.resolved, 1);
  assert.equal(m.replies.count, 1);
  assert.equal(m.satisfaction, null, "not collected, never estimated");

  const cleared = await api(`/admin/whatsapp/conversations/${conversation.id}/profile`, { method: "DELETE", token: ADMIN });
  assert.equal(cleared.status, 200);
});

test("the AI agent admin routes are admin-only", async () => {
  for (const path of ["/admin/whatsapp/agent", "/admin/whatsapp/tickets", "/admin/whatsapp/agent/metrics"]) {
    assert.equal((await api(path)).status, 401);
  }
});
