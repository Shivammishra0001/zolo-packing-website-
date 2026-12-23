import { test } from "node:test";
import assert from "node:assert/strict";
import {
  estimateWeight, parseCustomerNumbers, matchRule, quoteAmounts, distanceKm, roadDistanceKm,
} from "../src/services/waste-pickup/estimate.mjs";

const obs = (over = {}) => ({
  is_waste_paper: true, material: "cardboard", form: "flattened_sheets", item_count_min: 20, item_count_max: 30,
  pile_size: "waist_high_pile", condition: "dry_clean", non_paper_items: [], reference_objects: [], confidence: "medium",
  reason: "flattened boxes", ...over,
});

test("customer-typed numbers are parsed deterministically (English and Hinglish)", () => {
  assert.deepEqual(parseCustomerNumbers("about 25 kg"), { weightKg: 25 });
  assert.deepEqual(parseCustomerNumbers("20 kilo hoga"), { weightKg: 20 });
  assert.deepEqual(parseCustomerNumbers("12 boxes"), { boxCount: 12 });
  assert.deepEqual(parseCustomerNumbers("15 dabbe hai 40x30x30 cm"), { boxCount: 15, boxDimsCm: [40, 30, 30] });
  assert.deepEqual(parseCustomerNumbers("10 cartons 18 x 12 x 12 inch"), { boxCount: 10, boxDimsCm: [45.72, 30.48, 30.48] });
  assert.deepEqual(parseCustomerNumbers("newspaper stack 30 cm high"), { stackHeightCm: 30 });
  assert.deepEqual(parseCustomerNumbers("hello"), {});
  assert.deepEqual(parseCustomerNumbers("5000 kg"), {}, "implausible weights are ignored, not trusted");
});

test("a later correction wins; absurd sizes are dropped and estimates are capped", () => {
  assert.equal(parseCustomerNumbers("15 boxes\nsorry, 25 boxes").boxCount, 25);
  assert.equal(parseCustomerNumbers("about 10 kg\nactually 12 kg").weightKg, 12);
  assert.equal(parseCustomerNumbers("5 boxes 99999x99999x99999 cm").boxDimsCm, undefined);
  const e = estimateWeight(obs(), { boxCount: 5000, boxDimsCm: [300, 300, 300] });
  assert.ok(e.maxGrams <= 2_000_000, "never above the 2,000 kg plausibility cap");
});

test("a stated weight gives a tight range and says it came from the customer", () => {
  const e = estimateWeight(obs(), { weightKg: 20 });
  assert.equal(e.minGrams, 15_000);
  assert.equal(e.maxGrams, 25_000);
  assert.equal(e.basis, "customer_weight");
  assert.equal(e.sufficient, true);
});

test("box count + dimensions uses board area x corrugated weight per m2", () => {
  const e = estimateWeight(obs(), { boxCount: 10, boxDimsCm: [40, 30, 30] });
  // area per box 2(40*30 + 40*30 + 30*30) = 6600 cm2 x 1.1 flaps = 0.726 m2
  // single-wall board 0.45-0.70 kg/m2 -> 327-508 g per box -> x10
  assert.equal(e.minGrams, 3267);
  assert.equal(e.maxGrams, 5082);
  assert.equal(e.basis, "box_dimensions");
});

test("pile size alone is a wide range, flagged as rough; low confidence asks for more", () => {
  const e = estimateWeight(obs(), {});
  assert.equal(e.basis, "pile_size");
  assert.ok(e.maxGrams > e.minGrams);
  assert.ok(e.limitations.some((l) => /rough/i.test(l)));
  assert.equal(estimateWeight(obs({ confidence: "low" }), {}).sufficient, false);
  assert.equal(estimateWeight(obs({ pile_size: "unclear", item_count_min: 0, item_count_max: 0 }), {}).sufficient, false);
});

test("wet, dirty or mixed material is quoted with a warning, never silently", () => {
  const e = estimateWeight(obs({ condition: "wet" }), { weightKg: 10 });
  assert.ok(e.limitations.some((l) => /wet/i.test(l)));
  const m = estimateWeight(obs({ non_paper_items: ["plastic tape", "foam"] }), { weightKg: 10 });
  assert.ok(m.limitations.some((l) => /foam/.test(l)));
});

test("the photo is matched to an ACTIVE kg rule by material, never invented", () => {
  const rules = [
    { id: "r1", material: "Cardboard", unit: "kg", isActive: true, archivedAt: null, creditsPerUnitX100: 1000, payoutPerUnitMinor: 800 },
    { id: "r2", material: "Newspaper", unit: "kg", isActive: true, archivedAt: null, creditsPerUnitX100: 500, payoutPerUnitMinor: null },
    { id: "r3", material: "Office paper", unit: "piece", isActive: true, archivedAt: null, creditsPerUnitX100: 1, payoutPerUnitMinor: null },
  ];
  assert.equal(matchRule("cardboard", rules)?.id, "r1");
  assert.equal(matchRule("newspaper", rules)?.id, "r2");
  assert.equal(matchRule("office_paper", rules), null, "a per-piece rule cannot price a weight estimate");
  assert.equal(matchRule("other", rules), null);
  assert.equal(matchRule("cardboard", [{ ...rules[0], isActive: false }]), null);
});

test("amounts use the same integer maths as approval: credits and paise rounded down", () => {
  const rule = { unit: "kg", creditsPerUnitX100: 1000, payoutPerUnitMinor: 850 }; // 10 credits, Rs 8.50 per kg
  assert.deepEqual(quoteAmounts(rule, 3267, 5082), { creditsMin: 32, creditsMax: 50, payoutMinMinor: 2776, payoutMaxMinor: 4319 });
  assert.deepEqual(quoteAmounts({ unit: "kg", creditsPerUnitX100: 500, payoutPerUnitMinor: null }, 1000, 2000),
    { creditsMin: 5, creditsMax: 10, payoutMinMinor: null, payoutMaxMinor: null });
});

test("distances: straight line, and road distance is a labelled multiple of it", () => {
  const delhi = [28.6139, 77.209], noida = [28.5355, 77.391];
  const d = distanceKm(...delhi, ...noida);
  assert.ok(d > 19 && d < 21, `got ${d}`);
  assert.ok(roadDistanceKm(...delhi, ...noida) > d);
});
