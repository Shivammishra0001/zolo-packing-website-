// WhatsApp template notifications: business events → verified values →
// queue → Kapso, with consent, test mode, Meta approval, dedupe, retries,
// delivery statuses, opt-out and button taps. Kapso is a local stub — no test
// talks to a live provider.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { startServer, stopServer, api, adminToken, makeProduct, makeAddress, unique } from "./helpers.mjs";
import { prisma } from "../src/lib/prisma.mjs";
import { _invalidateAllSettingsCaches } from "../src/services/settings.mjs";
import { resetRateLimits } from "../src/middleware/rate-limit.mjs";
import { processQueue, queueTemplate, MAX_PER_RECIPIENT_PER_HOUR } from "../src/services/whatsapp-notify/queue.mjs";
import { consentFields } from "../src/services/whatsapp-notify/consent.mjs";
import { inboundIntent } from "../src/services/whatsapp-notify/inbound.mjs";
import { setTemplateEnabled } from "../src/services/whatsapp-templates/store.mjs";
import { READY, TEMPLATES } from "../src/services/whatsapp-templates/registry/index.mjs";

const SECRET = "notify-webhook-secret";
const PHONE_NUMBER_ID = "100200300400501";
let BASE, ADMIN, stub, product, adminUser;
const sent = [];
let replyPlan = [];

function startStub() {
  return new Promise((resolve) => {
    stub = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        const parsed = JSON.parse(raw || "{}");
        if (parsed.status === "read") { res.writeHead(200); return res.end("{}"); }
        sent.push(parsed);
        const status = replyPlan.length ? replyPlan.shift() : 200;
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(status === 200
          ? { messages: [{ id: `wamid.tpl.${sent.length}.${Math.random().toString(36).slice(2, 8)}` }] }
          : { error: { message: `stub error ${status}`, code: status === 400 ? 132001 : 1 } }));
      });
    });
    stub.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${stub.address().port}`));
  });
}

before(async () => {
  const stubUrl = await startStub();
  Object.assign(process.env, {
    WHATSAPP_PROVIDER: "kapso", KAPSO_API_KEY: "kapso-test-key", KAPSO_PHONE_NUMBER_ID: PHONE_NUMBER_ID,
    KAPSO_WEBHOOK_SECRET: SECRET, KAPSO_API_BASE_URL: stubUrl, OLLAMA_BASE_URL: stubUrl, OLLAMA_TIMEOUT_MS: "2000",
  });
  BASE = (await startServer()).replace(/\/api\/v1$/, "");
  ADMIN = await adminToken();
  adminUser = await prisma.user.findFirst({ where: { role: "admin" } });
  await prisma.notificationSetting.updateMany({ data: { whatsappProvider: null, whatsappPhoneNumberId: null, whatsappAccessTokenEnc: null, whatsappEnabled: true } });
  _invalidateAllSettingsCaches();
  product = await makeProduct({ priceMinor: 25000, name: "Notify Mailer Box" });
});

after(async () => {
  await prisma.notificationSetting.updateMany({ data: { whatsappEnabled: false } });
  await prisma.whatsAppTemplate.deleteMany({});
  await prisma.whatsAppMessage.deleteMany({});
  await prisma.whatsAppConversation.deleteMany({});
  await prisma.whatsAppBotSetting.deleteMany({});
  stub.close();
  await stopServer();
});

/** Every ready template version approved + enabled, unless a test narrows it. */
async function approveAll({ except = [], enabled = true } = {}) {
  await prisma.whatsAppTemplate.deleteMany({});
  for (const t of TEMPLATES.filter((x) => x.status === READY)) {
    for (const language of Object.keys(t.languages)) {
      const id = `${t.name}|${language}`;
      await prisma.whatsAppTemplate.create({ data: { name: t.name, language, category: t.category, status: except.includes(id) ? "PENDING" : "APPROVED", enabled, metaId: `meta-${t.name}-${language}` } });
    }
  }
}

beforeEach(async () => {
  resetRateLimits(); // every test registers fresh customers
  sent.length = 0;
  replyPlan = [];
  await approveAll();
  await prisma.whatsAppBotSetting.upsert({ where: { id: "default" }, update: { enabled: false, testMode: true, testNumbers: [] }, create: { id: "default" } });
});

// ---- helpers ---------------------------------------------------------------

const randomMobile = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

async function buyer({ whatsappUpdates = true, testNumber = true } = {}) {
  const phone = randomMobile();
  const reg = await api("/auth/register", { method: "POST", body: { email: unique.email(), password: "Passw0rd1", firstName: "Asha", phone, accountType: "buyer", whatsappUpdates } });
  assert.equal(reg.status, 201, JSON.stringify(reg.body).slice(0, 200));
  if (testNumber) await prisma.whatsAppBotSetting.update({ where: { id: "default" }, data: { testNumbers: { push: `91${phone}` } } });
  return { token: reg.body.data.accessToken, userId: reg.body.data.user.id, to: `91${phone}` };
}

async function placeOrder(token, extra = {}) {
  await api("/cart/items", { method: "POST", token, body: { productId: product.id, quantity: product.moq ?? 1 } });
  const addr = await api("/addresses", { method: "POST", token, body: { kind: "shipping", name: "Asha", phone: "9876543210", line1: "5 MG Rd", city: "Bengaluru", state: "Karnataka", postalCode: "560001" } });
  const placed = await api("/checkout/place", { method: "POST", token, body: { shippingAddressId: addr.body.data.id, paymentMethod: "neft", idempotencyKey: `n-${Math.random()}`, ...extra } });
  assert.equal(placed.status, 201, JSON.stringify(placed.body).slice(0, 200));
  return placed.body.data;
}

const deliveriesFor = (userId, templateName) => prisma.notificationDelivery.findMany({ where: { userId, channel: "whatsapp", ...(templateName ? { templateName } : {}) }, orderBy: { createdAt: "asc" } });

async function settled(userId, templateName, { status = "SENT", timeoutMs = 6000 } = {}) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const rows = await deliveriesFor(userId, templateName);
    if (rows.some((r) => r.status === status) || Date.now() > until) return rows;
    await new Promise((r) => setTimeout(r, 50));
  }
}

const templateSends = (name) => sent.filter((m) => m.type === "template" && m.template?.name === name);
const sign = (raw) => createHmac("sha256", SECRET).update(raw).digest("hex");

async function webhook(payload, event) {
  const raw = JSON.stringify(payload);
  const res = await fetch(`${BASE}/api/v1/webhooks/kapso/whatsapp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Webhook-Event": event, "X-Webhook-Signature": sign(raw), "X-Webhook-Payload-Version": "v2" },
    body: raw,
  });
  assert.equal(res.status, 200);
}

