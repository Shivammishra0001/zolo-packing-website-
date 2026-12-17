// Zolo Marketplace listings: consent gate, publish rules, public privacy,
// filters, live stats and owner consent withdrawal.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer, stopServer, api, adminToken, registerBuyer } from "./helpers.mjs";
import { prisma } from "../src/lib/prisma.mjs";

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
let ADMIN;
const made = { applications: [] };

before(async () => { await startServer(); ADMIN = await adminToken(); });
after(async () => {
  // Listings and products cascade from the application.
  if (made.applications.length) await prisma.entrepreneurApplication.deleteMany({ where: { id: { in: made.applications } } });
  await stopServer();
});

const tag = () => Math.random().toString(36).slice(2, 8);

async function apply(over = {}) {
  const buyer = await registerBuyer();
  const res = await api("/startup-hand/applications", {
    method: "POST", token: buyer.token,
    body: {
      fullName: "Meena Kumari", mobile: "9812345678", email: "meena@example.com", cityOrVillage: "Bhilwara", state: "Rajasthan", pincode: "311001",
      preferredLanguage: "en", journey: "BUSINESS", businessName: `Meena Pickles ${tag()}`, productCategory: "homemade_food",
      description: "Mango and lemon pickles made at home in small batches.", supportNeeded: ["packaging", "marketplace"],
      challenge: "customers", resourceNeeds: [], consent: true, ...over,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  made.applications.push(res.body.data.id);
  return { buyer, application: res.body.data };
}

const admin = (path, opts = {}) => api(`/admin/marketplace${path}`, { token: ADMIN, ...opts });

test("listing consent and women-led are optional, self-declared and returned to the owner", async () => {
  const { application } = await apply({ womenLed: true, listingConsent: true });
  assert.equal(application.womenLed, true);
  assert.equal(application.listingConsent, true);
  assert.equal(application.listing, null);
  const { application: plain } = await apply();
  assert.equal(plain.womenLed, false);
  assert.equal(plain.listingConsent, false);
});

test("staff cannot create a listing without the applicant's consent", async () => {
  const { application } = await apply();
  const res = await admin("/businesses", { method: "POST", body: { applicationId: application.id } });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, "CONSENT_REQUIRED");
  const anon = await api("/admin/marketplace/businesses");
  assert.equal(anon.status, 401);
});

test("publishing needs a product photo; public reads expose no personal contact details", async () => {
  const { application } = await apply({ womenLed: true, listingConsent: true });
  const created = await admin("/businesses", { method: "POST", body: { applicationId: application.id } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const biz = created.body.data;
  assert.equal(biz.status, "DRAFT");
  assert.equal(biz.womenLed, true, "copied from the applicant's declaration");
  assert.equal(biz.category, "homemade_food");
  assert.match(biz.slug, /^meena-pickles-[a-z0-9]+-bhilwara/);

  const dup = await admin("/businesses", { method: "POST", body: { applicationId: application.id } });
  assert.equal(dup.status, 409);

  // Draft is invisible to the public.
  assert.equal((await api(`/marketplace/businesses/${biz.slug}`)).status, 404);

  const early = await admin(`/businesses/${biz.id}/status`, { method: "POST", body: { status: "PUBLISHED" } });
  assert.equal(early.status, 409);
  assert.equal(early.body.code, "NO_PRODUCTS");

  const bad = await admin(`/businesses/${biz.id}/products`, { method: "POST", body: { name: "Mango pickle", mime: "image/png", fileName: "x.png", dataBase64: Buffer.from("not a png").toString("base64") } });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, "BAD_CONTENT");

  const prod = await admin(`/businesses/${biz.id}/products`, { method: "POST", body: { name: "Mango pickle 250 g", priceMinor: 18000, mime: "image/png", fileName: "pickle.png", dataBase64: PNG_B64 } });
  assert.equal(prod.status, 201, JSON.stringify(prod.body));
  const pub = await admin(`/businesses/${biz.id}/status`, { method: "POST", body: { status: "PUBLISHED" } });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));

  const pubRes = await api(`/marketplace/businesses/${biz.slug}`);
  assert.equal(pubRes.status, 200);
  const page = pubRes.body.data;
  assert.equal(page.products.length, 1);
  assert.equal(page.products[0].priceMinor, 18000);
  assert.ok(page.coverImageUrl, "a published card always has an image");
  assert.equal(page.verified, false);
  const raw = JSON.stringify(page);
  for (const secret of ["9812345678", "meena@example.com", "Meena Kumari", "311001", "imageKey", application.id]) {
    assert.ok(!raw.includes(secret), `public listing leaks ${secret}`);
  }
});

test("filters, search and live stats only count published listings", async () => {
  const before = (await api("/marketplace/stats")).body.data;
  const { application } = await apply({ listingConsent: true, productCategory: "arts_crafts", businessName: `Rang Kala ${tag()}`, state: "Gujarat", cityOrVillage: "Kutch" });
  const biz = (await admin("/businesses", { method: "POST", body: { applicationId: application.id } })).body.data;
  await admin(`/businesses/${biz.id}/products`, { method: "POST", body: { name: "Rogan painted cloth", mime: "image/png", fileName: "a.png", dataBase64: PNG_B64 } });
  const mid = (await api("/marketplace/stats")).body.data;
  assert.equal(mid.registeredBusinesses, before.registeredBusinesses, "a draft is not counted");

  await admin(`/businesses/${biz.id}/status`, { method: "POST", body: { status: "PUBLISHED" } });
  await admin(`/businesses/${biz.id}/verify`, { method: "POST", body: { verified: true } });
  const after = (await api("/marketplace/stats")).body.data;
  assert.equal(after.registeredBusinesses, before.registeredBusinesses + 1);
  assert.equal(after.productsListed, before.productsListed + 1);
  assert.equal(after.womenLed, before.womenLed, "not declared women-led");

  const byCat = (await api("/marketplace/businesses?category=arts_crafts&state=Gujarat&verified=1")).body.data;
  assert.ok(byCat.businesses.some((b) => b.slug === biz.slug));
  assert.ok(byCat.facets.categories.some((c) => c.key === "arts_crafts"));
  const byProduct = (await api(`/marketplace/businesses?q=${encodeURIComponent("Rogan")}`)).body.data;
  assert.ok(byProduct.businesses.some((b) => b.slug === biz.slug), "search matches product names");
  const womenOnly = (await api("/marketplace/businesses?womenLed=1")).body.data;
  assert.ok(!womenOnly.businesses.some((b) => b.slug === biz.slug));
  const badCat = await api("/marketplace/businesses?category=waste");
  assert.equal(badCat.status, 400);
});

test("the owner can withdraw consent, which hides the listing and blocks re-publishing", async () => {
  const { buyer, application } = await apply({ listingConsent: true });
  const biz = (await admin("/businesses", { method: "POST", body: { applicationId: application.id } })).body.data;
  await admin(`/businesses/${biz.id}/products`, { method: "POST", body: { name: "Lemon pickle", mime: "image/png", fileName: "l.png", dataBase64: PNG_B64 } });
  await admin(`/businesses/${biz.id}/status`, { method: "POST", body: { status: "PUBLISHED" } });
  assert.equal((await api(`/marketplace/businesses/${biz.slug}`)).status, 200);

  const other = await registerBuyer();
  const foreign = await api(`/startup-hand/applications/${application.id}/listing-consent`, { method: "POST", token: other.token, body: { consent: false } });
  assert.equal(foreign.status, 404, "never another owner's application");

  const off = await api(`/startup-hand/applications/${application.id}/listing-consent`, { method: "POST", token: buyer.token, body: { consent: false } });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  assert.equal(off.body.data.listingConsent, false);
  assert.equal(off.body.data.listing.status, "HIDDEN");
  assert.equal((await api(`/marketplace/businesses/${biz.slug}`)).status, 404);

  const again = await admin(`/businesses/${biz.id}/status`, { method: "POST", body: { status: "PUBLISHED" } });
  assert.equal(again.status, 409);
  assert.equal(again.body.code, "CONSENT_REQUIRED");
});
