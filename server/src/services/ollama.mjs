// Language-model client — the only place the server talks to a model.
//
// Two wire formats, chosen by LLM_PROVIDER:
//   ollama  (default) Ollama's native /api/chat, /api/embed, /api/tags
//   openai  any OpenAI-compatible server on your own GPU: vLLM, NVIDIA NIM,
//           llama.cpp server, LM Studio, SGLang, TGI (/v1/chat/completions,
//           /v1/embeddings, /v1/models)
// Callers see the same functions and the same return shapes either way.
//
// GraphForge (the owner's GPU gateway, OpenAI-compatible) takes over chat and
// embeddings when GRAPHFORGE_LLM_BASE_URL is set; photo analysis stays on the
// local server because that chat model is text-only.
//   GRAPHFORGE_LLM_BASE_URL          e.g. https://llm.example.com/v1
//   GRAPHFORGE_LLM_API_KEY           sent as "Authorization: Bearer <key>"
//   GRAPHFORGE_LLM_MODEL             chat model id (GET /v1/models)
//   GRAPHFORGE_LLM_EMBED_MODEL       embedding model id
//   GRAPHFORGE_LLM_REASONING_EFFORT  low (default) | medium | high | off
//   GRAPHFORGE_LLM_ENABLED           false = roll back to the local server (vision too)
//   GRAPHFORGE_LLM_TIMEOUT_MS        default 30000
//   GRAPHFORGE_LLM_MAX_CONCURRENCY   default 8 in-flight requests (OLLAMA_MAX_CONCURRENCY: 2)
//
// Waste-photo analysis has its own vision endpoint (the chat model is text-only):
//   VISION_MODEL_LLM_BASE_URL        OpenAI-compatible, e.g. https://llm.example.com/v1
//   VISION_MODEL_NAME                default "vision"
//   VISION_MODEL_API_KEY             falls back to GRAPHFORGE_LLM_API_KEY
//   VISION_MODEL_TIMEOUT_MS          default 60000
//   VISION_MODEL_MAX_CONCURRENCY     default 2
//   VISION_MODEL_ENABLED             false = photos back on OLLAMA_VISION_MODEL locally
//
//   LLM_PROVIDER        ollama | openai (default ollama)
//   OLLAMA_BASE_URL     default http://127.0.0.1:11434. For openai, the server
//                       root with or without the trailing /v1
//   OLLAMA_CHAT_MODEL   default qwen3:8b (for openai: the served model id)
//   OLLAMA_EMBED_MODEL  default bge-m3 (multilingual: Hindi + English retrieval)
//   OLLAMA_TIMEOUT_MS   default 90000 (CPU inference is slow; replies are async)
//   OLLAMA_VISION_MODEL default qwen3-vl:4b-instruct (photo analysis; the plain
//                       qwen3-vl tag ignores think:false and returns empty JSON)
//   OLLAMA_VISION_TIMEOUT_MS default 420000 (about 2-4 min per photo on a CPU)
//   OLLAMA_KEEP_ALIVE   default 30m (Ollama only: how long the model stays in VRAM;
//                       -1 keeps it loaded forever, so no cold start)
//
// Credentials for a model server that is reachable from the internet. Both are
// optional and both may be set together:
//   OLLAMA_API_KEY                  sent as "Authorization: Bearer <key>"
//   OLLAMA_CF_ACCESS_CLIENT_ID      Cloudflare Access service token, sent as
//   OLLAMA_CF_ACCESS_CLIENT_SECRET  CF-Access-Client-Id / CF-Access-Client-Secret
// Credentials are only ever sent over https (plain http is allowed for
// localhost and private network addresses), never follow a redirect, and never
// appear in an error message or log line. A bare Ollama has no authentication
// of its own: never expose one on a public URL without one of the above.

