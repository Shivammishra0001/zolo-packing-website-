// Z4 by Zolo — Startup Hand: applications, Helping Hand resource requests, ownership,
// state machine, files, partner and sponsor enquiries.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer, stopServer, api, apiRaw, adminToken, registerBuyer } from "./helpers.mjs";
import { prisma } from "../src/lib/prisma.mjs";

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
let ADMIN;
const created = { applications: [], enquiries: [] };

before(async () => { await startServer(); ADMIN = await adminToken(); });
after(async () => {
  if (created.applications.length) await prisma.entrepreneurApplication.deleteMany({ where: { id: { in: created.applications } } });
  if (created.enquiries.length) await prisma.partnerEnquiry.deleteMany({ where: { id: { in: created.enquiries } } });
  await stopServer();
});

const validBody = (over = {}) => ({
  fullName: "Asha Devi", mobile: "+91 98765 43210", email: "", cityOrVillage: "Sanganer", state: "Rajasthan", pincode: "302029",
  preferredLanguage: "hi", journey: "IDEA", businessName: "", productCategory: "handmade",
  description: "Hand-painted terracotta diyas and planters, made at home.", supportNeeded: ["branding", "packaging", "starter_kit"],
  challenge: "identity", budgetRange: "under_10k", resourceNeeds: [], resourceDetails: "", consent: true, ...over,
});

async function submit(buyer, over) {
  const res = await api("/startup-hand/applications", { method: "POST", token: buyer.token, body: validBody(over) });
  if (res.status === 201) created.applications.push(res.body.data.id);
  return res;
}

test("programme vocabulary is public and matches the schema enums", async () => {
  const res = await api("/startup-hand/program");
  assert.equal(res.status, 200);
  const d = res.body.data;
  assert.deepEqual(d.journeys.map((j) => j.key), ["IDEA", "BUSINESS", "SUPPORT"]);
  assert.deepEqual(d.supportOptions.slice(0, 4).map((s) => s.key), ["branding", "packaging", "promotion", "export"], "the four Z4 services lead");
  assert.ok(!JSON.stringify(d).includes("waste_to_wealth"), "recycling lives on Eco Rewards, not here");
  assert.deepEqual(d.resourceNeeds.map((r) => r.key), ["machinery", "equipment", "raw_materials", "packaging", "branding", "training", "product_development"]);
  assert.ok(d.journeys.every((j) => j.hi && !/चाहती/.test(j.hi)), "Hindi journey labels are gender-neutral");
  assert.ok(d.partnerTypes.some((p) => p.key === "INDIVIDUAL_SPONSOR") && d.partnerTypes.some((p) => p.key === "DESIGNER"));
  assert.equal(d.statusFlow[0], "SUBMITTED");
});

test("applications require a session; identity is never taken from the body", async () => {
  const anon = await api("/startup-hand/applications", { method: "POST", body: validBody() });
  assert.equal(anon.status, 401);
  const buyer = await registerBuyer();
  const res = await submit(buyer, { userId: "someone-else" });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const row = await prisma.entrepreneurApplication.findUnique({ where: { id: res.body.data.id } });
  assert.equal(row.userId, buyer.userId);
});

