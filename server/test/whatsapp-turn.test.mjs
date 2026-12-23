// Which inbound messages a reply turn still has to answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitTurn } from "../src/services/whatsapp-bot.mjs";

const inbound = (id) => ({ id, direction: "INBOUND", status: "received" });
const reply = (id, raw) => ({ id, direction: "OUTBOUND", sender: "BOT", status: "sent", raw });

test("a message that arrived while the previous reply was being written is still pending", () => {
  // A was answered, but B was stored before A's reply row.
  const { pending } = splitTurn([inbound("A"), inbound("B"), reply("r1", { answers: "A" })]);
  assert.deepEqual(pending.map((m) => m.id), ["B"]);
});

test("background pushes (photo worker, sweeps) answer nothing", () => {
  const { pending } = splitTurn([inbound("A"), reply("r1", { answers: "A" }), inbound("B"), reply("p1", { push: true })]);
  assert.deepEqual(pending.map((m) => m.id), ["B"]);
});

test("an older reply arriving late never re-opens messages a newer reply covered", () => {
  const { pending } = splitTurn([inbound("A"), inbound("B"), reply("r2", { answers: "B" }), reply("r1", { answers: "A" })]);
  assert.deepEqual(pending, []);
});

test("agent replies and rows without a marker cover everything before them", () => {
  const agent = { id: "g1", direction: "OUTBOUND", sender: "AGENT", status: "sent", raw: null };
  assert.deepEqual(splitTurn([inbound("A"), agent]).pending, []);
  assert.deepEqual(splitTurn([inbound("A"), reply("old", null), inbound("B")]).pending.map((m) => m.id), ["B"]);
});

test("a failed or skipped reply leaves the message pending", () => {
  const failed = { ...reply("r1", { answers: "A" }), status: "failed" };
  assert.deepEqual(splitTurn([inbound("A"), failed]).pending.map((m) => m.id), ["A"]);
});