const inbound = (to, message) => ({
  message: { id: `wamid.in.${Math.random().toString(36).slice(2)}`, timestamp: String(Math.floor(Date.now() / 1000)), kapso: { direction: "inbound", status: "received" }, ...message },
  conversation: { id: `conv_${Math.random().toString(36).slice(2)}`, phone_number: `+${to}`, phone_number_id: PHONE_NUMBER_ID },
  phone_number_id: PHONE_NUMBER_ID,
});

// ---- business events → templates ---------------------------------------------

test("placing an order sends the approved order-received template with verified values", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);

  const rows = await settled(b.userId, "zolo_order_received");
  const row = rows.find((r) => r.status === "SENT");
  assert.ok(row, `expected a SENT delivery, got ${JSON.stringify(rows.map((r) => [r.status, r.error]))}`);
  assert.equal(row.language, "en");
  assert.match(row.providerMessageId, /^wamid\.tpl\./);

  const [msg] = templateSends("zolo_order_received");
  assert.equal(msg.to, b.to);
  const body = msg.template.components.find((c) => c.type === "body").parameters;
  assert.deepEqual(body.map((p) => p.parameter_name), ["customer_name", "order_number", "order_total"]);
  assert.equal(body[0].text, "Asha");
  assert.equal(body[1].text, order.orderNumber);
  const button = msg.template.components.find((c) => c.type === "button");
  assert.deepEqual(button.parameters, [{ type: "text", text: order.id }], "the View order link carries the order id");
  assert.equal(sent.filter((m) => m.type === "text").length, 0, "no free-form text is sent alongside the template");
});

