// WhatsApp waste pickup, end to end through the real webhook and API:
// photo -> AI observations (stub) -> deterministic quote -> buttons -> location
// -> address -> slot -> RecyclingRequest -> collector offer/accept -> completion
// -> admin approval -> payout. Kapso, Ollama and the media host are local stubs.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHash, createHmac } from "node:crypto";
import { startServer, stopServer, api, adminToken } from "./helpers.mjs";
import { prisma } from "../src/lib/prisma.mjs";
import { _invalidateAllSettingsCaches } from "../src/services/settings.mjs";
import { resetRateLimits } from "../src/middleware/rate-limit.mjs";
import { processAnalysisQueue } from "../src/services/waste-pickup/analysis.mjs";
import { splitLandmark } from "../src/services/waste-pickup/flow.mjs";

const SECRET = "test-webhook-secret";
const PHONE_NUMBER_ID = "100200300400501";
// A real JPEG signature followed by filler: enough for the signature check.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const JPEG_SHA = createHash("sha256").update(JPEG).digest("base64");
const CENTRE = { lat: 28.5355, lng: 77.391 }; // Noida
const CARDBOARD = { is_waste_paper: true, material: "cardboard", form: "intact_boxes", item_count_min: 12, item_count_max: 18, pile_size: "waist_high_pile", condition: "dry_clean", non_paper_items: [], reference_objects: ["door"], confidence: "medium", reason: "Stack of brown corrugated boxes." };
const NOT_WASTE = { ...CARDBOARD, is_waste_paper: false, material: "other", form: "single_item", non_paper_items: ["foam"], reason: "A new gift box with a foam insert." };

let BASE, ADMIN, stub, stubUrl, ruleId;
let parkedRules = []; // other tests' active cardboard rules, restored in after()
const sent = [];
let visionPlan = [];
const visionCalls = [];

function startStub() {
  return new Promise((resolve) => {
    stub = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        if (req.url.startsWith("/media/")) { res.writeHead(200, { "Content-Type": "image/jpeg" }); return res.end(JPEG); }
        res.setHeader("Content-Type", "application/json");
        const body = JSON.parse(raw || "{}");
        if (req.url === "/api/embed") return res.end(JSON.stringify({ embeddings: (Array.isArray(body.input) ? body.input : [body.input]).map(() => [1, 0, 0]) }));
        if (req.url === "/api/chat") {
          const isVision = body.messages?.some((m) => m.images?.length);
          if (isVision) visionCalls.push(body.model);
          const content = isVision ? (visionPlan.shift() ?? CARDBOARD) : { language: "en", intent: "greeting", reply: "Hello! How can we help?", handoff: false };
          return res.end(JSON.stringify({ message: { role: "assistant", content: JSON.stringify(content) }, eval_count: 10, prompt_eval_count: 100 }));
        }
        if (body.status === "read") return res.end(JSON.stringify({ success: true }));
        sent.push({ to: body.to, type: body.type, body });
        res.end(JSON.stringify({ messaging_product: "whatsapp", messages: [{ id: `wamid.out.${sent.length}.${Date.now()}` }] }));
      });
    });
    stub.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${stub.address().port}`));
  });
}

before(async () => {
  stubUrl = await startStub();
  Object.assign(process.env, {
    WHATSAPP_PROVIDER: "kapso", KAPSO_API_KEY: "kapso-test-key", KAPSO_PHONE_NUMBER_ID: PHONE_NUMBER_ID, KAPSO_WEBHOOK_SECRET: SECRET,
    KAPSO_API_BASE_URL: stubUrl, OLLAMA_BASE_URL: stubUrl, OLLAMA_TIMEOUT_MS: "5000", OLLAMA_VISION_TIMEOUT_MS: "5000",
  });
  BASE = (await startServer()).replace(/\/api\/v1$/, "");
  ADMIN = await adminToken();
  await prisma.notificationSetting.updateMany({ data: { whatsappProvider: null, whatsappPhoneNumberId: null, whatsappAccessTokenEnc: null } });
  _invalidateAllSettingsCaches();
  const others = await prisma.recyclingRule.findMany({ where: { isActive: true, archivedAt: null, unit: { in: ["kg", "g"] }, material: { contains: "ardboard" } }, select: { id: true } });
  parkedRules = others.map((r) => r.id);
  await prisma.recyclingRule.updateMany({ where: { id: { in: parkedRules } }, data: { isActive: false } });
  const rule = await api("/admin/recycling/rules", { method: "POST", token: ADMIN, body: { material: `Cardboard ${tag()}`, unit: "kg", creditsPerUnit: 10, payoutPerUnit: 8.5 } });
  assert.equal(rule.status, 201, JSON.stringify(rule.body));
  ruleId = rule.body.data.id;
  await api("/admin/recycling/service-areas", { method: "POST", token: ADMIN, body: { name: "Noida test", centreLat: CENTRE.lat, centreLng: CENTRE.lng, radiusKm: 15 } });
  await api("/admin/recycling/slot-windows", { method: "POST", token: ADMIN, body: { label: "10:00 – 13:00", startMinute: 600, endMinute: 780, capacity: 5, weekdays: [0, 1, 2, 3, 4, 5, 6] } });
});

after(async () => {
  await prisma.pickupAssignment.deleteMany({});
  await prisma.wasteQuote.deleteMany({});
  await prisma.collectorProfile.deleteMany({});
  await prisma.recyclingRule.updateMany({ where: { id: ruleId }, data: { isActive: false, archivedAt: new Date() } });
  await prisma.recyclingRule.updateMany({ where: { id: { in: parkedRules } }, data: { isActive: true } });
  await prisma.pickupServiceArea.deleteMany({});
  await prisma.pickupSlotWindow.updateMany({ data: { isActive: false } });
  await prisma.whatsAppMessage.deleteMany({});
  await prisma.whatsAppConversation.deleteMany({});
  await prisma.whatsAppBotSetting.deleteMany({});
  stub.close();
  await stopServer();
});

beforeEach(async () => {
  sent.length = 0;
  visionPlan = [];
  visionCalls.length = 0;
  resetRateLimits();
  await api("/admin/recycling/pickup-settings", { method: "PUT", token: ADMIN, body: { autoAssign: false } });
});

// ---- helpers -------------------------------------------------------------------
const tag = () => Math.random().toString(36).slice(2, 10);
const randomPhone = () => `9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const sign = (raw) => createHmac("sha256", SECRET).update(raw).digest("hex");