test("a valid application gets a Z4 number, SUBMITTED status, history, a normalised mobile and no sensitive fields", async () => {
  const buyer = await registerBuyer();
  const res = await submit(buyer);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const a = res.body.data;
  assert.match(a.applicationNumber, /^Z4-\d{4}-\d{6}$/);
  assert.equal(a.status, "SUBMITTED");
  assert.equal(a.mobile, "9876543210");
  assert.equal(a.email, null);
  assert.equal(a.interestedInStarterKit, true, "starter_kit in supportNeeded implies interest");
  assert.equal(a.hasExistingBusiness, false, "derived from the journey, not the body");
  assert.equal(a.cityOrVillage, "Sanganer");
  assert.equal(a.challenge, "identity");
  assert.equal(a.budgetRange, "under_10k");
  assert.deepEqual(a.resourceNeeds, []);
  assert.equal(a.resourceDetails, null);
  assert.equal(a.history.length, 1);
  assert.equal(a.history[0].toStatus, "SUBMITTED");
  assert.equal(a.canWithdraw, true);
  assert.ok(!("aadhaar" in a) && !("pan" in a) && !JSON.stringify(a).includes("storageKey"));
  // audit + admin notification
  const audit = await prisma.auditLog.findFirst({ where: { entityType: "EntrepreneurApplication", entityId: a.id, eventType: "startup_hand.application.submitted" } });
  assert.ok(audit);
  const notif = await prisma.notification.findFirst({ where: { entityType: "EntrepreneurApplication", entityId: a.id, type: "startup_hand.application.new" } });
  assert.ok(notif, "admins are notified");
});

test("validation: bad mobile, pincode, consent, services, journey, category, challenge, budget, resource", async () => {
  const buyer = await registerBuyer();
  for (const [over, path] of [
    [{ mobile: "12345" }, "mobile"],
    [{ mobile: "9876543210", pincode: "0123" }, "pincode"],
    [{ consent: false }, "consent"],
    [{ supportNeeded: [] }, "supportNeeded"],
    [{ journey: "SOMETHING" }, "journey"],
    [{ journey: "WASTE_TO_WEALTH" }, "journey"],
    [{ cityOrVillage: "" }, "cityOrVillage"],
    [{ description: "hi" }, "description"],
    [{ productCategory: "waste_to_wealth" }, "productCategory"],
    [{ challenge: "nothing" }, "challenge"],
    [{ budgetRange: "1000000" }, "budgetRange"],
    [{ resourceNeeds: ["cash"] }, "resourceNeeds"],
  ]) {
    const res = await submit(buyer, over);
    assert.equal(res.status, 400, `${path}: ${JSON.stringify(res.body)}`);
    assert.ok(res.body.issues.some((i) => i.path === path || i.path.startsWith(`${path}.`)), `${path} should be the reported field: ${JSON.stringify(res.body.issues)}`);
  }
});

test("one open application per participant (409), a foreign id is 404, withdraw closes it", async () => {
  const a = await registerBuyer();
  const b = await registerBuyer();
  const first = await submit(a);
  assert.equal(first.status, 201);
  const second = await submit(a, { journey: "BUSINESS" });
  assert.equal(second.status, 409);
  assert.equal(second.body.code, "HAS_OPEN_APPLICATION");

  const foreign = await api(`/startup-hand/applications/${first.body.data.id}`, { token: b.token });
  assert.equal(foreign.status, 404);
  const foreignWithdraw = await api(`/startup-hand/applications/${first.body.data.id}/withdraw`, { method: "POST", token: b.token });
  assert.equal(foreignWithdraw.status, 404);

  const mine = await api("/startup-hand/applications", { token: a.token });
  assert.equal(mine.body.data.applications.length, 1);

  const withdrawn = await api(`/startup-hand/applications/${first.body.data.id}/withdraw`, { method: "POST", token: a.token });
  assert.equal(withdrawn.status, 200);
  assert.equal(withdrawn.body.data.status, "WITHDRAWN");
  assert.equal(withdrawn.body.data.canWithdraw, false);
  const again = await api(`/startup-hand/applications/${first.body.data.id}/withdraw`, { method: "POST", token: a.token });
  assert.equal(again.status, 409);
  // After withdrawing, a new application is allowed.
  const third = await submit(a, { journey: "BUSINESS", hasExistingBusiness: false, businessName: "Asha Crafts" });
  assert.equal(third.status, 201);
  assert.equal(third.body.data.hasExistingBusiness, true, "BUSINESS journey means an existing business, whatever the body says");
});

