// Homepage selection rules. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickTrending, categoryLink, MAX_TRENDING } from "./home-selection.ts";

const p = (id, extra = {}) => ({ id, name: id, isFeatured: false, featuredOrder: null, isNewArrival: false, newArrivalOrder: null, ...extra });

test("trending shows featured picks first, then new arrivals, each in admin order", () => {
  // Arrange
  const products = [
    p("new-b", { isNewArrival: true, newArrivalOrder: 2 }),
    p("feat-2", { isFeatured: true, featuredOrder: 2 }),
    p("plain"),
    p("new-a", { isNewArrival: true, newArrivalOrder: 1 }),
    p("feat-1", { isFeatured: true, featuredOrder: 1 }),
  ];
  // Act
  const ids = pickTrending(products).map((x) => x.id);
  // Assert
  assert.deepEqual(ids, ["feat-1", "feat-2", "new-a", "new-b"]);
});

test("a product that is both featured and new appears once, in the featured block", () => {
  const ids = pickTrending([
    p("both", { isFeatured: true, featuredOrder: 1, isNewArrival: true, newArrivalOrder: 1 }),
    p("new", { isNewArrival: true, newArrivalOrder: 2 }),
  ]).map((x) => x.id);
  assert.deepEqual(ids, ["both", "new"]);
});

test("unordered picks sort after ordered ones, then by name", () => {
  const ids = pickTrending([
    p("zeta", { isFeatured: true }),
    p("alpha", { isFeatured: true }),
    p("first", { isFeatured: true, featuredOrder: 5 }),
  ]).map((x) => x.id);
  assert.deepEqual(ids, ["first", "alpha", "zeta"]);
});

test("trending never invents products: none selected gives an empty rail", () => {
  assert.deepEqual(pickTrending([p("a"), p("b")]), []);
});

test("trending is capped", () => {
  const many = Array.from({ length: 40 }, (_, i) => p(`f${String(i).padStart(2, "0")}`, { isFeatured: true }));
  assert.equal(pickTrending(many).length, MAX_TRENDING);
});

const entry = { match: /gift/i, search: "gift" };
const cat = (name, count, subs = []) => ({ id: name.toLowerCase(), name, slug: name.toLowerCase().replace(/\s+/g, "-"), icon: "", count, subcategories: subs });
const sub = (name, count) => ({ name, slug: name.toLowerCase().replace(/\s+/g, "-"), pathSlug: name.toLowerCase(), count });

test("category tile links to a matching top-level category that has products", () => {
  assert.equal(categoryLink(entry, [cat("Boxes", 3), cat("Gift Packaging", 4)]), "/products?category=gift-packaging");
});

test("category tile falls back to a matching subcategory", () => {
  const tree = [cat("Boxes", 9, [sub("Shipping", 3), sub("Gift Boxes", 6)])];
  assert.equal(categoryLink(entry, tree), "/products?category=boxes&subcategory=gift-boxes");
});

test("an empty matching category is skipped, so the tile never opens a blank filter", () => {
  assert.equal(categoryLink(entry, [cat("Gift Packaging", 0)]), "/products?search=gift");
});

test("with no match the tile becomes a product search", () => {
  assert.equal(categoryLink({ match: /tape/i, search: "packing tape" }, [cat("Boxes", 3)]), "/products?search=packing%20tape");
});