function event(phone, message) {
  return {
    message: { id: `wamid.in.${tag()}`, timestamp: String(Math.floor(Date.now() / 1000)), kapso: { direction: "inbound" }, ...message },
    conversation: { id: `conv_${tag()}`, phone_number: `+${phone}`, phone_number_id: PHONE_NUMBER_ID, kapso: { contact_name: "Asha Verma" } },
    phone_number_id: PHONE_NUMBER_ID,
  };
}
const text = (phone, body) => event(phone, { type: "text", text: { body } });
const image = (phone, caption = null) => event(phone, {
  type: "image", image: { id: tag(), sha256: JPEG_SHA, mime_type: "image/jpeg", ...(caption ? { caption } : {}) },
  kapso: { direction: "inbound", has_media: true, media_url: `${stubUrl}/media/${tag()}.jpg` },
});
const tap = (phone, id, title = "tap") => event(phone, { type: "interactive", interactive: { type: "button_reply", button_reply: { id, title } } });
const pick = (phone, id, title = "slot") => event(phone, { type: "interactive", interactive: { type: "list_reply", list_reply: { id, title } } });
const location = (phone, latitude, longitude) => event(phone, { type: "location", location: { latitude, longitude } });

async function webhook(payload) {
  const raw = JSON.stringify(payload);
  const res = await fetch(`${BASE}/api/v1/webhooks/kapso/whatsapp`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Webhook-Event": "whatsapp.message.received", "X-Webhook-Signature": sign(raw), "X-Webhook-Payload-Version": "v2" }, body: raw,
  });
  assert.equal(res.status, 200, await res.text());
}

