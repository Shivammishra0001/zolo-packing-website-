import { test } from "node:test";
import assert from "node:assert/strict";
import { orderTopic } from "../src/services/whatsapp-context.mjs";

// Regression: on 20 Dec 2026 "Place order I m ok" was read as order tracking,
// the context told the model to ask for an order number, and it kept asking
// for one on every later turn — including "I want to sell".

test("wanting to place an order is buying, not tracking", () => {
  for (const msg of [
    "Place order I m ok",
    "pi want to place order",
    "I want to order 500 boxes",
    "order karna hai",
    "mujhe order dena hai",
    "book my order",
    "I want to buy this",
    "मुझे ऑर्डर करना है",
  ]) assert.equal(orderTopic(msg), "buy", msg);
});

test("asking about an existing order is tracking", () => {
  for (const msg of [
    "where is my order",
    "track my order",
    "order status?",
    "ORD-2026-00012 kab aayega",
    "when will it be delivered",
    "my parcel has not arrived",
    "mera order kab milega",
    "मेरा ऑर्डर कब आएगा",
  ]) assert.equal(orderTopic(msg), "track", msg);
});

test("messages about neither get no order section", () => {
  for (const msg of ["Hi", "I want to sell", "Mujhe corrugate box chahiye 2 ply", "Ok", "No logo print only plain box"]) {
    assert.equal(orderTopic(msg), null, msg);
  }
});
