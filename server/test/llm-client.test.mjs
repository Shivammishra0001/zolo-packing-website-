// Model client: Ollama and OpenAI-compatible wire formats, credentials for a
// self-hosted GPU server (bearer key, Cloudflare Access service token), and
// the guarantees around them. Every request goes to a local stub.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { chat, embed, ollamaStatus, ollamaConfig, visionConfig, parseModelJson } from "../src/services/ollama.mjs";

const API_KEY = "sk-test-gpu-key-123";
const CF_ID = "cf-id-abc.access";
const CF_SECRET = "cf-secret-xyz-789";
const KEYS = ["LLM_PROVIDER", "OLLAMA_BASE_URL", "OLLAMA_API_KEY", "OLLAMA_CF_ACCESS_CLIENT_ID",
  "OLLAMA_CF_ACCESS_CLIENT_SECRET", "OLLAMA_KEEP_ALIVE", "OLLAMA_CHAT_MODEL", "OLLAMA_EMBED_MODEL", "OLLAMA_TIMEOUT_MS",
  "GRAPHFORGE_LLM_BASE_URL", "GRAPHFORGE_LLM_API_KEY", "GRAPHFORGE_LLM_MODEL", "GRAPHFORGE_LLM_EMBED_MODEL", "GRAPHFORGE_LLM_REASONING_EFFORT",
  "GRAPHFORGE_LLM_ENABLED", "GRAPHFORGE_LLM_TIMEOUT_MS", "GRAPHFORGE_LLM_MAX_CONCURRENCY", "OLLAMA_MAX_CONCURRENCY",
  "VISION_MODEL_LLM_BASE_URL", "VISION_MODEL_NAME", "VISION_MODEL_API_KEY", "VISION_MODEL_TIMEOUT_MS", "VISION_MODEL_ENABLED"];

let stub, STUB_URL;
const seen = [];
let respond = null; // (req, body) => [status, payload, headers?]

const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
function setEnv(values) {
  for (const k of KEYS) process.env[k] = ""; // blank, not delete: Prisma refills missing keys from .env
  Object.assign(process.env, { OLLAMA_TIMEOUT_MS: "3000", ...values });
}

before(async () => {
  stub = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : null;
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      const [status, payload, headers = {}] = respond(req, body);
      res.writeHead(status, { "Content-Type": "application/json", ...headers });
      res.end(typeof payload === "string" ? payload : JSON.stringify(payload));
    });
  });
  await new Promise((r) => stub.listen(0, "127.0.0.1", r));
  STUB_URL = `http://127.0.0.1:${stub.address().port}`;
});