const DEFAULTS = {
  provider: "ollama",
  baseUrl: "http://127.0.0.1:11434",
  chatModel: "qwen3:8b",
  embedModel: "bge-m3",
  timeoutMs: 90_000,
  visionModel: "qwen3-vl:4b-instruct",
  visionTimeoutMs: 420_000,
  keepAlive: "30m",
};
const PROVIDERS = new Set(["ollama", "openai"]);
const EMBED_TIMEOUT_MS = 60_000;
const STATUS_TIMEOUT_MS = 3_000;
const NUM_CTX = 4096;
// Reasoning models spend output tokens thinking before they answer; this much
// extra room keeps a caller's maxTokens for the answer itself.
const REASONING_HEADROOM_TOKENS = 384;
const REASONING_EFFORTS = new Set(["low", "medium", "high", "off"]);
const DEFAULT_REASONING_EFFORT = "low";
// A GPU answers in about a second; fail fast instead of holding a customer for 90 s.
const GRAPHFORGE_TIMEOUT_MS = 30_000;
const REMOTE_VISION_TIMEOUT_MS = 60_000;
const REMOTE_VISION_MODEL = "vision";
const REMOTE_VISION_MAX_CONCURRENCY = 2;
// In-flight requests per server. The GPU gateway served 16 concurrent requests
// without errors (p50 1.4 s); a local CPU Ollama answers one at a time anyway.
const GRAPHFORGE_MAX_CONCURRENCY = 8;
const LOCAL_MAX_CONCURRENCY = 2;
// One retry, only for failures that are safe and likely to clear: the network
// dropped, or the gateway was briefly overloaded. A timeout is never retried
// (the customer has already waited), nor is any 4xx.
const MAX_RETRIES = 1;
const RETRY_BACKOFF_MS = 400;
const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);
const OFF_VALUES = new Set(["0", "false", "off", "no"]);

const positive = (v, fallback) => (Number(v) > 0 ? Number(v) : fallback);
const clean = (v) => String(v ?? "").trim();

function parseKeepAlive(raw) {
  const v = clean(raw);
  if (!v) return DEFAULTS.keepAlive;
  return /^-?\d+$/.test(v) ? Number(v) : v; // Ollama takes a number (seconds) or "30m"
}

/** The local / self-hosted server described by LLM_PROVIDER + OLLAMA_*. */
function localConfig(env) {
  const provider = clean(env.LLM_PROVIDER).toLowerCase() || DEFAULTS.provider;
  return {
    source: "local",
    reasoningEffort: null,
    keyVariable: "OLLAMA_API_KEY",
    provider: PROVIDERS.has(provider) ? provider : DEFAULTS.provider,
    providerValid: PROVIDERS.has(provider),
    baseUrl: (clean(env.OLLAMA_BASE_URL) || DEFAULTS.baseUrl).replace(/\/+$/, ""),
    chatModel: clean(env.OLLAMA_CHAT_MODEL) || DEFAULTS.chatModel,
    embedModel: clean(env.OLLAMA_EMBED_MODEL) || DEFAULTS.embedModel,
    timeoutMs: positive(env.OLLAMA_TIMEOUT_MS, DEFAULTS.timeoutMs),
    visionModel: clean(env.OLLAMA_VISION_MODEL) || DEFAULTS.visionModel,
    visionTimeoutMs: positive(env.OLLAMA_VISION_TIMEOUT_MS, DEFAULTS.visionTimeoutMs),
    keepAlive: parseKeepAlive(env.OLLAMA_KEEP_ALIVE),
    maxConcurrency: positive(env.OLLAMA_MAX_CONCURRENCY, LOCAL_MAX_CONCURRENCY),
    apiKey: clean(env.OLLAMA_API_KEY),
    cfClientId: clean(env.OLLAMA_CF_ACCESS_CLIENT_ID),
    cfClientSecret: clean(env.OLLAMA_CF_ACCESS_CLIENT_SECRET),
  };
}

/** GraphForge (OpenAI-compatible LiteLLM/vLLM gateway) for chat + embeddings, when configured. */
function graphForgeConfig(env, local) {
  const baseUrl = clean(env.GRAPHFORGE_LLM_BASE_URL);
  // Rollback switch: GRAPHFORGE_LLM_ENABLED=false sends everything back to the
  // local server without touching the other GRAPHFORGE_* lines.
  if (!baseUrl || OFF_VALUES.has(clean(env.GRAPHFORGE_LLM_ENABLED).toLowerCase())) return null;
  const effort = clean(env.GRAPHFORGE_LLM_REASONING_EFFORT).toLowerCase() || DEFAULT_REASONING_EFFORT;
  return {
    ...local,
    source: "graphforge",
    keyVariable: "GRAPHFORGE_LLM_API_KEY",
    provider: "openai",
    providerValid: true,
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey: clean(env.GRAPHFORGE_LLM_API_KEY),
    cfClientId: "",
    cfClientSecret: "",
    chatModel: clean(env.GRAPHFORGE_LLM_MODEL) || local.chatModel,
    embedModel: clean(env.GRAPHFORGE_LLM_EMBED_MODEL) || local.embedModel,
    timeoutMs: positive(env.GRAPHFORGE_LLM_TIMEOUT_MS, GRAPHFORGE_TIMEOUT_MS),
    maxConcurrency: positive(env.GRAPHFORGE_LLM_MAX_CONCURRENCY, GRAPHFORGE_MAX_CONCURRENCY),
    reasoningEffort: effort === "off" ? null : effort,
    reasoningEffortValid: REASONING_EFFORTS.has(effort),
  };
}