test("admin status changes send confirmed / delivered once each, verified against the order", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);
  await settled(b.userId, "zolo_order_received");

  for (const status of ["CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"]) {
    const r = await api(`/admin/orders/${order.id}/status`, { method: "PATCH", token: ADMIN, body: { status } });
    assert.equal(r.status, 200, `${status}: ${JSON.stringify(r.body).slice(0, 200)}`);
  }
  await settled(b.userId, "zolo_order_delivered");
  assert.equal(templateSends("zolo_order_confirmed").length, 1);
  assert.equal(templateSends("zolo_order_dispatched").length, 1);
  assert.equal(templateSends("zolo_order_delivered").length, 1);

  // A repeated event never sends twice.
  const again = await queueTemplate({ key: "order_delivered", userId: b.userId, entityType: "Order", entityId: order.id });
  assert.equal(again.status, "DUPLICATE");
});

test("a customer cancelling their own order gets the cancellation template", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);
  const r = await api(`/orders/${order.id}/cancel`, { method: "POST", token: b.token, body: { reason: "Ordered twice" } });
  assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 200));
  const rows = await settled(b.userId, "zolo_order_cancelled");
  assert.ok(rows.some((x) => x.status === "SENT"));
});

// ---- verification: no false confirmations ------------------------------------

test("a template is refused when the record does not show the announced state", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);

  const delivered = await queueTemplate({ key: "order_delivered", userId: b.userId, entityType: "Order", entityId: order.id });
  assert.equal(delivered.status, "SKIPPED");
  assert.match(delivered.reason, /not delivered/);

  const payment = await prisma.payment.findFirst({ where: { orderId: order.id } });
  if (payment) {
    const paid = await queueTemplate({ key: "payment_received", userId: b.userId, entityType: "Payment", entityId: payment.id });
    assert.equal(paid.status, "SKIPPED");
    assert.match(paid.reason, /not received/);
  }
  assert.equal(templateSends("zolo_order_delivered").length + templateSends("zolo_payment_received").length, 0);
});

test("a template about someone else's record is never sent", async () => {
  const owner = await buyer();
  const other = await buyer();
  const order = await placeOrder(owner.token);
  const r = await queueTemplate({ key: "order_received", userId: other.userId, entityType: "Order", entityId: order.id });
  assert.equal(r.status, "SKIPPED");
  assert.match(r.reason, /not found for this customer/);
  assert.equal(sent.filter((m) => m.to === other.to).length, 0);
});

// ---- gates -------------------------------------------------------------------

test("nothing is sent while the template is pending at Meta or disabled by the admin", async () => {
  const b = await buyer();
  await approveAll({ except: ["zolo_order_received|en", "zolo_order_received|hi"] });
  await placeOrder(b.token);
  const [pending] = await settled(b.userId, "zolo_order_received", { status: "SKIPPED" });
  assert.match(pending.error, /template is not approved and enabled yet/);

  await approveAll({ enabled: false });
  const order = await placeOrder(b.token);
  const r = await queueTemplate({ key: "order_received", userId: b.userId, entityType: "Order", entityId: order.id });
  assert.equal(r.status, "SKIPPED");
  assert.equal(templateSends("zolo_order_received").length, 0);
});

test("customers who opted out at registration, or numbers outside test mode, get nothing", async () => {
  const optedOut = await buyer({ whatsappUpdates: false });
  const user = await prisma.user.findUnique({ where: { id: optedOut.userId } });
  assert.equal(user.preferences.whatsapp, false);
  assert.equal(user.whatsappConsentSource, "registration");
  assert.equal(user.whatsappConsentAt, null);
  await placeOrder(optedOut.token);
  const [skip] = await settled(optedOut.userId, "zolo_order_received", { status: "SKIPPED" });
  assert.match(skip.error, /opted out/);

  const stranger = await buyer({ testNumber: false });
  await placeOrder(stranger.token);
  const [gated] = await settled(stranger.userId, "zolo_order_received", { status: "SKIPPED" });
  assert.match(gated.error, /Test mode/);
  assert.equal(sent.length, 0);
});

