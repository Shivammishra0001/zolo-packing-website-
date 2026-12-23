// Template registry, validation, payload building and sync planning.
// Pure — no network, no database writes.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createPayload, renderPreview, sendPayload } from "../src/services/whatsapp-templates/payload.mjs";
import { DRAFT, READY, TEMPLATES, templateByName } from "../src/services/whatsapp-templates/registry/index.mjs";
import { renderReport } from "../src/services/whatsapp-templates/report.mjs";
import { ACTIONS, planSync } from "../src/services/whatsapp-templates/sync.mjs";
import { SITE_ORIGIN, validateRegistry, validateTemplate, variablesIn } from "../src/services/whatsapp-templates/validate.mjs";

const base = () => ({
  key: "sample",
  module: "ecommerce",
  name: "zolo_sample",
  category: "UTILITY",
  status: READY,
  event: { key: "ORDER_CREATED", where: "test" },
  params: { customer_name: { example: "Rahul", source: "User.firstName" }, order_number: { example: "ORD-1", source: "Order.orderNumber" } },
  languages: { en: { header: "Order received", body: "Hi {{customer_name}}, order {{order_number}} is with us. Thank you.", footer: "Zolo" } },
});
const withEn = (patch) => {
  const t = base();
  return { ...t, languages: { en: { ...t.languages.en, ...patch } } };
};
const errorsOf = (t) => validateTemplate(t).errors.join(" | ");

// --- Registry ------------------------------------------------------------------

test("every registry template passes validation", () => {
  const results = validateRegistry(TEMPLATES);
  for (const t of TEMPLATES) assert.deepEqual(results.get(t.key).errors, [], `${t.name}: ${results.get(t.key).errors.join("; ")}`);
});

test("ready templates have a real event and both English and Hindi with the same variables", () => {
  for (const t of TEMPLATES.filter((x) => x.status === READY)) {
    assert.ok(t.event.key, `${t.name} needs a trigger event`);
    assert.deepEqual(Object.keys(t.languages).sort(), ["en", "hi"], t.name);
    const vars = (l) => [...variablesIn(t.languages[l].header), ...variablesIn(t.languages[l].body)].sort();
    assert.deepEqual(vars("hi"), vars("en"), `${t.name}: Hindi must use the same variables`);
    const urlParams = (l) => (t.languages[l].buttons || []).map((b) => b.urlParam ?? null);
    assert.deepEqual(urlParams("hi"), urlParams("en"), `${t.name}: Hindi buttons must map the same params`);
  }
});

test("drafts have no trigger, and every requested module is covered", () => {
  for (const t of TEMPLATES.filter((x) => x.status === DRAFT)) assert.equal(t.event.key, null, t.name);
  const modules = new Set(TEMPLATES.map((t) => t.module));
  for (const m of ["ecommerce", "branding", "custom_packaging", "digital_marketing", "export", "zolo_rewards", "marketplace", "design_3d", "support", "marketing"]) {
    assert.ok(modules.has(m), `missing module ${m}`);
  }
});

test("marketing content is separate: only the offer is MARKETING, and it needs opt-in", () => {
  const marketing = TEMPLATES.filter((t) => t.category === "MARKETING");
  assert.deepEqual(marketing.map((t) => t.name), ["zolo_packaging_offer"]);
  assert.equal(marketing[0].requiresMarketingConsent, true);
});

test("every template link points at a route that exists in the frontend", () => {
  const buyer = readFileSync(new URL("../../src/buyer/BuyerRoutes.tsx", import.meta.url), "utf8");
  const seller = readFileSync(new URL("../../src/seller/SellerRoutes.tsx", import.meta.url), "utf8");
  const known = new Set(["/"]);
  for (const [, p] of buyer.matchAll(/path="([^"*]+)"/g)) known.add(`/account/${p}`);
  for (const [, p] of seller.matchAll(/path="(\/seller\/[^"*]+)"/g)) known.add(p);
  for (const t of TEMPLATES) {
    for (const v of Object.values(t.languages)) {
      for (const b of (v.buttons || []).filter((x) => x.type === "URL")) {
        const path = b.url.slice(SITE_ORIGIN.length).replace("{{1}}", ":id");
        assert.ok(known.has(path), `${t.name}: ${path} is not a real route`);
      }
    }
  }
});