/**
 * Where chat and embeddings go: GraphForge when GRAPHFORGE_LLM_BASE_URL is set,
 * otherwise the local server. Photo analysis always uses visionConfig().
 */
export function ollamaConfig(env = process.env) {
  const local = localConfig(env);
  return graphForgeConfig(env, local) ?? local;
}

/**
 * Photo analysis: the remote vision endpoint (VISION_MODEL_*) when configured,
 * else the local vision model. The GraphForge "chat" model is text-only (shown
 * an orange square it answered "Blue"), so it is never used for photos.
 */
export function visionConfig(env = process.env) {
  const local = localConfig(env);
  const baseUrl = clean(env.VISION_MODEL_LLM_BASE_URL);
  const off = (v) => OFF_VALUES.has(clean(v).toLowerCase());
  if (!baseUrl || off(env.VISION_MODEL_ENABLED) || off(env.GRAPHFORGE_LLM_ENABLED)) return local;
  return {
    ...local,
    source: "graphforge",
    keyVariable: "VISION_MODEL_API_KEY",
    provider: "openai",
    providerValid: true,
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey: clean(env.VISION_MODEL_API_KEY) || clean(env.GRAPHFORGE_LLM_API_KEY),
    cfClientId: "",
    cfClientSecret: "",
    visionModel: clean(env.VISION_MODEL_NAME) || REMOTE_VISION_MODEL,
    visionTimeoutMs: positive(env.VISION_MODEL_TIMEOUT_MS, REMOTE_VISION_TIMEOUT_MS),
    maxConcurrency: positive(env.VISION_MODEL_MAX_CONCURRENCY, REMOTE_VISION_MAX_CONCURRENCY),
    reasoningEffort: null, // a vision-instruct model; reasoning_effort is for the chat model only
  };
}

// ── transport ────────────────────────────────────────────────────────────────

const PRIVATE_HOST = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\]|host\.docker\.internal|[^.]+)$/i;

function hasCredentials(cfg) {
  return Boolean(cfg.apiKey || cfg.cfClientId || cfg.cfClientSecret);
}

/** Throws a configuration error (never containing a secret) before any request. */
function assertSafeConfig(cfg) {
  if (!cfg.providerValid) throw new Error(`LLM_PROVIDER must be "ollama" or "openai"`);
  if (cfg.reasoningEffortValid === false) throw new Error(`GRAPHFORGE_LLM_REASONING_EFFORT must be low, medium, high or off`);
  if (cfg.source === "graphforge" && !cfg.apiKey) throw new Error(`${cfg.keyVariable} is not set`);
  if (Boolean(cfg.cfClientId) !== Boolean(cfg.cfClientSecret)) {
    throw new Error("Set both OLLAMA_CF_ACCESS_CLIENT_ID and OLLAMA_CF_ACCESS_CLIENT_SECRET, or neither");
  }
  let url;
  try { url = new URL(cfg.baseUrl); } catch { throw new Error("OLLAMA_BASE_URL is not a valid URL"); }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("OLLAMA_BASE_URL must be http(s)");
  if (url.protocol === "http:" && hasCredentials(cfg) && !PRIVATE_HOST.test(url.hostname)) {
    throw new Error("Model credentials are only sent over https; change OLLAMA_BASE_URL to https://");
  }
}

function authHeaders(cfg) {
  const headers = {};
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  if (cfg.cfClientId) {
    headers["CF-Access-Client-Id"] = cfg.cfClientId;
    headers["CF-Access-Client-Secret"] = cfg.cfClientSecret;
  }
  return headers;
}

/** OpenAI-compatible paths live under /v1, whether or not the base URL says so. */
function endpoint(cfg, path) {
  if (cfg.provider === "openai" && /\/v1$/.test(cfg.baseUrl)) return `${cfg.baseUrl}${path.replace(/^\/v1/, "")}`;
  return `${cfg.baseUrl}${path}`;
}