test("checkout records the WhatsApp choice before the order message is decided", async () => {
  const b = await buyer();
  await placeOrder(b.token, { whatsappUpdates: false });
  const user = await prisma.user.findUnique({ where: { id: b.userId } });
  assert.equal(user.preferences.whatsapp, false);
  assert.equal(user.whatsappConsentSource, "checkout");
  const [skip] = await settled(b.userId, "zolo_order_received", { status: "SKIPPED" });
  assert.match(skip.error, /opted out/);
});

test("Hindi is used for a customer who chats in Hindi, English when Hindi is not approved", async () => {
  const b = await buyer();
  const conv = await prisma.whatsAppConversation.create({ data: { phoneNumberId: PHONE_NUMBER_ID, phone: b.to, userId: b.userId, lastInboundAt: new Date() } });
  await prisma.whatsAppMessage.create({ data: { conversationId: conv.id, direction: "OUTBOUND", sender: "BOT", wamid: `wamid.hi.${Date.now()}`, type: "text", body: "नमस्ते", status: "sent", language: "hi" } });

  await placeOrder(b.token);
  const [hi] = (await settled(b.userId, "zolo_order_received")).filter((r) => r.status === "SENT");
  assert.equal(hi.language, "hi");

  await approveAll({ except: ["zolo_order_confirmed|hi"] });
  const order = await placeOrder(b.token);
  await api(`/admin/orders/${order.id}/status`, { method: "PATCH", token: ADMIN, body: { status: "CONFIRMED" } });
  const [en] = (await settled(b.userId, "zolo_order_confirmed")).filter((r) => r.status === "SENT");
  assert.equal(en.language, "en", "falls back to the approved English version");
});

test("the per-recipient hourly limit stops a flood", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);
  await settled(b.userId, "zolo_order_received");
  await prisma.notificationDelivery.createMany({
    data: Array.from({ length: MAX_PER_RECIPIENT_PER_HOUR }, (_, i) => ({ channel: "whatsapp", provider: "kapso", recipient: b.to, messageType: "TEST", templateName: "zolo_order_confirmed", status: "SENT", dedupeKey: `flood-${order.id}-${i}` })),
  });
  await api(`/admin/orders/${order.id}/status`, { method: "PATCH", token: ADMIN, body: { status: "CONFIRMED" } });
  const [limited] = await settled(b.userId, "zolo_order_confirmed", { status: "SKIPPED" });
  assert.match(limited.error, /Rate limit/);
});

// ---- queue: retries, failures, statuses ------------------------------------------