after(() => {
  stub.close();
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

beforeEach(() => { seen.length = 0; respond = null; });

test("ollama mode sends the bearer key and Cloudflare Access headers, and the configured keep_alive", async () => {
  setEnv({ OLLAMA_BASE_URL: STUB_URL, OLLAMA_API_KEY: API_KEY, OLLAMA_CF_ACCESS_CLIENT_ID: CF_ID, OLLAMA_CF_ACCESS_CLIENT_SECRET: CF_SECRET, OLLAMA_KEEP_ALIVE: "-1" });
  respond = () => [200, { message: { content: "namaste" }, eval_count: 3, prompt_eval_count: 9, total_duration: 2e9 }];

  const out = await chat({ messages: [{ role: "user", content: "hi" }] });

  assert.equal(out.content, "namaste");
  assert.equal(out.totalMs, 2000);
  const [call] = seen;
  assert.equal(call.url, "/api/chat");
  assert.equal(call.headers.authorization, `Bearer ${API_KEY}`);
  assert.equal(call.headers["cf-access-client-id"], CF_ID);
  assert.equal(call.headers["cf-access-client-secret"], CF_SECRET);
  assert.equal(call.body.keep_alive, -1);
  assert.equal(call.body.think, false);
});

test("ollama mode with no credentials sends no auth headers", async () => {
  setEnv({ OLLAMA_BASE_URL: STUB_URL });
  respond = () => [200, { message: { content: "ok" } }];
  await chat({ messages: [{ role: "user", content: "hi" }] });
  assert.equal(seen[0].headers.authorization, undefined);
  assert.equal(seen[0].headers["cf-access-client-id"], undefined);
  assert.equal(seen[0].body.keep_alive, "30m");
});

test("openai mode maps images and JSON schema, strips inline thinking, and does not double /v1", async () => {
  setEnv({ LLM_PROVIDER: "openai", OLLAMA_BASE_URL: `${STUB_URL}/v1/`, OLLAMA_API_KEY: API_KEY, OLLAMA_CHAT_MODEL: "Qwen/Qwen3-8B" });
  respond = () => [200, {
    choices: [{ message: { content: '<think>hmm</think>\n{"reply":"Ji haan"}' } }],
    usage: { completion_tokens: 7, prompt_tokens: 40 },
  }];
  const png = "iVBORw0KGgoAAAA";
  const schema = { type: "object", properties: { reply: { type: "string" } }, required: ["reply"] };

  const out = await chat({ format: schema, maxTokens: 50, messages: [{ role: "user", content: "look", images: [png] }] });

  assert.deepEqual(out.json, { reply: "Ji haan" });
  assert.equal(out.model, "Qwen/Qwen3-8B");
  assert.equal(out.evalCount, 7);
  assert.equal(out.promptEvalCount, 40);
  const [call] = seen;
  assert.equal(call.url, "/v1/chat/completions");
  assert.equal(call.headers.authorization, `Bearer ${API_KEY}`);
  assert.equal(call.body.max_tokens, 50);
  assert.deepEqual(call.body.response_format, { type: "json_schema", json_schema: { name: "reply", schema } });
  assert.deepEqual(call.body.messages[0].content, [
    { type: "text", text: "look" },
    { type: "image_url", image_url: { url: `data:image/png;base64,${png}` } },
  ]);
  assert.equal("keep_alive" in call.body, false);
});

test("openai embeddings come back in input order", async () => {
  setEnv({ LLM_PROVIDER: "openai", OLLAMA_BASE_URL: STUB_URL });
  respond = () => [200, { data: [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }] }];
  const vectors = await embed(["a", "b"]);
  assert.equal(seen[0].url, "/v1/embeddings");
  assert.deepEqual(vectors, [[1, 0], [0, 1]]);
});

test("status reads /v1/models in openai mode and never returns a secret", async () => {
  setEnv({ LLM_PROVIDER: "openai", OLLAMA_BASE_URL: STUB_URL, OLLAMA_API_KEY: API_KEY, OLLAMA_CHAT_MODEL: "qwen3-8b", OLLAMA_EMBED_MODEL: "bge-m3" });
  respond = () => [200, { data: [{ id: "qwen3-8b" }] }];
  const status = await ollamaStatus();
  assert.equal(seen[0].method, "GET");
  assert.equal(seen[0].url, "/v1/models");
  assert.equal(status.reachable, true);
  assert.equal(status.authenticated, true);
  assert.equal(status.chatModelInstalled, true);
  assert.equal(status.embedModelInstalled, false);
  assert.equal(JSON.stringify(status).includes(API_KEY), false);
});

test("credentials are refused over plain http to a public host, before any request", async () => {
  setEnv({ OLLAMA_BASE_URL: "http://gpu.example.com:11434", OLLAMA_API_KEY: API_KEY });
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), (e) => {
    assert.match(e.message, /only sent over https/);
    assert.equal(e.message.includes(API_KEY), false);
    return true;
  });
  assert.equal(seen.length, 0);
});

test("a Cloudflare Access redirect is reported, not followed", async () => {
  setEnv({ OLLAMA_BASE_URL: STUB_URL, OLLAMA_CF_ACCESS_CLIENT_ID: CF_ID, OLLAMA_CF_ACCESS_CLIENT_SECRET: CF_SECRET });
  respond = () => [302, "", { Location: "https://example.cloudflareaccess.com/cdn-cgi/access/login" }];
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), (e) => {
    assert.match(e.message, /redirected \(HTTP 302\).*service token/);
    assert.equal(e.message.includes(CF_SECRET), false);
    return true;
  });
  assert.equal(seen.length, 1);
});

test("rejected credentials name the variables to check", async () => {
  setEnv({ LLM_PROVIDER: "openai", OLLAMA_BASE_URL: STUB_URL, OLLAMA_API_KEY: API_KEY });
  respond = () => [401, { error: { message: "bad key" } }];
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), /refused the credentials \(HTTP 401\).*OLLAMA_API_KEY/);
});

test("half a Cloudflare service token and an unknown provider are configuration errors", async () => {
  setEnv({ OLLAMA_BASE_URL: STUB_URL, OLLAMA_CF_ACCESS_CLIENT_ID: CF_ID });
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), /Set both OLLAMA_CF_ACCESS_CLIENT_ID/);
  setEnv({ OLLAMA_BASE_URL: STUB_URL, LLM_PROVIDER: "gemini" });
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), /LLM_PROVIDER must be/);
  assert.equal(seen.length, 0);
  assert.equal(ollamaConfig({}).provider, "ollama");
});