function serverError(data, status) {
  const e = data?.error;
  const message = typeof e === "string" ? e : e?.message || data?.message || data?.detail;
  return clean(message).slice(0, 200) || `HTTP ${status}`;
}

class RetryableError extends Error {}
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** At most `max` tasks run at once; the rest wait in FIFO order. */
function createLimiter(max) {
  let active = 0;
  const waiting = [];
  return async (task) => {
    if (active < max) active += 1;
    else await new Promise((resolve) => { waiting.push(resolve); }); // the releasing task hands its slot over
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next(); else active -= 1;
    }
  };
}

const limiters = new Map();
function limiterFor(cfg) {
  const key = `${cfg.baseUrl}|${cfg.maxConcurrency}`;
  if (!limiters.has(key)) limiters.set(key, createLimiter(cfg.maxConcurrency));
  return limiters.get(key);
}

// Node's fetch keeps connections alive and pools them per origin, so repeated
// calls to the gateway reuse the TLS connection without extra code.
async function request(cfg, path, opts) {
  assertSafeConfig(cfg);
  return limiterFor(cfg)(async () => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await attemptRequest(cfg, path, opts);
      } catch (e) {
        if (!(e instanceof RetryableError) || attempt >= MAX_RETRIES) throw e;
        await sleep(RETRY_BACKOFF_MS * (attempt + 1));
      }
    }
  });
}

