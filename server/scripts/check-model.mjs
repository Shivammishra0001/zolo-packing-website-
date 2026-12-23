// Checks the model server configured in server/.env, end to end, the same way
// the WhatsApp assistant uses it: reachability + credentials, model list, one
// short chat, one JSON-schema chat, and one embedding. Prints timings only —
// never a URL path, key or token.
//
//   cd server && node --env-file=.env scripts/check-model.mjs
import sharp from "sharp";
import { chat, embed, ollamaConfig, ollamaStatus, visionConfig } from "../src/services/ollama.mjs";

const cfg = ollamaConfig();
const vcfg = visionConfig();
const hostOf = (u) => { try { return new URL(u).host; } catch { return "(invalid URL)"; } };
const host = (() => { try { return new URL(cfg.baseUrl).host; } catch { return "(invalid OLLAMA_BASE_URL)"; } })();
const auth = [cfg.apiKey && "API key", cfg.cfClientId && "Cloudflare Access token"].filter(Boolean).join(" + ") || "none";
console.log(`Provider: ${cfg.provider}   Server: ${host}   Credentials: ${auth}`);
console.log(`Models:   chat=${cfg.chatModel}  embed=${cfg.embedModel}`);
console.log(`Vision:   ${vcfg.visionModel} on ${vcfg.source === "local" ? "local Ollama" : hostOf(vcfg.baseUrl)}\n`);

let failed = false;
async function step(label, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    console.log(`  ok    ${label} (${Date.now() - started} ms)${detail ? ` — ${detail}` : ""}`);
  } catch (e) {
    failed = true;
    console.log(`  FAIL  ${label} (${Date.now() - started} ms) — ${e.message}`);
  }
}

await step("reach the server", async () => {
  const s = await ollamaStatus();
  if (!s.reachable) throw new Error(s.error);
  const missing = [!s.chatModelInstalled && cfg.chatModel, !s.embedModelInstalled && cfg.embedModel].filter(Boolean);
  if (missing.length) throw new Error(`server is up but does not serve: ${missing.join(", ")} (it serves: ${s.installed.join(", ") || "nothing"})`);
  if (cfg.source === "graphforge") return "chat and embed present";
  const vision = s.installed.includes(cfg.visionModel) || s.installed.includes(`${cfg.visionModel}:latest`);
  return vision ? "chat, embed and vision models present" : `chat and embed present; vision model ${cfg.visionModel} not found (waste-photo analysis will fail)`;
});

await step("plain chat", async () => {
  const r = await chat({ messages: [{ role: "user", content: "Reply with exactly one word: namaste" }], maxTokens: 10 });
  return `"${r.content.slice(0, 40)}"`;
});

await step("structured (JSON) chat", async () => {
  const format = { type: "object", properties: { reply: { type: "string" } }, required: ["reply"] };
  const r = await chat({ format, maxTokens: 40, messages: [{ role: "user", content: 'Return {"reply": "ok"} as JSON.' }] });
  if (typeof r.json?.reply !== "string") throw new Error("JSON did not match the schema");
  return `reply="${r.json.reply.slice(0, 20)}"`;
});

await step("embedding", async () => {
  const [v] = await embed(["corrugated mailer box"]);
  return `${v.length} dimensions`;
});

await step("vision (sees a test image)", async () => {
  // An orange square: a text-only model answers with a guess, so the colour is checked.
  const png = await sharp({ create: { width: 96, height: 96, channels: 3, background: "#e8730c" } }).png().toBuffer();
  const r = await chat({ vision: true, model: vcfg.visionModel, maxTokens: 20, temperature: 0, timeoutMs: vcfg.visionTimeoutMs,
    messages: [{ role: "user", content: "What colour is this image? Answer with one word.", images: [png.toString("base64")] }] });
  if (!/orange/i.test(r.content)) throw new Error(`answered "${r.content.slice(0, 30)}" for an orange image: this model cannot see images`);
  return `"${r.content.slice(0, 20)}"`;
});

console.log(failed ? "\nSome checks failed — see above." : "\nAll checks passed. Restart the API so the WhatsApp assistant picks up the settings.");
process.exit(failed ? 1 : 0);