test("product photos: owner-only upload, magic-byte check, private stream, 404 for strangers", async () => {
  const a = await registerBuyer();
  const b = await registerBuyer();
  const app = (await submit(a)).body.data;
  const bad = await api(`/startup-hand/applications/${app.id}/files`, { method: "POST", token: a.token, body: { fileName: "x.png", mime: "image/png", dataBase64: Buffer.from("not a png").toString("base64") } });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, "BAD_CONTENT");
  const up = await api(`/startup-hand/applications/${app.id}/files`, { method: "POST", token: a.token, body: { fileName: "diya.png", mime: "image/png", dataBase64: PNG_B64 } });
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const stranger = await api(`/startup-hand/applications/${app.id}/files`, { method: "POST", token: b.token, body: { fileName: "diya.png", mime: "image/png", dataBase64: PNG_B64 } });
  assert.equal(stranger.status, 404);
  const own = await apiRaw(`/startup-hand/applications/${app.id}/files/${up.body.data.id}/download`, { token: a.token });
  assert.equal(own.status, 200);
  assert.equal(own.contentType, "image/png");
  const theirs = await apiRaw(`/startup-hand/applications/${app.id}/files/${up.body.data.id}/download`, { token: b.token });
  assert.equal(theirs.status, 404);
  const asAdmin = await apiRaw(`/admin/startup-hand/applications/${app.id}/files/${up.body.data.id}/download`, { token: ADMIN });
  assert.equal(asAdmin.status, 200);
});

