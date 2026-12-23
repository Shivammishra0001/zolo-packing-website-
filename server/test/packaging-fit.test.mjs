// Size-based recommendations: parsing what customers type, unit handling, and
// which catalogue boxes can hold the item. Pure functions, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findItemSize, fittingProducts, sizeNote, toMm } from "../src/services/packaging-fit.mjs";

const box = (name, length, width, height, dimUnit) => ({ name, length, width, height, dimUnit });
const CATALOGUE = [
  box("Large carton", 40, 30, 20, "cm"),
  box("Mailer 10x8x4", 10, 8, 4, "in"),
  box("Small box", 15, 10, 5, "cm"),
  box("Flat pouch", 20, 15, 0, "cm"),          // no height: not a box size
  box("Capacity only", null, null, null, null),
];

test("reads sizes in the ways customers type them", () => {
  assert.deepEqual(findItemSize("mailer box chahiye 10x8x4 inch, 500 piece"), { dims: [10, 8, 4], unit: "in", label: "10 × 8 × 4 in", text: "10x8x4 inch" });
  assert.deepEqual(findItemSize("size 25 × 20 × 10 cm hai")?.unit, "cm");
  assert.deepEqual(findItemSize("need 12*10*3\" boxes")?.dims, [12, 10, 3]);
  assert.deepEqual(findItemSize("12 by 9 cm sheet")?.dims, [12, 9]);
  assert.equal(findItemSize("मुझे 30x20x10 सेमी का डिब्बा चाहिए")?.unit, "cm");
  assert.equal(findItemSize("10x8x4 inside the box")?.unit, null, "'in' must be a whole word");
  assert.equal(findItemSize("500 piece chahiye"), null);
  assert.equal(findItemSize("call 9876543210"), null);
});

test("a size without a unit is never guessed", () => {
  const item = findItemSize("box 10x8x4 chahiye");
  assert.equal(item.unit, null);
  assert.deepEqual(fittingProducts(CATALOGUE, item), []);
  assert.match(sizeNote(item, []), /without a unit\. Ask whether it is in cm or inches/);
});

test("picks boxes that hold the item in any orientation, smallest first, across units", () => {
  const item = findItemSize("item 9 x 19 x 6 cm");       // fits 25.4×20.3×10.2 cm mailer and the large carton
  assert.deepEqual(fittingProducts(CATALOGUE, item).map((p) => p.name), ["Mailer 10x8x4", "Large carton"]);
  assert.deepEqual(toMm([1], "in"), [25.4]);
});

test("a 2D item only has to fit the base", () => {
  assert.deepEqual(fittingProducts(CATALOGUE, findItemSize("12 x 9 cm card")).map((p) => p.name), ["Small box", "Mailer 10x8x4", "Large carton"]);
});

test("nothing big enough means a custom quotation, not a wrong product", () => {
  const item = findItemSize("machine 100x80x60 cm");
  const fits = fittingProducts(CATALOGUE, item);
  assert.deepEqual(fits, []);
  assert.match(sizeNote(item, fits), /No catalogue product .* large enough\. Offer a custom-size quotation/);
  assert.match(sizeNote(findItemSize("5x5x5 cm"), [CATALOGUE[2]]), /Small box\. Recommend from these first/);
  assert.equal(sizeNote(null, []), null);
});

test("asking for a box never gets a pouch, and the size text can be cut out before reading a quantity", async () => {
  const { wantsBox } = await import("../src/services/packaging-fit.mjs");
  const withPouch = [...CATALOGUE, { name: "Stand-up pouch", productType: "Pouch", length: 15, width: 9, height: 23, dimUnit: "cm" }];
  const item = findItemSize("I need a box for an item 14 x 8 x 9 cm, 300 pcs");
  assert.equal(wantsBox("I need a box for an item"), true);
  assert.equal(wantsBox("मुझे डिब्बा चाहिए"), true);
  assert.equal(wantsBox("packaging for tea"), false);
  assert.ok(fittingProducts(withPouch, item).some((p) => p.name === "Stand-up pouch"));
  assert.equal(fittingProducts(withPouch, item, { boxesOnly: true }).some((p) => p.name === "Stand-up pouch"), false);
  assert.equal("I need a box for an item 14 x 8 x 9 cm, 300 pcs".replace(item.text, " ").includes("14"), false);
});