test("a transient provider error is retried later; a 4xx fails without retry", async () => {
  const b = await buyer();
  replyPlan = [503, 503, 503];
  const order = await placeOrder(b.token);
  let [row] = await deliveriesFor(b.userId, "zolo_order_received");
  for (let i = 0; i < 80 && row.attempts === 0; i += 1) {
    await new Promise((r) => setTimeout(r, 50));
    [row] = await deliveriesFor(b.userId, "zolo_order_received");
  }
  await new Promise((r) => setTimeout(r, 2500)); // the three quick in-process attempts
  [row] = await deliveriesFor(b.userId, "zolo_order_received");
  assert.equal(row.status, "PENDING", `sends seen: ${JSON.stringify(sent.map((m) => [m.type, m.template?.name ?? m.text?.body?.slice(0, 30)]))}, plan left ${replyPlan.length}`);
  assert.equal(row.attempts, 1);
  assert.ok(row.nextAttemptAt > new Date(), "the next attempt is scheduled with backoff");

  await prisma.notificationDelivery.update({ where: { id: row.id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
  await processQueue();
  [row] = await deliveriesFor(b.userId, "zolo_order_received");
  assert.equal(row.status, "SENT");
  assert.equal(row.attempts, 2);

  replyPlan = [400];
  await api(`/admin/orders/${order.id}/status`, { method: "PATCH", token: ADMIN, body: { status: "CONFIRMED" } });
  const [failed] = await settled(b.userId, "zolo_order_confirmed", { status: "FAILED" });
  assert.equal(failed.status, "FAILED");
  assert.match(failed.error, /132001/);
});

test("delivery and read webhooks move the template delivery forward, never back", async () => {
  const b = await buyer();
  await placeOrder(b.token);
  const [row] = (await settled(b.userId, "zolo_order_received")).filter((r) => r.status === "SENT");
  const status = (s) => ({ message: { id: row.providerMessageId, kapso: { direction: "outbound", status: s } }, phone_number_id: PHONE_NUMBER_ID });

  await webhook(status("delivered"), "whatsapp.message.delivered");
  await webhook(status("read"), "whatsapp.message.read");
  await webhook(status("delivered"), "whatsapp.message.delivered");
  const after = await prisma.notificationDelivery.findUnique({ where: { id: row.id } });
  assert.equal(after.status, "READ");
  assert.ok(after.deliveredAt && after.readAt);
});

// ---- inbound: opt-out and button taps -------------------------------------------

test("STOP opts the customer out even while the assistant is off", async () => {
  const b = await buyer();
  await webhook(inbound(b.to, { type: "text", text: { body: "STOP" } }), "whatsapp.message.received");
  const user = await prisma.user.findUnique({ where: { id: b.userId } });
  assert.equal(user.preferences.whatsapp, false);
  assert.equal(user.preferences.promotions, false);
  assert.equal(user.whatsappConsentSource, "whatsapp_stop");

  await placeOrder(b.token);
  const [skip] = await settled(b.userId, "zolo_order_received", { status: "SKIPPED" });
  assert.match(skip.error, /opted out/);
});

test("tapping 'Talk to our team' hands the chat to a person without asking the AI", async () => {
  const b = await buyer();
  await api("/admin/whatsapp/settings", { method: "PUT", token: ADMIN, body: { enabled: true, testMode: true, testNumbers: [b.to] } });
  await webhook(inbound(b.to, { type: "button", button: { text: "Talk to our team", payload: "Talk to our team" } }), "whatsapp.message.received");

  const conv = await prisma.whatsAppConversation.findFirst({ where: { phone: b.to } });
  for (let i = 0; i < 80; i += 1) {
    const c = await prisma.whatsAppConversation.findUnique({ where: { id: conv.id } });
    if (c.mode === "HUMAN") break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const c = await prisma.whatsAppConversation.findUnique({ where: { id: conv.id } });
  assert.equal(c.mode, "HUMAN");
  const reply = await prisma.whatsAppMessage.findFirst({ where: { conversationId: conv.id, direction: "OUTBOUND" } });
  assert.equal(reply.intent, "handoff");
  assert.match(reply.body, /Our team will reply/);
  assert.equal(reply.model, null, "no model was involved");
});

test("an event without a template sends free text only inside the 24-hour window", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);
  await settled(b.userId, "zolo_order_received");
  // PROCESSING has no template.
  await api(`/admin/orders/${order.id}/status`, { method: "PATCH", token: ADMIN, body: { status: "CONFIRMED" } });
  await api(`/admin/orders/${order.id}/status`, { method: "PATCH", token: ADMIN, body: { status: "PROCESSING" } });
  const rows = await prisma.notificationDelivery.findMany({ where: { userId: b.userId, channel: "whatsapp", messageType: "ORDER_STATUS_CHANGED" } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "SKIPPED");
  assert.match(rows[0].error, /24-hour/);
  assert.equal(sent.filter((m) => m.type === "text").length, 0);
});

// ---- admin switch + units ----------------------------------------------------------

test("drafts and unapproved templates cannot be enabled", async () => {
  await assert.rejects(setTemplateEnabled("zolo_sample_ready", true, adminUser.id), /not built yet/);
  await approveAll({ except: ["zolo_payout_processed|en", "zolo_payout_processed|hi"], enabled: false });
  await assert.rejects(setTemplateEnabled("zolo_payout_processed", true, adminUser.id), /No version of this template is approved/);
  const ok = await setTemplateEnabled("zolo_order_received", true, adminUser.id);
  assert.deepEqual(ok, { name: "zolo_order_received", enabled: true });
});

test("consent fields and inbound intents", () => {
  const now = new Date("2026-12-18T10:00:00Z");
  assert.deepEqual(consentFields({ whatsapp: true }, "checkout", now), { whatsappConsentAt: now, whatsappConsentSource: "checkout" });
  assert.deepEqual(consentFields({ promotions: false }, "settings", now), { marketingConsentAt: null, marketingConsentSource: "settings" });
  assert.deepEqual(consentFields({ sms: true }, "settings", now), {});
  assert.equal(inboundIntent({ type: "text", body: " Stop " }), "opt_out");
  assert.equal(inboundIntent({ type: "button", body: "टीम से बात करें" }), "handoff");
  assert.equal(inboundIntent({ type: "text", body: "Talk to our team" }), null, "typed text is the AI's job; only a real button tap is routed");
});

// ---- review regressions ------------------------------------------------------------

const openWindow = (to) => prisma.whatsAppConversation.create({ data: { phoneNumberId: PHONE_NUMBER_ID, phone: to, lastInboundAt: new Date() } });

/** A due job, as queueTemplate would have left it, without triggering the worker. */
const queuedJob = (b, name, entityType, entityId, extra = {}) => prisma.notificationDelivery.create({
  data: {
    channel: "whatsapp", provider: "kapso", recipient: b.to, messageType: "TEST", templateName: name, language: "en", payload: {},
    dedupeKey: `test:${name}:${entityId}:${Math.random()}`, entityType, entityId, userId: b.userId, status: "PENDING", nextAttemptAt: new Date(), ...extra,
  },
});

test("STOP! from a chat never linked to the account still opts that account out", async () => {
  const b = await buyer();
  // The number wrote to us before registering, so the conversation has no userId.
  await prisma.whatsAppConversation.create({ data: { phoneNumberId: PHONE_NUMBER_ID, phone: b.to, lastInboundAt: new Date() } });
  await webhook(inbound(b.to, { type: "text", text: { body: "Stop!" } }), "whatsapp.message.received");
  const user = await prisma.user.findUnique({ where: { id: b.userId } });
  assert.equal(user.preferences.whatsapp, false);
  assert.equal(user.whatsappConsentSource, "whatsapp_stop");
  assert.equal(inboundIntent({ type: "text", body: "please stop." }), "opt_out");
  assert.equal(inboundIntent({ type: "text", body: "don't stop the order" }), null, "only the keyword on its own counts");
});

test("a template Meta filed as MARKETING needs a marketing opt-in, whatever we submitted it as", async () => {
  const b = await buyer();
  await prisma.whatsAppTemplate.updateMany({ where: { name: "zolo_order_received" }, data: { category: "MARKETING" } });
  await placeOrder(b.token);
  const [skip] = await settled(b.userId, "zolo_order_received", { status: "SKIPPED" });
  assert.match(skip.error, /marketing opt-in/);
  assert.equal(templateSends("zolo_order_received").length, 0);
});

test("test mode and the per-event switch are re-checked when a queued job is sent", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);
  await settled(b.userId, "zolo_order_received");
  await api(`/admin/orders/${order.id}/status`, { method: "PATCH", token: ADMIN, body: { status: "CONFIRMED" } });
  await settled(b.userId, "zolo_order_confirmed");
  sent.length = 0;

  // Queued earlier; test mode then narrowed to other numbers.
  const job = await queuedJob(b, "zolo_order_confirmed", "Order", order.id);
  await prisma.whatsAppBotSetting.update({ where: { id: "default" }, data: { testNumbers: [] } });
  await processQueue();
  let row = await prisma.notificationDelivery.findUnique({ where: { id: job.id } });
  assert.equal(row.status, "SKIPPED");
  assert.match(row.error, /Test mode/);

  // The admin turned WhatsApp off for this event in Settings.
  await prisma.whatsAppBotSetting.update({ where: { id: "default" }, data: { testNumbers: [b.to] } });
  await prisma.notificationSetting.updateMany({ data: { eventMatrix: { ORDER_CONFIRMED: { whatsapp: false } } } });
  _invalidateAllSettingsCaches();
  try {
    const job2 = await queuedJob(b, "zolo_order_confirmed", "Order", order.id);
    await processQueue();
    row = await prisma.notificationDelivery.findUnique({ where: { id: job2.id } });
    assert.equal(row.status, "SKIPPED");
    assert.match(row.error, /turned off for this event/);
  } finally {
    await prisma.notificationSetting.updateMany({ data: { eventMatrix: {} } });
    _invalidateAllSettingsCaches();
  }
  assert.equal(templateSends("zolo_order_confirmed").length, 0);
});

test("a queued confirmation is not sent once the order has been cancelled", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);
  await settled(b.userId, "zolo_order_received");
  const cancel = await api(`/orders/${order.id}/cancel`, { method: "POST", token: b.token, body: { reason: "Changed my mind" } });
  assert.equal(cancel.status, 200);
  await settled(b.userId, "zolo_order_cancelled"); // let that run's worker finish first
  sent.length = 0;
  const job = await queuedJob(b, "zolo_order_confirmed", "Order", order.id);
  await processQueue();
  const row = await prisma.notificationDelivery.findUnique({ where: { id: job.id } });
  assert.equal(row.status, "SKIPPED");
  assert.match(row.error, /No longer true/);
  assert.equal(templateSends("zolo_order_confirmed").length, 0);
});