test("GraphForge takes chat and embeddings, with low reasoning effort and answer headroom", async () => {
  setEnv({ GRAPHFORGE_LLM_BASE_URL: `${STUB_URL}/v1`, GRAPHFORGE_LLM_API_KEY: API_KEY, GRAPHFORGE_LLM_MODEL: "chat", GRAPHFORGE_LLM_EMBED_MODEL: "embed" });
  respond = (req) => (req.url === "/v1/embeddings"
    ? [200, { data: [{ index: 0, embedding: [1, 2, 3] }] }]
    : [200, { choices: [{ message: { content: "namaste", reasoning_content: "short" } }], usage: { completion_tokens: 5 } }]);

  const out = await chat({ messages: [{ role: "user", content: "hi" }], maxTokens: 100 });
  const [vector] = await embed(["box"]);

  assert.equal(out.content, "namaste");
  assert.deepEqual(vector, [1, 2, 3]);
  const [chatCall, embedCall] = seen;
  assert.equal(chatCall.url, "/v1/chat/completions");
  assert.equal(chatCall.headers.authorization, `Bearer ${API_KEY}`);
  assert.equal(chatCall.body.model, "chat");
  assert.equal(chatCall.body.reasoning_effort, "low");
  assert.ok(chatCall.body.max_tokens > 100, "reasoning gets room beyond the answer budget");
  assert.equal(embedCall.body.model, "embed");
});

test("photo analysis stays on the local server while GraphForge is configured", async () => {
  setEnv({ OLLAMA_BASE_URL: STUB_URL, GRAPHFORGE_LLM_BASE_URL: "https://gpu.invalid/v1", GRAPHFORGE_LLM_API_KEY: API_KEY });
  respond = () => [200, { message: { content: '{"ok":true}' } }];

  const out = await chat({ vision: true, model: visionConfig().visionModel, format: { type: "object" }, messages: [{ role: "user", content: "look", images: ["/9j/AAAA"] }] });

  assert.deepEqual(out.json, { ok: true });
  assert.equal(seen[0].url, "/api/chat");
  assert.equal(seen[0].headers.authorization, undefined, "the GraphForge key never goes to the local server");
  assert.equal(ollamaConfig().source, "graphforge");
  assert.equal(visionConfig().source, "local");
});

test("GraphForge without a key, or with a bad effort, fails before any request", async () => {
  setEnv({ GRAPHFORGE_LLM_BASE_URL: `${STUB_URL}/v1` });
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), /GRAPHFORGE_LLM_API_KEY is not set/);
  setEnv({ GRAPHFORGE_LLM_BASE_URL: `${STUB_URL}/v1`, GRAPHFORGE_LLM_API_KEY: API_KEY, GRAPHFORGE_LLM_REASONING_EFFORT: "none" });
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), /REASONING_EFFORT must be/);
  assert.equal(seen.length, 0);
});

const GF = () => ({ GRAPHFORGE_LLM_BASE_URL: `${STUB_URL}/v1`, GRAPHFORGE_LLM_API_KEY: API_KEY, GRAPHFORGE_LLM_MODEL: "chat" });
const OK_REPLY = [200, { choices: [{ message: { content: "ok" } }] }];

test("a 503 from the gateway is retried once, then succeeds", async () => {
  setEnv(GF());
  let calls = 0;
  respond = () => (++calls === 1 ? [503, { error: { message: "overloaded" } }] : OK_REPLY);
  const out = await chat({ messages: [{ role: "user", content: "hi" }] });
  assert.equal(out.content, "ok");
  assert.equal(seen.length, 2);
});

test("a 400 is not retried, and a persistent 503 gives up after one retry", async () => {
  setEnv(GF());
  respond = () => [400, { error: { message: "bad request" } }];
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), /failed: bad request/);
  assert.equal(seen.length, 1);
  seen.length = 0;
  respond = () => [503, { error: { message: "down" } }];
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), /busy or unavailable \(HTTP 503\)/);
  assert.equal(seen.length, 2);
});

test("a timeout is not retried", async () => {
  let hits = 0;
  const stalled = createServer((req, res) => { hits += 1; req.resume(); setTimeout(() => res.end("{}"), 600); });
  await new Promise((r) => stalled.listen(0, "127.0.0.1", r));
  setEnv({ ...GF(), GRAPHFORGE_LLM_BASE_URL: `http://127.0.0.1:${stalled.address().port}/v1`, GRAPHFORGE_LLM_TIMEOUT_MS: "150" });
  await assert.rejects(chat({ messages: [{ role: "user", content: "hi" }] }), /timed out after 150 ms/);
  await new Promise((r) => { setTimeout(r, 700); });
  stalled.closeAllConnections();
  stalled.close();
  assert.equal(hits, 1);
});