test("Helping Hand resource request: stored with details, flagged to admins", async () => {
  const a = await registerBuyer();
  const res = await submit(a, {
    journey: "SUPPORT", supportNeeded: ["resources", "funding", "mentorship"],
    resourceNeeds: ["machinery", "raw_materials", "machinery"], resourceDetails: "A second-hand pottery wheel and 50 kg of clay a month.",
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const a1 = res.body.data;
  assert.equal(a1.journey, "SUPPORT");
  assert.deepEqual(a1.resourceNeeds, ["machinery", "raw_materials"], "deduplicated");
  assert.match(a1.resourceDetails, /pottery wheel/);
  const notif = await prisma.notification.findFirst({ where: { entityId: a1.id, type: "startup_hand.application.new" } });
  assert.match(notif.body, /resource request/);

  // Details without any resource need are dropped rather than stored orphaned.
  const b = await registerBuyer();
  const bare = (await submit(b, { resourceNeeds: [], resourceDetails: "ignored" })).body.data;
  assert.equal(bare.resourceDetails, null);
});

test("admin queue + state machine: forward steps only, rejection needs a reason, applicant is notified", async () => {
  const a = await registerBuyer();
  const app = (await submit(a, { journey: "SUPPORT", productCategory: "sustainable" })).body.data;

  const asBuyer = await api("/admin/startup-hand/applications", { token: a.token });
  assert.equal(asBuyer.status, 403);

  const queue = await api(`/admin/startup-hand/applications?q=${app.applicationNumber}`, { token: ADMIN });
  assert.equal(queue.status, 200);
  assert.equal(queue.body.data.applications.length, 1);
  assert.equal(queue.body.data.applications[0].userId, a.userId);

  const skip = await api(`/admin/startup-hand/applications/${app.id}/status`, { method: "POST", token: ADMIN, body: { status: "ACTIVE_PARTICIPANT" } });
  assert.equal(skip.status, 409);
  const noReason = await api(`/admin/startup-hand/applications/${app.id}/status`, { method: "POST", token: ADMIN, body: { status: "REJECTED" } });
  assert.equal(noReason.status, 400);

  const path = ["UNDER_REVIEW", "GUIDANCE_SCHEDULED", "SUPPORT_PLAN_CREATED", "ACTIVE_PARTICIPANT"];
  for (const status of path) {
    const r = await api(`/admin/startup-hand/applications/${app.id}/status`, { method: "POST", token: ADMIN, body: { status, note: `→ ${status}` } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.status, status);
  }
  const mine = await api(`/startup-hand/applications/${app.id}`, { token: a.token });
  assert.equal(mine.body.data.status, "ACTIVE_PARTICIPANT");
  assert.equal(mine.body.data.history.length, 1 + path.length);
  assert.equal(mine.body.data.canWithdraw, false);
  assert.equal(mine.body.data.canAttachFiles, false);
  const notes = await prisma.notification.count({ where: { userId: a.userId, type: "startup_hand_update" } });
  assert.ok(notes >= path.length, `applicant received in-app updates (${notes})`);

  const done = await api(`/admin/startup-hand/applications/${app.id}/status`, { method: "POST", token: ADMIN, body: { status: "COMPLETED" } });
  assert.equal(done.status, 200);
  const after = await api(`/admin/startup-hand/applications/${app.id}/status`, { method: "POST", token: ADMIN, body: { status: "UNDER_REVIEW" } });
  assert.equal(after.status, 409, "terminal states are final");
});

test("partner and sponsor enquiries: public, honeypot, validated chips, never readable without admin", async () => {
  const body = { partnerType: "MENTOR", contactName: "Meera Nair", email: "Meera@Example.com", phone: "09123456789", message: "I have run a home bakery for twelve years and can mentor on pricing.", contributions: ["mentoring", "training"], consent: true, website: "" };
  const res = await api("/startup-hand/partner-enquiries", { method: "POST", body });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.match(res.body.data.enquiryNumber, /^Z4P-\d{4}-\d{6}$/);
  created.enquiries.push(res.body.data.id);
  const row = await prisma.partnerEnquiry.findUnique({ where: { id: res.body.data.id } });
  assert.equal(row.email, "meera@example.com");
  assert.equal(row.phone, "9123456789");
  assert.equal(row.userId, null);

  const bot = await api("/startup-hand/partner-enquiries", { method: "POST", body: { ...body, website: "http://spam" } });
  assert.equal(bot.status, 201, "a bot sees success");
  assert.equal(bot.body.data.enquiryNumber, undefined, "…but nothing is stored");

  const invalid = await api("/startup-hand/partner-enquiries", { method: "POST", body: { ...body, email: "nope" } });
  assert.equal(invalid.status, 400);
  const badChip = await api("/startup-hand/partner-enquiries", { method: "POST", body: { ...body, contributions: ["<script>"] } });
  assert.equal(badChip.status, 400, "contributions are a fixed vocabulary");
  const retired = await api("/startup-hand/partner-enquiries", { method: "POST", body: { ...body, partnerType: "RECYCLING_PARTNER" } });
  assert.equal(retired.status, 400, "recycling partners belong to Eco Rewards");

  // Sponsor interest is an enquiry like any other: recorded, no money involved.
  const sponsor = await api("/startup-hand/partner-enquiries", { method: "POST", body: { ...body, partnerType: "INDIVIDUAL_SPONSOR", contributions: ["sponsorship"], message: "I would like to sponsor equipment for an approved requirement." } });
  assert.equal(sponsor.status, 201, JSON.stringify(sponsor.body));
  created.enquiries.push(sponsor.body.data.id);
  assert.equal(sponsor.body.data.partnerType, "INDIVIDUAL_SPONSOR");

  const list = await api("/startup-hand/partner-enquiries");
  assert.ok([401, 404].includes(list.status), `no public GET (${list.status})`);
  const adminList = await api("/admin/startup-hand/partner-enquiries?partnerType=MENTOR", { token: ADMIN });
  assert.equal(adminList.status, 200);
  assert.ok(adminList.body.data.enquiries.some((e) => e.id === res.body.data.id));
  const move = await api(`/admin/startup-hand/partner-enquiries/${res.body.data.id}/status`, { method: "POST", token: ADMIN, body: { status: "IN_CONVERSATION", note: "Called" } });
  assert.equal(move.status, 200);
  assert.equal(move.body.data.status, "IN_CONVERSATION");
});