test("a job whose last attempt never recorded an outcome is failed, not resent", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);
  await settled(b.userId, "zolo_order_received");
  sent.length = 0;
  const job = await queuedJob(b, "zolo_order_received", "Order", order.id, { attempts: 4, nextAttemptAt: new Date(Date.now() - 1000) });
  await processQueue();
  const row = await prisma.notificationDelivery.findUnique({ where: { id: job.id } });
  assert.equal(row.status, "FAILED");
  assert.match(row.error, /Outcome unknown/);
  assert.equal(sent.length, 0);
});

test("inside the 24-hour window, free text stands in for an unapproved template — only to test numbers", async () => {
  await approveAll({ except: ["zolo_order_received|en", "zolo_order_received|hi"] });
  const b = await buyer();
  await openWindow(b.to);
  await placeOrder(b.token);
  const rows = await settled(b.userId, null);
  assert.ok(rows.some((r) => r.status === "SENT" && r.templateName === null), JSON.stringify(rows.map((r) => [r.status, r.error])));
  assert.equal(sent.filter((m) => m.type === "text" && m.to === b.to).length, 1);

  const stranger = await buyer({ testNumber: false });
  await openWindow(stranger.to);
  await placeOrder(stranger.token);
  const [skip] = await settled(stranger.userId, "zolo_order_received", { status: "SKIPPED" });
  assert.match(skip.error, /Test mode/);
  assert.equal(sent.filter((m) => m.to === stranger.to).length, 0);
});

