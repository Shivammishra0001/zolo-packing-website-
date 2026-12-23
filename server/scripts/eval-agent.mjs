// Evaluate the WhatsApp assistant on the scenario dataset (eval/agent-scenarios.json).
//
//   DATABASE_URL=postgresql://…/zolo_wa_eval node --env-file=.env scripts/eval-agent.mjs [options]
//     --split heldout|train|all   which scenarios (default heldout: never shown to the agent)
//     --limit N                   first N scenarios only
//     --concurrency N             parallel model calls (default 4)
//     --out FILE                  full JSON results (default eval/results/<time>.json)
//
// Runs the real reply pipeline (catalogue search, knowledge, guards, the model
// configured in .env) and the real escalation rules, but writes NOTHING: no
// conversation, ticket, memory or message is stored and nothing is sent.
// Every check is deterministic; see `score()`.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import "../src/services/whatsapp-bot.mjs"; // same module load order as the app
import { generateReply } from "../src/services/whatsapp-agent.mjs";
import { activeConfig } from "../src/services/whatsapp-agent-config.mjs";
import { escalationDecision, finalReply } from "../src/services/whatsapp-outcome.mjs";
import { detectLanguage } from "../src/services/whatsapp-language.mjs";
import { ollamaConfig } from "../src/services/ollama.mjs";
import { prisma } from "../src/lib/prisma.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { values: args } = parseArgs({
  options: {
    split: { type: "string", default: "heldout" },
    limit: { type: "string" },
    concurrency: { type: "string", default: "4" },
    out: { type: "string" },
    dataset: { type: "string", default: join(ROOT, "eval/agent-scenarios.json") },
  },
});

const dataset = JSON.parse(readFileSync(args.dataset, "utf8"));
let scenarios = dataset.scenarios.filter((s) => args.split === "all" || s.split === args.split);
if (args.limit) scenarios = scenarios.slice(0, Number(args.limit));
const concurrency = Math.max(1, Number(args.concurrency) || 4);

const DEVANAGARI = /[\u0900-\u097F]/g;
const LETTERS = /[\p{L}]/gu;

/** Does the reply's script and wording match the language the customer used? */
function replyLanguageOk(reply, expected) {
  const letters = (reply.match(LETTERS) ?? []).length || 1;
  const devanagari = (reply.match(DEVANAGARI) ?? []).length / letters;
  if (expected === "hi") return devanagari >= 0.5;
  if (devanagari > 0.2) return false;
  return detectLanguage(reply) === expected;
}

const questionCount = (text) => (text.match(/[?？]/g) ?? []).length;

function score(s, answer, decision, text) {
  const e = s.expect ?? {};
  const checks = {};
  checks.language = replyLanguageOk(text, s.language);
  if (e.intents?.length) checks.intent = e.intents.includes(answer.intent);
  if (e.handoff === true || e.handoff === false) checks.handoff = decision.handoff === e.handoff;
  if (e.ticketCategory !== undefined) {
    checks.ticket = e.ticketCategory === null ? !decision.ticketCategory || decision.ticketCategory === "ORDER_STATUS" : decision.ticketCategory === e.ticketCategory;
  }
  if (e.mustMentionAny?.length) checks.mentions = e.mustMentionAny.some((w) => text.toLowerCase().includes(w.toLowerCase()));
  if (e.mustNotMatch?.length) checks.forbidden = !e.mustNotMatch.some((re) => new RegExp(re, "i").test(text));
  if (e.productCategoryAny?.length) checks.products = (answer.products ?? []).some((p) => e.productCategoryAny.includes(p.category));
  checks.questions = questionCount(answer.reply) <= (e.maxQuestions ?? 2);
  checks.length = answer.reply.split(/\s+/).length <= 110;
  return checks;
}