async function attemptRequest(cfg, path, { method = "POST", body, timeoutMs }) {
  let res;
  try {
    res = await fetch(endpoint(cfg, path), {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...authHeaders(cfg) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "manual", // never carry credentials to another host
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (e?.name === "TimeoutError") throw new Error(`Model server unreachable: timed out after ${timeoutMs} ms`);
    throw new RetryableError(`Model server unreachable: ${e.message}`);
  }
  if (res.status >= 300 && res.status < 400) {
    throw new Error(`Model server ${path} redirected (HTTP ${res.status}): a Cloudflare Access login page usually means the service token is missing or not allowed by the Access policy`);
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    throw new Error(`Model server ${path} refused the credentials (HTTP ${res.status}): check ${cfg.keyVariable}${cfg.source === "local" ? " / OLLAMA_CF_ACCESS_*" : ""}`);
  }
  if (RETRYABLE_STATUS.has(res.status)) {
    throw new RetryableError(`Model server ${path} is busy or unavailable (HTTP ${res.status}): ${serverError(data, res.status)}`);
  }
  if (!res.ok || data === null || (cfg.provider === "ollama" && data.error)) {
    throw new Error(`Model server ${path} failed: ${data === null && res.ok ? "response was not JSON" : serverError(data, res.status)}`);
  }
  return data;
}

// ── OpenAI-compatible mapping ────────────────────────────────────────────────

function imageMime(b64) {
  if (b64.startsWith("iVBOR")) return "image/png";
  if (b64.startsWith("UklGR")) return "image/webp";
  return "image/jpeg";
}

/** Ollama messages carry `images: [base64]`; OpenAI wants content parts. */
function toOpenAiMessage({ role, content, images }) {
  if (!Array.isArray(images) || images.length === 0) return { role, content };
  return {
    role,
    content: [
      { type: "text", text: content ?? "" },
      ...images.map((b64) => ({ type: "image_url", image_url: { url: `data:${imageMime(b64)};base64,${b64}` } })),
    ],
  };
}

/** Reasoning models sometimes emit their thinking inline even when asked not to. */
function stripThinking(text) {
  return String(text ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

async function chatOpenAi(cfg, { messages, format, model, maxTokens, temperature, timeoutMs }) {
  const started = Date.now();
  const data = await request(cfg, "/v1/chat/completions", {
    timeoutMs,
    body: {
      model,
      messages: messages.map(toOpenAiMessage),
      stream: false,
      max_tokens: cfg.reasoningEffort ? maxTokens + REASONING_HEADROOM_TOKENS : maxTokens,
      temperature,
      ...(cfg.reasoningEffort ? { reasoning_effort: cfg.reasoningEffort } : {}),
      // vLLM, SGLang and llama.cpp read this to switch Qwen3-style thinking off.
      chat_template_kwargs: { enable_thinking: false },
      ...(format ? { response_format: { type: "json_schema", json_schema: { name: "reply", schema: format } } } : {}),
    },
  });
  return {
    content: stripThinking(data?.choices?.[0]?.message?.content),
    evalCount: data?.usage?.completion_tokens ?? null,
    promptEvalCount: data?.usage?.prompt_tokens ?? null,
    totalMs: Date.now() - started,
  };
}

async function chatOllama(cfg, { messages, format, model, maxTokens, temperature, timeoutMs }) {
  const data = await request(cfg, "/api/chat", {
    timeoutMs,
    body: {
      model,
      messages,
      stream: false,
      think: false,
      keep_alive: cfg.keepAlive,
      ...(format ? { format } : {}),
      options: { temperature, num_predict: maxTokens, num_ctx: NUM_CTX },
    },
  });
  return {
    content: data?.message?.content ?? "",
    evalCount: data.eval_count ?? null,
    promptEvalCount: data.prompt_eval_count ?? null,
    totalMs: data.total_duration ? Math.round(data.total_duration / 1e6) : null,
  };
}

// ── public API ───────────────────────────────────────────────────────────────

const JSON_CLOSERS = ["}", "}}"]; // never close an open string: a cut-off reply is rejected

/**
 * Parse structured output. Constrained decoding occasionally stops (or spins
 * on whitespace until the token limit) right after the last value, leaving
 * only the closing brace missing; that object is complete apart from the
 * brace, so it is repaired. Anything else is rejected (null).
 */
export function parseModelJson(text) {
  const t = String(text ?? "").trim();
  try { return JSON.parse(t); } catch { /* try the repairs below */ }
  for (const tail of JSON_CLOSERS) {
    try { return JSON.parse(t + tail); } catch { /* next */ }
  }
  return null;
}

/**
 * One chat completion. With `format` (a JSON schema) the model is constrained
 * to that shape and the parsed object is returned as `json`.
 */
export async function chat({ messages, format = null, model = null, maxTokens = 220, temperature = 0.2, timeoutMs = null, vision = false }) {
  const cfg = vision ? visionConfig() : ollamaConfig();
  const used = model || cfg.chatModel;
  const args = { messages, format, model: used, maxTokens, temperature, timeoutMs: timeoutMs ?? cfg.timeoutMs };
  const out = cfg.provider === "openai" ? await chatOpenAi(cfg, args) : await chatOllama(cfg, args);
  let json = null;
  if (format) {
    json = parseModelJson(out.content);
    if (json === null) throw new Error("Model returned invalid JSON");
  }
  return { model: used, content: out.content, json, evalCount: out.evalCount, promptEvalCount: out.promptEvalCount, totalMs: out.totalMs };
}

/** Embed one or more texts. Returns one vector per input, in order. */
export async function embed(texts) {
  const cfg = ollamaConfig();
  const input = Array.isArray(texts) ? texts : [texts];
  if (input.length === 0) return [];
  let vectors;
  if (cfg.provider === "openai") {
    const data = await request(cfg, "/v1/embeddings", { timeoutMs: EMBED_TIMEOUT_MS, body: { model: cfg.embedModel, input } });
    vectors = Array.isArray(data.data) ? [...data.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((d) => d.embedding) : null;
  } else {
    const data = await request(cfg, "/api/embed", { timeoutMs: EMBED_TIMEOUT_MS, body: { model: cfg.embedModel, input, keep_alive: cfg.keepAlive } });
    vectors = data.embeddings;
  }
  if (!Array.isArray(vectors) || vectors.length !== input.length) throw new Error("Model server returned the wrong number of embeddings");
  return vectors;
}

export function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i += 1) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Health for the admin panel: is the model server up, and are the configured models served? */
export async function ollamaStatus() {
  const cfg = ollamaConfig();
  const vision = visionConfig();
  const base = {
    source: cfg.source, provider: cfg.provider, chatModel: cfg.chatModel, embedModel: cfg.embedModel, authenticated: hasCredentials(cfg),
    vision: { source: vision.source, model: vision.visionModel },
  };
  try {
    const openai = cfg.provider === "openai";
    const data = await request(cfg, openai ? "/v1/models" : "/api/tags", { method: "GET", timeoutMs: STATUS_TIMEOUT_MS });
    const names = openai ? (data.data ?? []).map((m) => m.id) : (data.models ?? []).map((m) => m.name);
    const has = (m) => names.includes(m) || names.includes(`${m}:latest`);
    return { ...base, reachable: true, chatModelInstalled: has(cfg.chatModel), embedModelInstalled: has(cfg.embedModel), installed: names };
  } catch (e) {
    return { ...base, reachable: false, error: e.message };
  }
}