test("rescheduling a pickup back to an earlier date still tells the customer", async () => {
  const material = `Notify cardboard ${Math.random().toString(36).slice(2, 7)}`;
  const rule = (await api("/admin/recycling/rules", { method: "POST", token: ADMIN, body: { material, unit: "kg", creditsPerUnit: 10, minQuantity: 1, maxQuantity: 100 } })).body.data;
  const b = await buyer();
  const pickupAddressId = await makeAddress(b.token);
  const req = (await api("/recycling/requests", { method: "POST", token: b.token, body: { material, unit: "kg", estimatedQuantity: 5, pickupAddressId } })).body.data;
  try {
    const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
    for (const date of [day(2), day(4), day(2)]) {
      const r = await api(`/admin/recycling/requests/${req.id}/pickup`, { method: "POST", token: ADMIN, body: { date } });
      assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 200));
    }
    for (let i = 0; i < 80 && templateSends("zolo_pickup_confirmed").length < 3; i += 1) await new Promise((r) => setTimeout(r, 50));
    assert.equal(templateSends("zolo_pickup_confirmed").length, 3);
  } finally {
    await prisma.notificationDelivery.deleteMany({ where: { entityId: req.id } });
    await prisma.recyclingRequest.deleteMany({ where: { id: req.id } });
    await prisma.recyclingRule.deleteMany({ where: { id: rule.id } });
  }
});