// --- Validator -------------------------------------------------------------------

test("validator rejects dangling and adjacent variables", () => {
  assert.match(errorsOf(withEn({ body: "{{customer_name}}, your order {{order_number}} is ready now." })), /must not start with a variable/);
  assert.match(errorsOf(withEn({ body: "Hi {{customer_name}}, your order is {{order_number}}." })), /must not end with a variable/);
  assert.match(errorsOf(withEn({ body: "Hi {{customer_name}} {{order_number}} is ready for you today." })), /side by side/);
});

test("validator enforces header, footer and length limits", () => {
  assert.match(errorsOf(withEn({ header: "x".repeat(61) })), /header: 61 characters/);
  assert.match(errorsOf(withEn({ header: "Order {{order_number}} for {{customer_name}} now" })), /at most one variable/);
  assert.match(errorsOf(withEn({ header: "Order shipped 🚚" })), /emoji/);
  assert.match(errorsOf(withEn({ header: "Line one\nline two" })), /single line/);
  assert.match(errorsOf(withEn({ footer: "Thanks {{customer_name}} ok" })), /footer: variables are not allowed/);
  assert.match(errorsOf(withEn({ body: `Hi {{customer_name}}, ${"a".repeat(1100)} done.` })), /limit 1024/);
});

test("validator enforces button rules", () => {
  const qr = { type: "QUICK_REPLY", text: "Help" };
  const url = { type: "URL", text: "Open", url: `${SITE_ORIGIN}/account/orders` };
  assert.match(errorsOf(withEn({ buttons: [{ ...qr, text: "x".repeat(21) }] })), /text must be 1-20/);
  assert.match(errorsOf(withEn({ buttons: [qr, url, qr] })), /interleaved/);
  assert.match(errorsOf(withEn({ buttons: [url, url, url] })), /at most 2 URL/);
  assert.match(errorsOf(withEn({ buttons: [{ ...url, url: "https://example.com/x" }] })), /must be on https:\/\/zolopacking.com/);
  assert.match(errorsOf(withEn({ buttons: [{ ...url, url: `${SITE_ORIGIN}/{{1}}/orders`, urlParam: "order_number", example: "x" }] })), /at the very end/);
  assert.match(errorsOf(withEn({ buttons: [{ ...url, url: `${SITE_ORIGIN}/account/orders/{{1}}` }] })), /urlParam/);
  assert.equal(errorsOf(withEn({ buttons: [qr, url] })), "", "quick replies before URL buttons are allowed");
});

test("validator requires declared params, sources and consent for marketing", () => {
  assert.match(errorsOf(withEn({ body: "Hi {{customer_name}}, code {{coupon}} works today." })), /\{\{coupon\}\} has no declared param/);
  const t = base();
  assert.match(errorsOf({ ...t, params: { ...t.params, order_number: { example: "ORD-1" } } }), /needs a source/);
  assert.match(errorsOf({ ...t, category: "MARKETING" }), /require marketing consent/);
  assert.match(errorsOf({ ...t, name: "Order_Update" }), /zolo_-prefixed/);
});

test("registry validation rejects duplicate names and duplicate body+footer", () => {
  const a = base();
  const results = validateRegistry([a, { ...base(), key: "other" }]);
  assert.match(results.get("other").errors.join(" "), /duplicate template name/);
  assert.match(results.get("other").errors.join(" "), /duplicates zolo_sample/);
});

// --- Payloads ----------------------------------------------------------------------

