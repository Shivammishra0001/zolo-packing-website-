// WhatsApp assistant (Kapso): signed webhook, dedupe, reply gating, outbound
// send through the Kapso proxy, delivery statuses, retries and admin takeover.
// Kapso itself is a local HTTP stub — no test talks to a live provider.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { startServer, stopServer, api, adminToken, registerBuyer } from "./helpers.mjs";
import { prisma } from "../src/lib/prisma.mjs";
import { _invalidateAllSettingsCaches } from "../src/services/settings.mjs";
import { checkReply } from "../src/services/whatsapp-guards.mjs";
import { introduce } from "../src/services/whatsapp-agent.mjs";
import { detectLanguage, searchText } from "../src/services/whatsapp-language.mjs";
import { makeProduct } from "./helpers.mjs";

const SECRET = "test-webhook-secret";
const PHONE_NUMBER_ID = "100200300400500";
const API_KEY = "kapso-test-key";

let BASE, ADMIN, stub;
const sent = [];
let replyPlan = []; // per-request Kapso status overrides, consumed in order
const aiCalls = [];
let aiPlan = []; // per-request model answers (object) or HTTP status (number), consumed in order
const DEFAULT_AI = { language: "hinglish", intent: "product_enquiry", reply: "Ji, mailer boxes available hain. Size aur quantity bataiye.", handoff: false };

function ollamaStub(req, raw, res) {
  const body = JSON.parse(raw || "{}");
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/api/embed") {
    const input = Array.isArray(body.input) ? body.input : [body.input];
    return res.end(JSON.stringify({ embeddings: input.map(() => [1, 0, 0]) }));
  }
  if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "qwen3:8b" }, { name: "bge-m3:latest" }] }));
  aiCalls.push(body);
  const next = aiPlan.length ? aiPlan.shift() : DEFAULT_AI;
  if (typeof next === "number") { res.statusCode = next; return res.end(JSON.stringify({ error: "model failed" })); }
  return res.end(JSON.stringify({ message: { role: "assistant", content: JSON.stringify(next) }, eval_count: 20, prompt_eval_count: 300 }));
}

function startStub() {
  return new Promise((resolve) => {
    stub = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        if (req.url.startsWith("/api/")) return ollamaStub(req, raw, res);
        const parsed = JSON.parse(raw || "{}");
        if (parsed.status === "read") { // typing indicator / mark-as-read
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ success: true }));
        }
        sent.push({ url: req.url, apiKey: req.headers["x-api-key"], body: parsed });
        const status = replyPlan.length ? replyPlan.shift() : 200;
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(status === 200
          ? { messaging_product: "whatsapp", messages: [{ id: `wamid.out.${sent.length}.${Date.now()}` }] }
          : { error: { message: `stub error ${status}`, code: status === 400 ? 131047 : 1 } }));
      });
    });
    stub.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${stub.address().port}`));
  });
}

before(async () => {
  const stubUrl = await startStub();
  Object.assign(process.env, {
    WHATSAPP_PROVIDER: "kapso", KAPSO_API_KEY: API_KEY, KAPSO_PHONE_NUMBER_ID: PHONE_NUMBER_ID,
    KAPSO_WEBHOOK_SECRET: SECRET, KAPSO_API_BASE_URL: stubUrl, OLLAMA_BASE_URL: stubUrl, OLLAMA_TIMEOUT_MS: "5000",
  });
  BASE = (await startServer()).replace(/\/api\/v1$/, "");
  ADMIN = await adminToken();
  // A DB-saved provider would take precedence over the env under test.
  await prisma.notificationSetting.updateMany({ data: { whatsappProvider: null, whatsappPhoneNumberId: null, whatsappAccessTokenEnc: null } });
  _invalidateAllSettingsCaches();
});

after(async () => {
  await prisma.whatsAppMessage.deleteMany({});
  await prisma.whatsAppConversation.deleteMany({});
  await prisma.whatsAppBotSetting.deleteMany({});
  await prisma.whatsAppKnowledge.deleteMany({});
  stub.close();
  await stopServer();
});

beforeEach(async () => {
  sent.length = 0;
  replyPlan = [];
  aiCalls.length = 0;
  aiPlan = [];
  await prisma.whatsAppBotSetting.upsert({ where: { id: "default" }, update: { enabled: false, testMode: true, testNumbers: [] }, create: { id: "default" } });
});

// ---- helpers ---------------------------------------------------------------

const tag = () => Math.random().toString(36).slice(2, 10);
const randomPhone = () => `9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const sign = (raw) => createHmac("sha256", SECRET).update(raw).digest("hex");