// ---- admin dashboard API -------------------------------------------------------------

test("admin sees every template with its Meta state, previews and usage; buyers are refused", async () => {
  const b = await buyer();
  await placeOrder(b.token);
  await settled(b.userId, "zolo_order_received");

  const res = await api("/admin/whatsapp/templates", { token: ADMIN });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.templates.length, TEMPLATES.length);
  const received = res.body.data.templates.find((t) => t.name === "zolo_order_received");
  assert.equal(received.enabled, true);
  assert.equal(received.moduleLabel, "E-commerce");
  assert.deepEqual(received.versions.map((v) => v.status).sort(), ["APPROVED", "APPROVED"]);
  assert.ok(received.versions.every((v) => typeof v.preview.body === "string" && v.preview.body.length > 0));
  assert.ok(received.usage.SENT >= 1);

  assert.equal((await api("/admin/whatsapp/templates", { token: b.token })).status, 403);
});

test("admin enables and disables a template; drafts and bad bodies are refused", async () => {
  const off = await api("/admin/whatsapp/templates/zolo_order_received", { method: "PATCH", token: ADMIN, body: { enabled: false } });
  assert.equal(off.status, 200);
  assert.equal((await prisma.whatsAppTemplate.findFirst({ where: { name: "zolo_order_received" } })).enabled, false);

  const draft = await api("/admin/whatsapp/templates/zolo_sample_ready", { method: "PATCH", token: ADMIN, body: { enabled: true } });
  assert.equal(draft.status, 409);
  assert.equal(draft.body.code, "TEMPLATE_IS_DRAFT");
  assert.equal((await api("/admin/whatsapp/templates/zolo_nope", { method: "PATCH", token: ADMIN, body: { enabled: true } })).status, 404);
  assert.equal((await api("/admin/whatsapp/templates/zolo_order_received", { method: "PATCH", token: ADMIN, body: { enabled: "yes" } })).status, 400);
});

test("only a failed template delivery can be retried, and the retry is audited", async () => {
  const b = await buyer();
  const order = await placeOrder(b.token);
  const [sentRow] = (await settled(b.userId, "zolo_order_received")).filter((r) => r.status === "SENT");
  const refused = await api(`/admin/whatsapp/deliveries/${sentRow.id}/retry`, { method: "POST", token: ADMIN });
  assert.equal(refused.status, 409, "re-sending a delivered message would notify the customer twice");

  const failed = await queuedJob(b, "zolo_order_received", "Order", order.id, { status: "FAILED", error: "stub", attempts: 1 });
  const retried = await api(`/admin/whatsapp/deliveries/${failed.id}/retry`, { method: "POST", token: ADMIN });
  assert.equal(retried.status, 200, JSON.stringify(retried.body));
  assert.equal(retried.body.data.status, "PENDING");
  const audit = await prisma.auditLog.findFirst({ where: { eventType: "whatsapp.delivery_retried", entityId: failed.id } });
  assert.ok(audit);
  assert.equal((await api("/admin/whatsapp/deliveries/nope/retry", { method: "POST", token: ADMIN })).status, 404);
});

test("the delivery log filters to template messages; consent is shown as counts only", async () => {
  const b = await buyer();
  await placeOrder(b.token);
  await settled(b.userId, "zolo_order_received");
  const log = await api("/admin/settings/notifications/deliveries?channel=whatsapp&template=zolo_order_received", { token: ADMIN });
  assert.equal(log.status, 200);
  assert.ok(log.body.data.deliveries.length >= 1);
  assert.ok(log.body.data.deliveries.every((d) => d.templateName === "zolo_order_received" && "attempts" in d));

  const consent = await api("/admin/whatsapp/consent", { token: ADMIN });
  assert.equal(consent.status, 200);
  for (const k of ["customers", "withPhone", "optedOut", "consentRecorded", "marketingOptIn"]) assert.equal(typeof consent.body.data[k], "number");
  assert.ok(consent.body.data.bySource.registration >= 1);
  assert.ok(!JSON.stringify(consent.body.data).includes(b.to.slice(2)), "no phone numbers in the consent summary");
});