const conversationOf = (phone) => prisma.whatsAppConversation.findUnique({ where: { phoneNumberId_phone: { phoneNumberId: PHONE_NUMBER_ID, phone } } });
/** Wait until `n` outbound messages to `phone` exist and none is still sending. */
async function replies(phone, n, timeoutMs = 6000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const c = await conversationOf(phone);
    const rows = c ? await prisma.whatsAppMessage.findMany({ where: { conversationId: c.id, direction: "OUTBOUND" }, orderBy: { createdAt: "asc" } }) : [];
    if ((rows.length >= n && rows.every((r) => r.status !== "sending")) || Date.now() > until) return rows;
    await new Promise((r) => setTimeout(r, 50));
  }
}
/** Poll until fn() returns a truthy value (background work such as auto-assignment). */
async function eventually(fn, timeoutMs = 6000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > until) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
}
const lastSentTo = (phone) => [...sent].reverse().find((s) => s.to === phone);
const buttonIds = (s) => s?.body?.interactive?.action?.buttons?.map((b) => b.reply.id) ?? [];
const quoteOf = async (phone) => prisma.wasteQuote.findFirst({ where: { conversationId: (await conversationOf(phone)).id }, orderBy: { createdAt: "desc" } });

async function enable(numbers) {
  const r = await api("/admin/whatsapp/settings", { method: "PUT", token: ADMIN, body: { enabled: true, testMode: true, testNumbers: numbers } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

/** Customer gets as far as an analysed quote. */
async function quoted(phone, caption = "15 boxes 40x30x30 cm") {
  await webhook(image(phone, caption));
  await replies(phone, 1);
  await processAnalysisQueue();
  const rows = await replies(phone, 2);
  return { rows, quote: await quoteOf(phone) };
}

async function makeCollector(waPhone, overrides = {}) {
  const r = await api("/admin/recycling/collectors", {
    method: "POST", token: ADMIN,
    body: { name: "Ravi Collector", phone: waPhone.slice(-10), password: "collector-pass-1", vehicleType: "three_wheeler", capacityKg: 300, baseLat: CENTRE.lat + 0.02, baseLng: CENTRE.lng, serviceRadiusKm: 20, ...overrides },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const login = await api("/auth/login", { method: "POST", body: { identifier: waPhone.slice(-10), password: "collector-pass-1" } });
  return { collector: r.body.data, token: login.body?.data?.accessToken ?? login.body?.data?.tokens?.accessToken };
}

// ---- tests ---------------------------------------------------------------------
test("landmarks are split from a typed address", () => {
  assert.deepEqual(splitLandmark("B-12, Sector 5, Noida, near City Park"), { addressText: "B-12, Sector 5, Noida", landmark: "near City Park" });
  assert.deepEqual(splitLandmark("House 4, MG Road. Landmark: SBI ATM"), { addressText: "House 4, MG Road", landmark: "SBI ATM" });
  assert.deepEqual(splitLandmark("Flat 9, Lajpat Nagar"), { addressText: "Flat 9, Lajpat Nagar", landmark: null });
});

test("full flow: photo -> quote -> schedule -> location -> address -> slot -> collector -> completion -> approval -> payout", async () => {
  const customer = randomPhone();
  const collectorWa = randomPhone();
  await enable([customer, collectorWa]);
  await api("/admin/recycling/pickup-settings", { method: "PUT", token: ADMIN, body: { autoAssign: true, offerMinutes: 30 } });
  const { collector, token: collectorToken } = await makeCollector(collectorWa);
  await webhook(text(collectorWa, "hi")); // opens the collector's 24-hour window
  await replies(collectorWa, 1);

  // 1. Photo: acknowledged at once, analysed by the worker, quoted with buttons.
  const { rows, quote } = await quoted(customer);
  assert.match(rows[0].body, /checking your photo/i);
  assert.equal(visionCalls.length, 1);
  assert.equal(visionCalls[0], process.env.OLLAMA_VISION_MODEL || "qwen3-vl:4b-instruct");
  assert.equal(quote.status, "QUOTED");
  // 15 boxes of 40x30x30 cm: 0.726 m2 each x 0.45-0.70 kg/m2.
  assert.equal(quote.estimatedMinGrams, 4901);
  assert.equal(quote.estimatedMaxGrams, 7623);
  assert.equal(quote.payoutMinMinor, Math.floor(4901 * 850 / 1000));
  assert.equal(quote.creditsMin, 49);
  const quoteMsg = lastSentTo(customer);
  assert.equal(quoteMsg.body.interactive.type, "button");
  assert.match(quoteMsg.body.interactive.body.text, /₹8\.50 per kg/);
  assert.match(quoteMsg.body.interactive.body.text, /actual weight measured at pickup/);
  assert.deepEqual(buttonIds(quoteMsg), [`wq:schedule:${quote.id}`, `wq:more:${quote.id}`, `wq:cancel:${quote.id}`]);

  // 2. Schedule -> native location request.
  await webhook(tap(customer, `wq:schedule:${quote.id}`, "Schedule pickup"));
  await replies(customer, 3);
  assert.equal(lastSentTo(customer).body.interactive.type, "location_request_message");

  // 3. Location inside the service area -> address requested.
  await webhook(location(customer, CENTRE.lat + 0.01, CENTRE.lng + 0.01));
  await replies(customer, 4);
  assert.equal((await quoteOf(customer)).status, "AWAITING_ADDRESS");

  // 4. Address + landmark -> confirm buttons.
  await webhook(text(customer, "B-12, Sector 5, Noida, near City Park"));
  await replies(customer, 5);
  assert.deepEqual(buttonIds(lastSentTo(customer)), [`wq:addrok:${quote.id}`, `wq:addredit:${quote.id}`]);

  // 5. Confirm -> slot list.
  await webhook(tap(customer, `wq:addrok:${quote.id}`, "Confirm address"));
  await replies(customer, 6);
  const list = lastSentTo(customer).body.interactive;
  assert.equal(list.type, "list");
  const slotRowId = list.action.sections[0].rows[0].id;

  // 6. Slot -> booked; a second tap of the same row books nothing more.
  await webhook(pick(customer, slotRowId));
  await webhook(pick(customer, slotRowId));
  await replies(customer, 7);
  const booked = await quoteOf(customer);
  assert.equal(booked.status, "SCHEDULED");
  const requests = await prisma.recyclingRequest.findMany({ where: { wasteQuote: { id: booked.id } } });
  assert.equal(requests.length, 1);
  const request = requests[0];
  assert.equal(request.status, "PICKUP_SCHEDULED");
  assert.equal(request.source, "whatsapp");
  assert.equal(request.pickupLandmark, "near City Park");
  const confirmation = (await replies(customer, 7)).find((m) => /Pickup booked/.test(m.body));
  const code = /pickup code: (\d{4})/i.exec(confirmation.body)[1];
  assert.equal(await prisma.recyclingFile.count({ where: { recyclingRequestId: request.id, kind: "CUSTOMER_PHOTO" } }), 1);

  // 7. Auto-assignment offered it to the collector, who got Accept/Decline.
  // Auto-assignment runs after the booking confirmation is sent, so wait for it.
  const offer = await eventually(() => prisma.pickupAssignment.findFirst({ where: { recyclingRequestId: request.id } }));
  assert.ok(offer, "auto-assignment created an offer");
  assert.equal(offer.status, "OFFERED");
  assert.equal(offer.method, "AUTO");
  assert.equal(offer.collectorId, collector.id);
  await replies(collectorWa, 2);
  const offerMsg = lastSentTo(collectorWa);
  assert.deepEqual(buttonIds(offerMsg), [`pa:accept:${offer.id}`, `pa:decline:${offer.id}`]);
  assert.doesNotMatch(offerMsg.body.interactive.body.text, /B-12/, "no exact address before acceptance");

  // The collector app hides the customer until acceptance.
  const before = await api(`/collector/pickups/${offer.id}`, { token: collectorToken });
  assert.equal(before.status, 200, JSON.stringify(before.body));
  assert.equal(before.body.data.customer, null);

  // 8. Accept on WhatsApp -> address to collector, collector name to customer.
  await webhook(tap(collectorWa, `pa:accept:${offer.id}`, "Accept pickup"));
  const collectorRows = await replies(collectorWa, 4);
  assert.ok(collectorRows.some((m) => /B-12, Sector 5, Noida/.test(m.body) && /google\.com\/maps/.test(m.body)));
  const customerRows = await replies(customer, 8);
  assert.ok(customerRows.some((m) => /Collector: Ravi/.test(m.body)));

  // 9. Completion: wrong code refused, right code + proof -> under verification.
  const proof = { fileName: "scale.jpg", mime: "image/jpeg", dataBase64: JPEG.toString("base64") };
  const wrong = await api(`/collector/pickups/${offer.id}/complete`, { method: "POST", token: collectorToken, body: { verifiedQuantity: 5.2, pickupCode: code === "0000" ? "1111" : "0000", proofs: [proof] } });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.code, "CODE_INVALID");
  const sneaky = await api(`/collector/pickups/${offer.id}/complete`, { method: "POST", token: collectorToken, body: { verifiedQuantity: 5.2, pickupCode: code, proofs: [proof], credits: 9999 } });
  assert.equal(sneaky.status, 400, "a collector-sent credit figure is refused");
  const done = await api(`/collector/pickups/${offer.id}/complete`, { method: "POST", token: collectorToken, body: { verifiedQuantity: 5.2, pickupCode: code, proofs: [proof] } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.data.calculatedCredits, 52);
  assert.equal(done.body.data.payoutAmountMinor, 4420);
  const afterDone = await prisma.recyclingRequest.findUnique({ where: { id: request.id } });
  assert.equal(afterDone.status, "UNDER_VERIFICATION");
  assert.equal(afterDone.verifiedQuantityMilli, 5200);
  assert.equal(afterDone.estimatedMinGrams, 4901, "the estimate is kept next to the actual weight");

  // 10. Admin sees the WhatsApp details, approves, then records the payout.
  const detail = await api(`/admin/recycling/requests/${request.id}`, { token: ADMIN });
  assert.equal(detail.body.data.whatsapp.quoteNumber, booked.quoteNumber);
  assert.equal(detail.body.data.whatsapp.analysis.material, "cardboard");
  assert.equal(detail.body.data.whatsapp.activeAssignment.status, "COMPLETED");
  assert.ok(detail.body.data.files.some((f) => f.kind === "COLLECTION_PROOF"));
  const approved = await api(`/admin/recycling/requests/${request.id}/approve`, { method: "POST", token: ADMIN, body: { expectedCredits: 52 } });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.data.payout.status, "DUE");
  assert.equal(approved.body.data.payout.amount, 44.2);
  const paid = await api(`/admin/recycling/requests/${request.id}/payout-paid`, { method: "POST", token: ADMIN, body: { reference: "UPI 4242" } });
  assert.equal(paid.body.data.payout.status, "PAID");
  const ledger = await prisma.ecoCreditTransaction.findFirst({ where: { source: "RecyclingRequest", referenceId: request.id } });
  assert.equal(ledger.amount, 52);
});

test("a photo that is not waste paper is declined politely and nothing is quoted", async () => {
  const phone = randomPhone();
  await enable([phone]);
  visionPlan = [NOT_WASTE];
  const { rows, quote } = await quoted(phone, null);
  assert.equal(quote.status, "REJECTED");
  assert.match(rows[1].body, /cannot quote/);
  assert.equal(quote.payoutMinMinor, null);
});

test("too little evidence asks for numbers; the typed answer produces the quote", async () => {
  const phone = randomPhone();
  await enable([phone]);
  visionPlan = [{ ...CARDBOARD, confidence: "low", pile_size: "unclear", item_count_min: 0, item_count_max: 0 }];
  const { quote } = await quoted(phone, null);
  assert.equal(quote.status, "NEEDS_INFO");
  assert.match(lastSentTo(phone).body.interactive.body.text, /How many boxes/);
  await webhook(text(phone, "around 20 kg"));
  await replies(phone, 3);
  await processAnalysisQueue();
  await replies(phone, 4);
  const after = await quoteOf(phone);
  assert.equal(after.status, "QUOTED");
  assert.equal(after.estimatedMinGrams, 15_000);
  assert.equal(visionCalls.length, 1, "the photo is not analysed twice");
});

test("conversation isolation: a button for another customer's quote does nothing to it", async () => {
  const alice = randomPhone();
  const mallory = randomPhone();
  await enable([alice, mallory]);
  const { quote } = await quoted(alice);
  await webhook(tap(mallory, `wq:cancel:${quote.id}`, "Cancel request"));
  await replies(mallory, 1);
  assert.equal((await prisma.wasteQuote.findUnique({ where: { id: quote.id } })).status, "QUOTED");
});

test("a location outside every service area is not booked", async () => {
  const phone = randomPhone();
  await enable([phone]);
  const { quote } = await quoted(phone);
  await webhook(tap(phone, `wq:schedule:${quote.id}`));
  await replies(phone, 3);
  await webhook(location(phone, 19.076, 72.8777)); // Mumbai
  await replies(phone, 4);
  assert.equal((await quoteOf(phone)).status, "NOT_SERVICEABLE");
  assert.match(lastSentTo(phone).body.text.body, /do not offer pickups/);
});

test("cancel closes the quote; a non-test number gets no waste replies", async () => {
  const phone = randomPhone();
  await enable([phone]);
  const { quote } = await quoted(phone);
  await webhook(tap(phone, `wq:cancel:${quote.id}`));
  await replies(phone, 3);
  assert.equal((await quoteOf(phone)).status, "CANCELLED");

  const stranger = randomPhone();
  await webhook(image(stranger));
  await new Promise((r) => setTimeout(r, 400));
  const c = await conversationOf(stranger);
  assert.equal(await prisma.wasteQuote.count({ where: { conversationId: c.id } }), 0);
});

test("admin: eligibility explains exclusions; a collector cannot open another collector's pickup", async () => {
  const customer = randomPhone();
  const farWa = randomPhone();
  const otherWa = randomPhone();
  await enable([customer]);
  const { collector: far, token: farToken } = await makeCollector(farWa, { baseLat: 19.076, baseLng: 72.8777, serviceRadiusKm: 10 });
  const { token: otherToken } = await makeCollector(otherWa);
  const { quote } = await quoted(customer);
  await webhook(tap(customer, `wq:schedule:${quote.id}`));
  await replies(customer, 3);
  await webhook(location(customer, CENTRE.lat, CENTRE.lng));
  await replies(customer, 4);
  await webhook(text(customer, "Shop 3, Sector 18 market, Noida"));
  await replies(customer, 5);
  await webhook(tap(customer, `wq:addrok:${quote.id}`));
  await replies(customer, 6);
  await webhook(pick(customer, lastSentTo(customer).body.interactive.action.sections[0].rows[0].id));
  await replies(customer, 7);
  const request = await prisma.recyclingRequest.findFirst({ where: { wasteQuote: { id: quote.id } } });
  assert.ok(request, `no request; quote is ${(await quoteOf(customer)).status}; replies: ${(await replies(customer, 7)).map((m) => m.body.slice(0, 60)).join(' | ')}; slotOptions ids: ${JSON.stringify((await quoteOf(customer)).slotOptions?.map((o) => o.id))}`);

  const list = await api(`/admin/recycling/requests/${request.id}/collectors`, { token: ADMIN });
  const farRow = list.body.data.collectors.find((c) => c.id === far.id);
  assert.equal(farRow.eligible, false);
  assert.match(farRow.reason, /outside 10 km/);

  const assigned = await api(`/admin/recycling/requests/${request.id}/assign`, { method: "POST", token: ADMIN, body: { collectorId: far.id } });
  assert.equal(assigned.status, 200, "an admin may override with the reason recorded");
  assert.match(assigned.body.data.assignment.note, /Assigned despite/);
  const peek = await api(`/collector/pickups/${assigned.body.data.assignment.id}`, { token: otherToken });
  assert.equal(peek.status, 404);
  const buyerTry = await api(`/collector/pickups`, { token: ADMIN });
  assert.equal(buyerTry.status, 403, "the collector API is for collectors only");

  // The admin detail carries the combined AI observations the panel renders.
  const detail = await api(`/admin/recycling/requests/${request.id}`, { token: ADMIN });
  assert.equal(detail.body.data.whatsapp.analysis.material, "cardboard");
  assert.equal(detail.body.data.payout.status, "NOT_APPLICABLE", "nothing is due before weighing and approval");

  // Rejecting the request closes the offer: a late accept is refused and no address is released.
  const rejected = await api(`/admin/recycling/requests/${request.id}/reject`, { method: "POST", token: ADMIN, body: { reason: "Customer withdrew" } });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  const offerRow = await prisma.pickupAssignment.findUnique({ where: { id: assigned.body.data.assignment.id } });
  assert.equal(offerRow.status, "CANCELLED");
  const lateAccept = await api(`/collector/pickups/${offerRow.id}/accept`, { method: "POST", token: farToken });
  assert.ok(lateAccept.status >= 400, "a closed offer cannot be accepted");
  assert.ok(!sent.some((s) => s.to === farWa && /Shop 3/.test(JSON.stringify(s.body))), "the address never went to the collector");
});

test("an unknown estimate status filter is a 400, not a 500", async () => {
  const bad = await api("/admin/recycling/quotes?status=bogus", { token: ADMIN });
  assert.equal(bad.status, 400);
});