test("no more than GRAPHFORGE_LLM_MAX_CONCURRENCY requests are in flight", async () => {
  setEnv({ ...GF(), GRAPHFORGE_LLM_MAX_CONCURRENCY: "2" });
  let inFlight = 0, peak = 0;
  const slow = createServer((req, res) => {
    inFlight += 1; peak = Math.max(peak, inFlight);
    req.resume();
    setTimeout(() => { inFlight -= 1; res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(OK_REPLY[1])); }, 80);
  });
  await new Promise((r) => slow.listen(0, "127.0.0.1", r));
  process.env.GRAPHFORGE_LLM_BASE_URL = `http://127.0.0.1:${slow.address().port}/v1`;
  const results = await Promise.all(Array.from({ length: 6 }, () => chat({ messages: [{ role: "user", content: "hi" }] })));
  slow.close();
  assert.equal(results.length, 6);
  assert.equal(peak, 2);
});

test("GRAPHFORGE_LLM_ENABLED=false rolls chat back to the local server", async () => {
  setEnv({ ...GF(), GRAPHFORGE_LLM_ENABLED: "false", OLLAMA_BASE_URL: STUB_URL });
  respond = () => [200, { message: { content: "local" } }];
  const out = await chat({ messages: [{ role: "user", content: "hi" }] });
  assert.equal(out.content, "local");
  assert.equal(seen[0].url, "/api/chat");
  assert.equal(seen[0].headers.authorization, undefined);
  assert.equal(ollamaConfig().source, "local");
});

test("photos go to the VISION_MODEL_* endpoint with its own key", async () => {
  const VISION_KEY = "sk-vision-only-456";
  setEnv({ ...GF(), VISION_MODEL_LLM_BASE_URL: `${STUB_URL}/v1`, VISION_MODEL_NAME: "vision", VISION_MODEL_API_KEY: VISION_KEY, OLLAMA_BASE_URL: "http://127.0.0.1:9" });
  respond = () => [200, { choices: [{ message: { content: '{"material":"cardboard"}' } }] }];
  const cfg = visionConfig();
  const out = await chat({ vision: true, model: cfg.visionModel, format: { type: "object" }, messages: [{ role: "user", content: "look", images: ["/9j/AAAA"] }] });
  assert.deepEqual(out.json, { material: "cardboard" });
  assert.equal(cfg.source, "graphforge");
  assert.equal(cfg.visionTimeoutMs, 60000);
  assert.equal(seen[0].url, "/v1/chat/completions");
  assert.equal(seen[0].body.model, "vision");
  assert.equal(seen[0].body.messages[0].content[1].image_url.url, "data:image/jpeg;base64,/9j/AAAA");
  assert.equal(seen[0].headers.authorization, `Bearer ${VISION_KEY}`);
  assert.equal("reasoning_effort" in seen[0].body, false, "reasoning effort is for the chat model only");
});

test("vision falls back to the chat key, and either switch sends photos back to the local model", async () => {
  setEnv({ ...GF(), VISION_MODEL_LLM_BASE_URL: `${STUB_URL}/v1` });
  assert.equal(visionConfig().apiKey, API_KEY);
  assert.equal(visionConfig().visionModel, "vision");
  setEnv({ ...GF(), VISION_MODEL_LLM_BASE_URL: `${STUB_URL}/v1`, VISION_MODEL_ENABLED: "false" });
  assert.equal(visionConfig().source, "local");
  setEnv({ ...GF(), VISION_MODEL_LLM_BASE_URL: `${STUB_URL}/v1`, GRAPHFORGE_LLM_ENABLED: "off" });
  assert.equal(visionConfig().source, "local");
  setEnv({ VISION_MODEL_LLM_BASE_URL: `${STUB_URL}/v1` });
  await assert.rejects(chat({ vision: true, messages: [{ role: "user", content: "x", images: ["/9j/A"] }] }), /VISION_MODEL_API_KEY is not set/);
});

test("model JSON cut off before its closing braces is repaired; a cut-off string is rejected", () => {
  assert.deepEqual(parseModelJson('{"intent":"greeting","reply":"Hi"}'), { intent: "greeting", reply: "Hi" });
  assert.deepEqual(parseModelJson('{"a":1,"reply":"hi"'), { a: 1, reply: "hi" });
  assert.deepEqual(parseModelJson('{"a":{"b":"c"'), { a: { b: "c" } });
  assert.equal(parseModelJson('{"a":"cut'), null);
  assert.equal(parseModelJson("not json"), null);
});