test("createPayload builds a NAMED Meta payload with examples", () => {
  const t = templateByName("zolo_order_received");
  const p = createPayload(t, "en");
  assert.equal(p.parameter_format, "NAMED");
  assert.equal(p.category, "UTILITY");
  assert.equal(p.language, "en");
  const body = p.components.find((c) => c.type === "BODY");
  assert.deepEqual(body.example.body_text_named_params.map((x) => x.param_name), ["customer_name", "order_number", "order_total"]);
  const button = p.components.find((c) => c.type === "BUTTONS").buttons[0];
  assert.equal(button.url, `${SITE_ORIGIN}/account/orders/{{1}}`);
  assert.deepEqual(button.example, [`${SITE_ORIGIN}/account/orders/clx8k2a0z0001`]);
  assert.equal(button.urlParam, undefined, "internal fields never reach Meta");
});

test("sendPayload substitutes values and fills the URL button by index", () => {
  const t = templateByName("zolo_order_delivered");
  const p = sendPayload(t, "hi", "919953413662", { customer_name: "Asha", order_number: "ORD-77", order_id: "ord_cuid" });
  assert.equal(p.type, "template");
  assert.deepEqual(p.template.language, { code: "hi" });
  const body = p.template.components.find((c) => c.type === "body");
  assert.deepEqual(body.parameters, [
    { type: "text", parameter_name: "customer_name", text: "Asha" },
    { type: "text", parameter_name: "order_number", text: "ORD-77" },
  ]);
  const button = p.template.components.find((c) => c.type === "button");
  assert.equal(button.index, "1", "the quick reply is button 0; the URL is button 1");
  assert.deepEqual(button.parameters, [{ type: "text", text: "ord_cuid" }]);
});

test("sendPayload refuses to send with a missing value", () => {
  const t = templateByName("zolo_payment_received");
  assert.throws(() => sendPayload(t, "en", "919953413662", { customer_name: "Asha", amount: "", order_number: "ORD-1" }), /missing values for amount/);
});

test("renderPreview fills sample values", () => {
  const p = renderPreview(templateByName("zolo_quotation_ready"), "en");
  assert.match(p.body, /QT-1018/);
  assert.deepEqual(p.buttons, ["Talk to our team", `View quotation → ${SITE_ORIGIN}/account/quotations`]);
});

// --- Sync planning --------------------------------------------------------------------

test("planSync never re-creates what exists, skips drafts and honours --only", () => {
  const existing = [{ name: "zolo_order_received", language: "en", status: "APPROVED", id: "111" }];
  const rows = planSync(TEMPLATES, existing, { only: new Set(["zolo_order_received", "zolo_sample_ready"]) });
  const row = (name, lang) => rows.find((r) => r.name === name && r.language === lang);
  assert.equal(row("zolo_order_received", "en").action, ACTIONS.EXISTS);
  assert.equal(row("zolo_order_received", "en").metaStatus, "APPROVED");
  assert.equal(row("zolo_order_received", "hi").action, ACTIONS.CREATE);
  assert.equal(row("zolo_sample_ready", "en").action, ACTIONS.DRAFT, "drafts are never submitted, even when named");
  assert.equal(row("zolo_order_confirmed", "en").action, ACTIONS.NOT_SELECTED);
});

test("planSync flags invalid templates instead of submitting them", () => {
  const bad = withEn({ body: "{{customer_name}} starts here and {{order_number}} ends." });
  const [r] = planSync([bad], []);
  assert.equal(r.action, ACTIONS.INVALID);
  assert.ok(r.errors.length);
});

test("the preview report lists every template and states nothing was submitted", () => {
  const md = renderReport(TEMPLATES, [], { generatedAt: new Date("2026-12-18T00:00:00Z") });
  for (const t of TEMPLATES) assert.ok(md.includes(`\`${t.name}\``), t.name);
  assert.match(md, /Nothing has been submitted to Meta/);
});
