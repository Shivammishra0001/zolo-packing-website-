// The public catalogue never carries what we pay for a product, the commission
// we take from a seller, or moderation notes. Admins still see all three.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer, stopServer, api, adminToken, registerBuyer, makeProduct } from "./helpers.mjs";
import { prisma } from "../src/lib/prisma.mjs";

const INTERNAL = ["costMinor", "commissionBps", "rejectionNote"];
let product;

before(async () => {
  await startServer();
  product = await makeProduct({ name: "Costed Box" });
  await prisma.product.update({ where: { id: product.id }, data: { costMinor: 12_300, commissionBps: 800 } });
});
after(async () => {
  await prisma.product.deleteMany({ where: { id: product.id } });
  await stopServer();
});

const find = (body) => body.data.products.find((p) => p.id === product.id);

test("anonymous and buyer callers get the product without internal fields", async () => {
  const buyer = await registerBuyer();
  for (const token of [undefined, buyer.token]) {
    const res = await api(`/products?q=${encodeURIComponent(product.name)}`, { token });
    assert.equal(res.status, 200);
    const row = find(res.body);
    assert.ok(row, "the product is listed");
    assert.equal(row.basePriceMinor, product.basePriceMinor, "public fields are intact");
    for (const k of INTERNAL) assert.equal(k in row, false, `${k} must not be public`);
  }
});

test("an admin still sees cost and commission", async () => {
  const res = await api(`/products?q=${encodeURIComponent(product.name)}`, { token: await adminToken() });
  const row = find(res.body);
  assert.equal(row.costMinor, 12_300);
  assert.equal(row.commissionBps, 800);
});