function receivedEvent({ phone, text = "Hello", wamid = `wamid.in.${tag()}`, phoneNumberId = PHONE_NUMBER_ID, name = "Test Customer" }) {
  return {
    message: { id: wamid, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text }, kapso: { direction: "inbound", status: "received" } },
    conversation: { id: `conv_${tag()}`, phone_number: `+${phone}`, phone_number_id: phoneNumberId, kapso: { contact_name: name } },
    is_new_conversation: true,
    phone_number_id: phoneNumberId,
  };
}

async function webhook(payload, { event = "whatsapp.message.received", signature } = {}) {
  const raw = JSON.stringify(payload);
  const res = await fetch(`${BASE}/api/v1/webhooks/kapso/whatsapp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Event": event, "X-Webhook-Signature": signature ?? sign(raw), "X-Webhook-Payload-Version": "v2" },
    body: raw,
  });
  return { status: res.status, body: await res.json() };
}

const conversationOf = (phone) => prisma.whatsAppConversation.findUnique({ where: { phoneNumberId_phone: { phoneNumberId: PHONE_NUMBER_ID, phone } } });
/** The conversation's mode once it is `want` (or after the timeout): a hand-off is written after the reply is sent. */
async function modeOf(phone, want, timeoutMs = 3000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const c = await conversationOf(phone);
    if (c?.mode === want || Date.now() > until) return c?.mode;
    await new Promise((r) => setTimeout(r, 50));
  }
}
const outboundOf = (conversationId) => prisma.whatsAppMessage.findMany({ where: { conversationId, direction: "OUTBOUND" }, orderBy: { createdAt: "asc" } });

/** The reply runs after the 200; wait for it (or for proof it did not happen). */
async function settle(conversationId, { expect = 1, timeoutMs = 4000 } = {}) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const rows = await outboundOf(conversationId);
    const done = rows.length >= expect && rows.every((r) => r.status !== "sending");
    if (done || Date.now() > until) return rows;
    await new Promise((r) => setTimeout(r, 50));
  }
}
const quiet = (ms = 300) => new Promise((r) => setTimeout(r, ms));

const enableBot = (testNumbers) => api("/admin/whatsapp/settings", { method: "PUT", token: ADMIN, body: { enabled: true, testMode: true, testNumbers } });

// ---- webhook authentication -------------------------------------------------

test("webhook refuses every request while KAPSO_WEBHOOK_SECRET is unset", async () => {
  delete process.env.KAPSO_WEBHOOK_SECRET;
  try {
    const res = await webhook(receivedEvent({ phone: randomPhone() }));
    assert.equal(res.status, 503);
  } finally {
    process.env.KAPSO_WEBHOOK_SECRET = SECRET;
  }
});

test("webhook rejects a bad or missing signature and stores nothing", async () => {
  const phone = randomPhone();
  const bad = await webhook(receivedEvent({ phone }), { signature: "0".repeat(64) });
  assert.equal(bad.status, 401);
  const missing = await webhook(receivedEvent({ phone }), { signature: "" });
  assert.equal(missing.status, 401);
  assert.equal(await conversationOf(phone), null);
});

// ---- inbound storage + dedupe ----------------------------------------------

test("inbound message is stored once; a retried delivery is a duplicate", async () => {
  const phone = randomPhone();
  const event = receivedEvent({ phone, text: "Mujhe 500 mailer boxes chahiye" });
  const first = await webhook(event);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.deepEqual(first.body.data.outcomes, ["stored"]);
  const retry = await webhook(event);
  assert.deepEqual(retry.body.data.outcomes, ["duplicate"]);

  const convo = await conversationOf(phone);
  assert.equal(convo.contactName, "Test Customer");
  assert.equal(convo.mode, "BOT");
  const rows = await prisma.whatsAppMessage.findMany({ where: { conversationId: convo.id } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].body, "Mujhe 500 mailer boxes chahiye");
  assert.equal(rows[0].direction, "INBOUND");
});

test("a batched delivery stores every message", async () => {
  const phone = randomPhone();
  const res = await webhook({ data: [receivedEvent({ phone, text: "one" }), receivedEvent({ phone, text: "two" })] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.outcomes, ["stored", "stored"]);
  const convo = await conversationOf(phone);
  assert.equal(await prisma.whatsAppMessage.count({ where: { conversationId: convo.id } }), 2);
});

test("an Indian number is linked to the customer account with that phone", async () => {
  const buyer = await registerBuyer();
  const ten = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  await prisma.user.update({ where: { id: buyer.userId }, data: { phone: ten } });
  await webhook(receivedEvent({ phone: `91${ten}` }));
  const convo = await conversationOf(`91${ten}`);
  assert.equal(convo.userId, buyer.userId);
});

// ---- reply gating -----------------------------------------------------------

test("no automatic reply while the assistant is disabled (the default)", async () => {
  const phone = randomPhone();
  await webhook(receivedEvent({ phone }));
  await quiet();
  const convo = await conversationOf(phone);
  assert.equal((await outboundOf(convo.id)).length, 0);
  assert.equal(sent.length, 0);
});

test("test mode: only listed test numbers get a reply", async () => {
  const listed = randomPhone();
  const stranger = randomPhone();
  await enableBot([listed]);

  await webhook(receivedEvent({ phone: stranger }));
  await webhook(receivedEvent({ phone: listed, text: "Hi" }));

  const replies = await settle((await conversationOf(listed)).id);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].status, "sent");
  assert.equal(replies[0].sender, "BOT");
  assert.match(replies[0].wamid, /^wamid\.out\./);
  // The first reply introduces the assistant; test mode limits recipients and adds no label.
  assert.equal(replies[0].body, introduce(DEFAULT_AI.reply, "en"));
  assert.doesNotMatch(replies[0].body, /\btest\b/i);
  assert.equal(replies[0].intent, "product_enquiry");
  assert.equal(replies[0].language, "en", "language is detected from the customer's text, not chosen by the model");
  assert.equal(replies[0].model, "qwen3:8b");
  assert.ok(replies[0].latencyMs >= 0);

  await quiet();
  assert.equal((await outboundOf((await conversationOf(stranger)).id)).length, 0);

  // The request went to the Kapso proxy for OUR number, authenticated by API key.
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, `/meta/whatsapp/v24.0/${PHONE_NUMBER_ID}/messages`);
  assert.equal(sent[0].apiKey, API_KEY);
  assert.equal(sent[0].body.to, listed);
  // A buying question is sent with sales buttons; the text is the model's reply.
  assert.equal(sent[0].body.type, "interactive");
  assert.equal(sent[0].body.interactive.body.text, introduce(DEFAULT_AI.reply, "en"));
});

test("a message to a different business number is stored but never answered", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  await webhook(receivedEvent({ phone, phoneNumberId: "999999999" }));
  await quiet();
  assert.equal(sent.length, 0);
});

test("a conversation in HUMAN mode is not answered by the assistant", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  await webhook(receivedEvent({ phone }));
  const convo = await conversationOf(phone);
  await settle(convo.id);
  sent.length = 0;

  const mode = await api(`/admin/whatsapp/conversations/${convo.id}`, { method: "PATCH", token: ADMIN, body: { mode: "HUMAN" } });
  assert.equal(mode.status, 200);
  await webhook(receivedEvent({ phone, text: "still there?" }));
  await quiet();
  assert.equal(sent.length, 0);
});

test("a HUMAN chat nobody touched for 24 h goes back to the assistant; a recent staff action keeps it with the person", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  await webhook(receivedEvent({ phone }));
  const convo = await conversationOf(phone);
  await settle(convo.id);
  assert.equal((await api(`/admin/whatsapp/conversations/${convo.id}`, { method: "PATCH", token: ADMIN, body: { mode: "HUMAN" } })).status, 200);

  // Recent take-over: still the person's chat, and the list says when it will return.
  const list = await api("/admin/whatsapp/conversations?mode=HUMAN&take=100", { token: ADMIN });
  const row = list.body.data.rows.find((r) => r.id === convo.id);
  assert.equal(list.body.data.handbackHours, 24);
  assert.ok(new Date(row.handbackAt) - Date.now() > 23 * 3_600_000, "hand-back is about 24 h away");
  sent.length = 0;
  await webhook(receivedEvent({ phone, text: "anyone?" }));
  await quiet();
  assert.equal(sent.length, 0);

  // Age every staff event for this chat past the window: the next message is answered.
  const old = new Date(Date.now() - 25 * 3_600_000);
  await prisma.auditLog.updateMany({ where: { entityType: "WhatsAppConversation", entityId: convo.id }, data: { createdAt: old } });
  await webhook(receivedEvent({ phone, text: "Hello again" }));
  const replies = await settle(convo.id, { expect: 2 });
  assert.equal(replies.length, 2);
  assert.equal((await conversationOf(phone)).mode, "BOT");
  const event = await prisma.auditLog.findFirst({ where: { entityId: convo.id, eventType: "whatsapp.conversation_mode" }, orderBy: { createdAt: "desc" } });
  assert.equal(event.metadata.reason, "idle_handback");
});

// ---- outbound reliability ---------------------------------------------------

test("a transient provider error is retried; a 4xx is not", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  replyPlan = [503];
  await webhook(receivedEvent({ phone }));
  const [reply] = await settle((await conversationOf(phone)).id);
  assert.equal(reply.status, "sent");
  assert.equal(sent.length, 2, "one failed attempt, one retry");

  const other = randomPhone();
  await enableBot([other]);
  sent.length = 0;
  replyPlan = [400];
  await webhook(receivedEvent({ phone: other }));
  const [failed] = await settle((await conversationOf(other)).id);
  assert.equal(failed.status, "failed");
  assert.match(failed.error, /131047/);
  assert.equal(sent.length, 1, "no retry on a client error");
});

test("delivery statuses move forward and never back", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  await webhook(receivedEvent({ phone }));
  const [reply] = await settle((await conversationOf(phone)).id);
  const status = (s) => webhook({ message: { id: reply.wamid, type: "text", kapso: { direction: "outbound", status: s } }, phone_number_id: PHONE_NUMBER_ID }, { event: `whatsapp.message.${s}` });

  await status("delivered");
  await status("read");
  await status("delivered"); // late, out of order
  const row = await prisma.whatsAppMessage.findUnique({ where: { id: reply.id } });
  assert.equal(row.status, "read");
});

// ---- admin --------------------------------------------------------------------

test("admin endpoints require an admin", async () => {
  const buyer = await registerBuyer();
  assert.equal((await api("/admin/whatsapp/settings", { token: buyer.token })).status, 403);
  assert.equal((await api("/admin/whatsapp/conversations")).status, 401);
});

test("settings report the transport without exposing secrets, and validate test numbers", async () => {
  const res = await api("/admin/whatsapp/settings", { token: ADMIN });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.provider, "kapso");
  assert.equal(res.body.data.providerConfigured, true);
  assert.equal(res.body.data.webhookSecretSet, true);
  assert.ok(!JSON.stringify(res.body).includes(API_KEY));
  assert.ok(!JSON.stringify(res.body).includes(SECRET));

  const bad = await api("/admin/whatsapp/settings", { method: "PUT", token: ADMIN, body: { testNumbers: ["12"] } });
  assert.equal(bad.status, 400);
  const good = await api("/admin/whatsapp/settings", { method: "PUT", token: ADMIN, body: { testNumbers: ["98765 43210"] } });
  assert.deepEqual(good.body.data.testNumbers, ["919876543210"]);
});

test("agent reply takes the conversation over and is refused outside the 24-hour window", async () => {
  const phone = randomPhone();
  await webhook(receivedEvent({ phone }));
  const convo = await conversationOf(phone);

  const reply = await api(`/admin/whatsapp/conversations/${convo.id}/messages`, { method: "POST", token: ADMIN, body: { body: "Hello from the Zolo team" } });
  assert.equal(reply.status, 201, JSON.stringify(reply.body));
  assert.equal(reply.body.data.status, "SENT");
  assert.equal(reply.body.data.message.sender, "AGENT");
  assert.equal(await modeOf(phone, "HUMAN"), "HUMAN");

  const detail = await api(`/admin/whatsapp/conversations/${convo.id}`, { token: ADMIN });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.windowOpen, true);
  assert.deepEqual(detail.body.data.messages.map((m) => m.direction), ["INBOUND", "OUTBOUND"]);

  await prisma.whatsAppConversation.update({ where: { id: convo.id }, data: { lastInboundAt: new Date(Date.now() - 25 * 3600_000) } });
  const late = await api(`/admin/whatsapp/conversations/${convo.id}/messages`, { method: "POST", token: ADMIN, body: { body: "Are you there?" } });
  assert.equal(late.status, 409);
  assert.equal(late.body.code, "WHATSAPP_WINDOW_CLOSED");

  const missing = await api("/admin/whatsapp/conversations/does-not-exist", { token: ADMIN });
  assert.equal(missing.status, 404);

  const list = await api(`/admin/whatsapp/conversations?search=${phone.slice(-6)}`, { token: ADMIN });
  assert.equal(list.status, 200);
  assert.equal(list.body.data.rows[0].id, convo.id);
  assert.equal(list.body.data.rows[0].lastMessage.sender, "AGENT");
});

// ---- AI agent -------------------------------------------------------------------

test("the model sees the conversation history and only live catalogue facts", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  await webhook(receivedEvent({ phone, text: "Hello" }));
  const convo = await conversationOf(phone);
  await settle(convo.id);
  await webhook(receivedEvent({ phone, text: "mailer box ka rate?" }));
  await settle(convo.id, { expect: 2 });

  const call = aiCalls.at(-1);
  assert.equal(call.think, false);
  assert.equal(call.format.required.includes("reply"), true);
  const roles = call.messages.map((m) => m.role);
  assert.deepEqual(roles, ["system", "user", "assistant", "user"], "history: first question + first reply, then the new turn");
  assert.equal(call.messages[1].content, "Hello");
  assert.match(call.messages[3].content, /CONTEXT:[\s\S]*CUSTOMER MESSAGE:\nmailer box ka rate\?/);
});

test("a reply quoting a price that is not in the catalogue is replaced when the rewrite invents one too", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  const invented = { language: "en", intent: "price_enquiry", reply: "These boxes cost ₹7.25 each.", handoff: false };
  aiPlan = [invented, invented];
  await webhook(receivedEvent({ phone, text: "price of a sample box xyz-nothing-matches" }));
  const [reply] = await settle((await conversationOf(phone)).id);
  assert.equal(reply.guard, "ungrounded_price");
  assert.doesNotMatch(reply.body, /7\.25/);
  assert.match(reply.body, /team will confirm/);
});

test("an order number the customer does not own is never echoed", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  const invented = { language: "en", intent: "order_status", reply: "Your order ORD-99999 is shipped.", handoff: false };
  aiPlan = [invented, invented];
  await webhook(receivedEvent({ phone, text: "where is my order" }));
  const [reply] = await settle((await conversationOf(phone)).id);
  assert.equal(reply.guard, "ungrounded_order");
  assert.doesNotMatch(reply.body, /ORD-99999/);
});

test("when the model is down the customer still gets an honest acknowledgement", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  aiPlan = [500];
  await webhook(receivedEvent({ phone }));
  const [reply] = await settle((await conversationOf(phone)).id);
  assert.equal(reply.status, "sent");
  assert.equal(reply.guard, "ai_unavailable");
  assert.match(reply.body, /our team will reply shortly/);
});

test("a handoff switches the conversation to a human and notifies admins", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  aiPlan = [{ language: "en", intent: "complaint", reply: "Sorry about that. A Zolo team member will reply here soon.", handoff: true }];
  await webhook(receivedEvent({ phone, text: "My boxes arrived damaged!" }));
  const convo = await conversationOf(phone);
  await settle(convo.id);
  // The hand-off is written after the reply is sent (and, for damaged goods,
  // after the ticket), so wait for it rather than racing it.
  assert.equal(await modeOf(phone, "HUMAN"), "HUMAN");
  let note = null;
  for (let i = 0; i < 40 && !note; i += 1) {
    note = await prisma.notification.findFirst({ where: { type: "whatsapp.handoff", entityId: convo.id } });
    if (!note) await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(note, "admins were notified");
  assert.match(note.body, /damaged/);
});

test("a burst of messages gets one combined reply, not one per message", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  await webhook({ data: [receivedEvent({ phone, text: "hi" }), receivedEvent({ phone, text: "need pouches" }), receivedEvent({ phone, text: "500 pcs" })] });
  const convo = await conversationOf(phone);
  await settle(convo.id);
  await quiet();
  assert.equal((await outboundOf(convo.id)).length, 1);
  assert.match(aiCalls.at(-1).messages.at(-1).content, /hi\nneed pouches\n500 pcs$/);
});

test("non-text, non-image messages get a receipt, not an AI guess", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  const event = receivedEvent({ phone });
  event.message.type = "document";
  delete event.message.text;
  await webhook(event);
  const [reply] = await settle((await conversationOf(phone)).id);
  assert.equal(reply.intent, "media");
  assert.match(reply.body, /received your file/);
  assert.equal(aiCalls.length, 0);
});

test("an image goes to the waste-pickup flow, never the AI; an unreadable one is explained", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  const event = receivedEvent({ phone });
  event.message.type = "image"; // no media id or URL attached
  delete event.message.text;
  await webhook(event);
  const [reply] = await settle((await conversationOf(phone)).id);
  assert.equal(reply.intent, "waste_pickup");
  assert.equal(aiCalls.length, 0);
});

test("knowledge base: admin creates entries; titles are unique", async () => {
  const title = `Delivery policy ${tag()}`;
  const created = await api("/admin/whatsapp/knowledge", { method: "POST", token: ADMIN, body: { title, content: "Orders ship within the time stated on the quotation." } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const dupe = await api("/admin/whatsapp/knowledge", { method: "POST", token: ADMIN, body: { title, content: "Another text that is long enough." } });
  assert.equal(dupe.status, 409);
  const off = await api(`/admin/whatsapp/knowledge/${created.body.data.id}`, { method: "PATCH", token: ADMIN, body: { active: false } });
  assert.equal(off.body.data.active, false);
  assert.equal((await api("/admin/whatsapp/knowledge/nope", { method: "PATCH", token: ADMIN, body: { active: true } })).status, 404);
});

test("language is detected from the script and Hinglish vocabulary", () => {
  assert.equal(detectLanguage("Do you have cream jars?"), "en");
  assert.equal(detectLanguage("I want to talk to a real person"), "en");
  assert.equal(detectLanguage("bhai 500 mailer box chahiye"), "hinglish");
  assert.equal(detectLanguage("100 g wala size milega?"), "hinglish");
  assert.equal(detectLanguage("kal tak delivery ho jayegi na? guarantee do"), "hinglish");
  assert.equal(detectLanguage("Can you do it by tomorrow? I hope so"), "en");
  assert.equal(detectLanguage("मुझे चाय के लिए पाउच चाहिए"), "hi");
});

test("product search drops Hinglish filler and keeps product words", () => {
  assert.equal(searchText("bhai 500 mailer box chahiye logo print ke saath, rate kya hai?"), "500 mailer box logo print");
  assert.equal(searchText("मुझे पाउच चाहिए"), "मुझे पाउच चाहिए pouch");
  assert.equal(searchText("kya hai?"), "kya hai?");
});

test("guards: invented delivery times and prices are caught; the customer's own order number is not", () => {
  const none = { allowedAmounts: [], groundText: "Matching products: none" };
  assert.equal(checkReply("Delivery to Mumbai typically takes 3-5 business days.", none), "ungrounded_timeframe");
  assert.equal(checkReply("Aapka order 2 din mein aa jayega", none), "ungrounded_timeframe");
  assert.equal(checkReply("Only ₹12 per box!", none), "ungrounded_price");
  assert.equal(checkReply("Our team will check ORD-1234 for you.", { allowedAmounts: [], groundText: "Where is my order ORD-1234?" }), null);
  assert.equal(checkReply("Price is ₹500 per piece.", { allowedAmounts: [500], groundText: "price ₹500 per piece" }), null);
  assert.equal(checkReply("Ships within 2 days.", { allowedAmounts: [], groundText: "[Delivery] Orders ship within 2 days." }), null);
});

// ---- sales: product cards, quote / custom leads, more options -----------------

const buttonIdsOf = (s) => s?.body?.interactive?.action?.buttons?.map((b) => b.reply.id) ?? [];
const tapEvent = (phone, id, title = "tap") => {
  const e = receivedEvent({ phone });
  e.message.type = "interactive";
  delete e.message.text;
  e.message.interactive = { type: "button_reply", button_reply: { id, title } };
  return e;
};
const lastSentTo = (phone) => sent.filter((s) => s.body.to === phone).at(-1);

/** A product enquiry answered with a card; returns the card's tokenised button ids. */
async function recommend(phone, text = "corrugated shipping carton chahiye") {
  await webhook(receivedEvent({ phone, text }));
  const convo = await conversationOf(phone);
  await settle(convo.id);
  return { convo, ids: buttonIdsOf(lastSentTo(phone)) };
}

test("sales: a product enquiry gets catalogue products with quote / more / sales buttons", async () => {
  const word = `zephyrcarton${tag().replace(/\d/g, "q")}`; // unique, so it must rank first
  const product = await makeProduct({ name: `Shipping ${word}` });
  const phone = randomPhone();
  await enableBot([phone]);
  const { convo, ids } = await recommend(phone, `${word} chahiye`);
  assert.deepEqual(ids.map((id) => id.split(":").slice(0, 2).join(":")), ["sl:quote", "sl:more", "sl:human"]);
  const [row] = await outboundOf(convo.id);
  assert.ok(row.raw.rec.token, "the recommendation is stored for later taps");
  assert.ok(row.raw.rec.products.length >= 1 && row.raw.rec.products.length <= 3);
  const known = await prisma.product.count({ where: { id: { in: row.raw.rec.products } } });
  assert.equal(known, row.raw.rec.products.length, "only real catalogue ids are recommended");
  assert.ok(row.raw.rec.products.includes(product.id));
});

test("sales: a greeting is plain text with no buttons", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  aiPlan = [{ language: "en", intent: "greeting", reply: "Hello! How can we help?", handoff: false }];
  await webhook(receivedEvent({ phone, text: "Hello" }));
  const [row] = await settle((await conversationOf(phone)).id);
  assert.equal(lastSentTo(phone).body.type, "text");
  assert.equal(row.raw.rec, undefined);
});

test("sales: Get bulk quote raises ONE WhatsApp RFQ, at the MOQ when no quantity was given", async () => {
  await makeProduct({ name: "Corrugated Shipping Carton" });
  const phone = randomPhone();
  await enableBot([phone]);
  const { convo, ids } = await recommend(phone);
  const quoteId = ids.find((id) => id.startsWith("sl:quote:"));
  const token = quoteId.split(":")[2];

  await webhook(tapEvent(phone, quoteId, "Get bulk quote"));
  await settle(convo.id, { expect: 2 });
  const rfq = await prisma.rfq.findUnique({ where: { sourceRef: `wa:${token}:quote` }, include: { items: true } });
  assert.equal(rfq.source, "whatsapp");
  assert.equal(rfq.status, "SUBMITTED");
  assert.ok(rfq.items.every((i) => i.productId && i.quantity >= 1));
  assert.match(rfq.items[0].notes, /Quantity not stated/);
  assert.match(lastSentTo(phone).body.text.body, new RegExp(rfq.rfqNumber));
  const linked = await conversationOf(phone);
  assert.equal(linked.userId, rfq.userId, "the conversation is linked to the customer record");

  // A double tap neither duplicates the RFQ nor sends a second confirmation.
  await webhook(tapEvent(phone, quoteId, "Get bulk quote"));
  await quiet(600);
  assert.equal(await prisma.rfq.count({ where: { sourceRef: `wa:${token}:quote` } }), 1);
  assert.equal((await outboundOf(convo.id)).filter((m) => m.status !== "skipped").length, 2);
});

test("sales: a button token from another conversation does nothing there", async () => {
  await makeProduct({ name: "Corrugated Shipping Carton" });
  const owner = randomPhone();
  const other = randomPhone();
  await enableBot([owner, other]);
  const { ids } = await recommend(owner);
  const quoteId = ids.find((id) => id.startsWith("sl:quote:"));

  await webhook(tapEvent(other, quoteId, "Get bulk quote"));
  const [reply] = await settle((await conversationOf(other)).id);
  assert.match(reply.body, /expired/);
  assert.equal(await prisma.rfq.count({ where: { sourceRef: `wa:${quoteId.split(":")[2]}:quote` } }), 0);
});

test("sales: Custom quote records a sourcing enquiry, never an invented listing", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  await webhook(receivedEvent({ phone, text: "hi" }));
  const convo = await conversationOf(phone);
  await settle(convo.id);
  // A previous no-match recommendation in this conversation.
  const token = `tok${tag()}`;
  await prisma.whatsAppMessage.create({ data: {
    conversationId: convo.id, direction: "OUTBOUND", sender: "BOT", type: "interactive", body: "No match", status: "sent", intent: "custom_packaging",
    raw: { rec: { token, intent: "custom_packaging", products: [], shown: [], quantity: 2000, requirement: "bamboo fibre food trays 2000 pcs, call +91 98765 43210 or buyer@example.com" } },
  } });
  await webhook(tapEvent(phone, `sl:custom:${token}`, "Custom quote"));
  await settle(convo.id, { expect: 3 });
  const rfq = await prisma.rfq.findUnique({ where: { sourceRef: `wa:${token}:custom` }, include: { items: true } });
  assert.equal(rfq.items.length, 1);
  assert.equal(rfq.items[0].productId, null);
  assert.equal(rfq.items[0].productName, "Custom packaging (WhatsApp enquiry)");
  assert.equal(rfq.items[0].quantity, 2000);
  // Sellers can read RFQ notes/specs: contact details are removed, and the lead
  // waits for the sales team instead of being auto-matched.
  assert.equal(rfq.items[0].specs.requirement, "bamboo fibre food trays 2000 pcs, call [number removed] or [email removed]");
  assert.doesNotMatch(rfq.notes, /98765|example\.com/);
  assert.doesNotMatch(rfq.notes, new RegExp(phone));
  assert.equal(await prisma.rfqMatch.count({ where: { rfqId: rfq.id } }), 0);
});

test("sales: More options never repeats a product already shown", async () => {
  const word = `quillmailer${tag().replace(/\d/g, "q")}`;
  const made = [];
  for (let i = 0; i < 5; i += 1) made.push((await makeProduct({ name: `Mailer ${word}` })).id);
  const phone = randomPhone();
  await enableBot([phone]);
  const { convo, ids } = await recommend(phone, `${word} chahiye`);
  const first = (await outboundOf(convo.id))[0].raw.rec;
  await webhook(tapEvent(phone, ids.find((id) => id.startsWith("sl:more:")), "More options"));
  const rows = await settle(convo.id, { expect: 2 });
  const next = rows.at(-1).raw.rec;
  assert.equal(rows.at(-1).intent, "sales_more");
  const shownAgain = next.products.filter((id) => first.shown.includes(id));
  assert.equal(shownAgain.length, 0, "no product is suggested twice");
  assert.ok(next.products.some((id) => made.includes(id)), "the next matches are real catalogue products");
  assert.notEqual(next.token, first.token);
  assert.match(rows.at(-1).body, /More options from our catalogue|no more matching products/);
});

test("sales: Talk to sales hands the conversation to a person", async () => {
  await makeProduct({ name: "Corrugated Shipping Carton" });
  const phone = randomPhone();
  await enableBot([phone]);
  const { convo, ids } = await recommend(phone);
  await webhook(tapEvent(phone, ids.find((id) => id.startsWith("sl:human:")), "Talk to sales"));
  await settle(convo.id, { expect: 2 });
  assert.equal(await modeOf(phone, "HUMAN"), "HUMAN");
});

test("sales: a voice note is answered from its Kapso transcript", async () => {
  const phone = randomPhone();
  await enableBot([phone]);
  const e = receivedEvent({ phone });
  e.message.type = "audio";
  delete e.message.text;
  e.message.audio = { id: tag(), mime_type: "audio/ogg" };
  e.message.kapso.transcript = { text: "mujhe 500 pizza box chahiye" };
  await webhook(e);
  const convo = await conversationOf(phone);
  await settle(convo.id);
  const inbound = await prisma.whatsAppMessage.findFirst({ where: { conversationId: convo.id, direction: "INBOUND" } });
  assert.equal(inbound.body, "mujhe 500 pizza box chahiye");
  assert.equal(aiCalls.length, 1, "the transcript goes to the assistant, not a media receipt");
});

test("sales: admin overview lists WhatsApp leads with masked phones; admins only", async () => {
  await makeProduct({ name: "Corrugated Shipping Carton" });
  const phone = randomPhone();
  await enableBot([phone]);
  const { convo, ids } = await recommend(phone);
  await webhook(tapEvent(phone, ids.find((id) => id.startsWith("sl:quote:")), "Get bulk quote"));
  await settle(convo.id, { expect: 2 });

  const buyer = await registerBuyer();
  assert.equal((await api("/admin/whatsapp/sales", { token: buyer.token })).status, 403);
  const res = await api("/admin/whatsapp/sales", { token: ADMIN });
  assert.equal(res.status, 200);
  const entry = res.body.data.log.find((l) => l.customer.conversationId === convo.id);
  assert.ok(entry.lead?.rfqNumber);
  assert.ok(!JSON.stringify(res.body.data).includes(phone), "full numbers are never returned");
  assert.equal(res.body.data.catalogue.native, "not_connected");
  assert.ok(res.body.data.leads.some((l) => l.rfqNumber === entry.lead.rfqNumber && l.kind === "quote"));
});