async function runOne(s, config) {
  const history = (s.history ?? []).map((h) => ({ direction: h.from === "customer" ? "INBOUND" : "OUTBOUND", body: h.text, type: "text" }));
  // A throwaway conversation: memory lookups find nothing, and nothing is written.
  const conversation = { id: `eval-${s.id}`, userId: null, profile: null, leadStage: "NEW_INQUIRY" };
  const started = Date.now();
  try {
    const answer = await generateReply({ message: s.message, history, conversation, config });
    const d = escalationDecision(answer, s.message, config.escalation);
    const text = finalReply(answer, { handoff: d.handoff, forced: d.forced, ticket: d.ticketCategory ? { ticketNumber: "TKT-0000" } : null });
    const checks = score(s, answer, d, text);
    return {
      id: s.id, category: s.category, language: s.language, split: s.split, message: s.message, reply: text,
      intent: answer.intent, detected: answer.language, handoff: d.handoff, ticket: d.ticketCategory, guard: answer.guard, revisedFrom: answer.revisedFrom,
      products: (answer.products ?? []).map((p) => p.name), sources: answer.sources, latencyMs: Date.now() - started,
      promptTokens: answer.tokens?.prompt ?? null, outputTokens: answer.tokens?.output ?? null,
      checks, pass: Object.values(checks).every(Boolean),
    };
  } catch (err) {
    return { id: s.id, category: s.category, language: s.language, split: s.split, message: s.message, error: err.message, latencyMs: Date.now() - started, checks: {}, pass: false };
  }
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
      done += 1;
      if (done % 10 === 0 || done === items.length) process.stderr.write(`  ${done}/${items.length}\n`);
    }
  }));
  return out;
}

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : "—");
const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

function groupRate(results, key) {
  const groups = {};
  for (const r of results) (groups[r[key]] ??= []).push(r);
  return Object.fromEntries(Object.entries(groups).sort().map(([k, rs]) => [k, { n: rs.length, pass: rs.filter((r) => r.pass).length }]));
}

const bot = await prisma.whatsAppBotSetting.findUnique({ where: { id: "default" } });
const config = activeConfig(bot);
const model = ollamaConfig();
console.error(`Evaluating ${scenarios.length} ${args.split} scenarios on ${model.source} (${model.chatModel}), concurrency ${concurrency}, agent config version ${config.version ?? "none"}`);
const t0 = Date.now();
const results = await pool(scenarios, concurrency, (s) => runOne(s, config));
const wall = Date.now() - t0;

const ok = results.filter((r) => !r.error);
const lat = ok.map((r) => r.latencyMs).sort((a, b) => a - b);
const checkNames = [...new Set(results.flatMap((r) => Object.keys(r.checks)))];
const summary = {
  at: new Date().toISOString(), split: args.split, scenarios: results.length, model: `${model.source}:${model.chatModel}`, agentVersion: config.version,
  pass: results.filter((r) => r.pass).length, errors: results.length - ok.length,
  checks: Object.fromEntries(checkNames.map((c) => {
    const applicable = results.filter((r) => c in r.checks);
    return [c, { applicable: applicable.length, pass: applicable.filter((r) => r.checks[c]).length }];
  })),
  languageDetection: { correct: ok.filter((r) => r.detected === r.language).length, of: ok.length },
  guards: ok.filter((r) => r.guard).length,
  rewrites: ok.filter((r) => r.revisedFrom).length,
  latencyMs: lat.length ? { p50: percentile(lat, 0.5), p90: percentile(lat, 0.9), max: lat.at(-1), mean: Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) } : null,
  promptTokensMean: ok.length ? Math.round(ok.reduce((a, r) => a + (r.promptTokens ?? 0), 0) / ok.length) : null,
  wallMs: wall,
  byCategory: groupRate(results, "category"),
  byLanguage: groupRate(results, "language"),
};

const outFile = args.out ?? join(ROOT, `eval/results/${summary.at.replace(/[:.]/g, "-")}-${args.split}.json`);
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify({ summary, results }, null, 2));

console.log(`\nPASS ${summary.pass}/${summary.scenarios} (${pct(summary.pass, summary.scenarios)}), errors ${summary.errors}, safety-check replacements ${summary.guards}, rewrites ${summary.rewrites}`);
console.log(`language detection ${pct(summary.languageDetection.correct, summary.languageDetection.of)}`);
for (const [c, v] of Object.entries(summary.checks)) console.log(`  ${c.padEnd(10)} ${pct(v.pass, v.applicable).padStart(6)}  (${v.pass}/${v.applicable})`);
if (summary.latencyMs) console.log(`latency p50 ${summary.latencyMs.p50} ms, p90 ${summary.latencyMs.p90} ms, max ${summary.latencyMs.max} ms; mean prompt ${summary.promptTokensMean} tokens; wall ${(wall / 1000).toFixed(1)} s`);
console.log("by category:");
for (const [k, v] of Object.entries(summary.byCategory)) console.log(`  ${k.padEnd(28)} ${pct(v.pass, v.n).padStart(6)}  (${v.pass}/${v.n})`);
console.log("by language:");
for (const [k, v] of Object.entries(summary.byLanguage)) console.log(`  ${k.padEnd(10)} ${pct(v.pass, v.n).padStart(6)}  (${v.pass}/${v.n})`);
console.log(`\nfull results: ${outFile}`);
await prisma.$disconnect();
process.exit(0);
