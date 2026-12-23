// Background photo analysis. One quote at a time (the CPU model serves one
// request at a time anyway), claimed with a lease so a crash mid-analysis is
// retried, and given up on after MAX_ATTEMPTS with a hand-off to the team.
import { prisma } from "../../lib/prisma.mjs";
import { readPrivate } from "../../lib/storage.mjs";
import { recordEvent, notifyRoles } from "../events.mjs";
import { visionConfig } from "../ollama.mjs";
import { analyseImage } from "./vision.mjs";
import { estimateWeight, parseCustomerNumbers, matchRule, quoteAmounts } from "./estimate.mjs";
import * as msg from "./messages.mjs";

const MAX_ATTEMPTS = 3;
export const MAX_PHOTOS_PER_QUOTE = 5;
const RETRY_BACKOFF_MS = 2 * 60_000; // × attempt number: a short Ollama outage must not burn all attempts at once
const WORKER_INTERVAL_MS = 15_000;
const LEASE_MARGIN_MS = 60_000;
const ACTIVE = ["ANALYSING", "NEEDS_INFO", "QUOTED", "AWAITING_LOCATION", "AWAITING_ADDRESS", "AWAITING_SLOT"];

// Set by flow.mjs at startup (avoids a circular import with the bot).
let sendToConversation = null;
export const setSender = (fn) => { sendToConversation = fn; };

const PILE_ORDER = ["unclear", "handful", "small_bag", "waist_high_pile", "large_pile"];
const CONDITION_ORDER = ["dry_clean", "unclear", "mixed_with_non_paper", "dirty_or_greasy", "wet"];
const CONFIDENCE_ORDER = ["low", "medium", "high"];
const maxBy = (list, order, key) => list.reduce((best, o) => (order.indexOf(o[key]) > order.indexOf(best) ? o[key] : best), order[0]);

/**
 * Several photos of the SAME pile from different angles must not be added up,
 * so counts and pile size take the largest single view, and condition the worst.
 */
export function combineObservations(list) {
  const waste = list.filter((o) => o.is_waste_paper && !["other", "unclear"].includes(o.material));
  if (!waste.length) return list.find((o) => o.material === "unclear") ?? list[0] ?? null;
  const tally = waste.reduce((m, o) => m.set(o.material, (m.get(o.material) ?? 0) + 1), new Map());
  const material = [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const same = waste.filter((o) => o.material === material);
  return {
    ...same[0],
    material,
    item_count_min: Math.max(...same.map((o) => o.item_count_min)),
    item_count_max: Math.max(...same.map((o) => o.item_count_max)),
    pile_size: maxBy(same, PILE_ORDER, "pile_size"),
    condition: maxBy(same, CONDITION_ORDER, "condition"),
    confidence: maxBy(same, CONFIDENCE_ORDER, "confidence"),
    non_paper_items: [...new Set(same.flatMap((o) => o.non_paper_items))].slice(0, 8),
    reference_objects: [...new Set(same.flatMap((o) => o.reference_objects))].slice(0, 8),
  };
}

const LABEL = { cardboard: "Cardboard", newspaper: "Newspaper", office_paper: "Office paper", mixed_paper: "Mixed paper" };

/**
 * Decide what to tell the customer from the analysed photos + typed numbers.
 * Pure apart from the rules lookup; returns the update and the message to send.
 */
export async function evaluate(quote, combined) {
  const rules = await prisma.recyclingRule.findMany({ where: { isActive: true, archivedAt: null } });
  const accepted = [...new Set(rules.filter((r) => ["kg", "g"].includes(r.unit)).map((r) => r.material))];
  if (!combined || !combined.is_waste_paper || combined.material === "other") {
    return { data: { status: "REJECTED", closedReason: "not_waste_paper" }, send: { body: msg.rejectText(combined ?? { material: "other" }, accepted) } };
  }
  if (combined.material === "unclear") {
    const q = { ...quote, analysis: { material: "waste" } };
    return { data: { status: "NEEDS_INFO" }, send: { body: "Asked for a clearer photo", payload: msg.needInfoMessage(q, "The photo is not clear enough to tell the material. Please send a clearer photo in good light.") } };
  }
  const rule = matchRule(combined.material, rules);
  if (!rule) {
    return { data: { status: "REJECTED", closedReason: "no_active_rate" }, send: { body: msg.noRateText(LABEL[combined.material] ?? combined.material) }, notifyTeam: `No active rate for ${combined.material}` };
  }
  const estimate = estimateWeight(combined, parseCustomerNumbers(quote.customerNotes));
  const ruleData = { material: rule.material, ruleId: rule.id, unit: rule.unit, creditsPerUnitX100: rule.creditsPerUnitX100, payoutPerUnitMinor: rule.payoutPerUnitMinor };
  if (!estimate.sufficient) {
    return { data: { status: "NEEDS_INFO", ...ruleData, limitations: estimate.limitations }, send: { body: `Asked for more information: ${estimate.missing}`, payload: msg.needInfoMessage({ ...quote, analysis: combined }, estimate.missing) } };
  }
  const amounts = quoteAmounts(rule, estimate.minGrams, estimate.maxGrams);
  const quoted = { ...quote, ...ruleData, ...amounts, estimatedMinGrams: estimate.minGrams, estimatedMaxGrams: estimate.maxGrams, limitations: estimate.limitations };
  return {
    data: { status: "QUOTED", ...ruleData, ...amounts, estimatedMinGrams: estimate.minGrams, estimatedMaxGrams: estimate.maxGrams, limitations: estimate.limitations },
    send: { body: msg.quoteSummaryText(quoted), payload: msg.quoteMessage(quoted) },
    basis: estimate.basis,
  };
}

async function claimNext() {
  const { visionTimeoutMs } = visionConfig();
  // Long enough for the worst case (every photo times out), so a slow quote is never claimed twice.
  const leaseMs = visionTimeoutMs * MAX_PHOTOS_PER_QUOTE + LEASE_MARGIN_MS;
  const rows = await prisma.$queryRaw`
    UPDATE "WasteQuote" SET "analysisAttempts" = "analysisAttempts" + 1,
      "analysisLeaseUntil" = (NOW() AT TIME ZONE 'UTC') + (${leaseMs}::int * INTERVAL '1 millisecond')
    WHERE "id" = (
      SELECT "id" FROM "WasteQuote"
      WHERE "status" = 'ANALYSING' AND "analysisAttempts" < ${MAX_ATTEMPTS}
        AND ("analysisLeaseUntil" IS NULL OR "analysisLeaseUntil" < (NOW() AT TIME ZONE 'UTC'))
      ORDER BY "updatedAt" ASC LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING "id"`;
  return rows[0]?.id ? prisma.wasteQuote.findUnique({ where: { id: rows[0].id } }) : null;
}

/** Quotes stuck after the last attempt: tell the customer a person will look. */
async function abandonStuck() {
  const stuck = await prisma.$queryRaw`
    SELECT "id" FROM "WasteQuote" WHERE "status" = 'ANALYSING' AND "analysisAttempts" >= ${MAX_ATTEMPTS}
      AND ("analysisLeaseUntil" IS NULL OR "analysisLeaseUntil" < (NOW() AT TIME ZONE 'UTC'))`;
  for (const { id } of stuck) {
    const q = await prisma.wasteQuote.update({ where: { id }, data: { status: "NEEDS_INFO", closedReason: "analysis_failed" } });
    await deliver(q, { body: msg.analysisFailedText() }, { handoff: true });
  }
}

async function expireOld() {
  await prisma.wasteQuote.updateMany({ where: { status: { in: ACTIVE }, expiresAt: { lt: new Date() } }, data: { status: "EXPIRED" } });
}

async function deliver(quote, send, { handoff = false, startedAt = null } = {}) {
  const conversation = await prisma.whatsAppConversation.findUnique({ where: { id: quote.conversationId } });
  if (!conversation || !sendToConversation) return null;
  const meta = { intent: "waste_pickup", ...(startedAt ? { latencyMs: Date.now() - startedAt } : {}) };
  return sendToConversation(conversation, { ...send, meta, handoff, preview: `Waste quote ${quote.quoteNumber}` });
}

/** Analyse every photo of a quote not analysed yet, then evaluate and reply. */
export async function analyseQuote(quote) {
  const startedAt = Date.now();
  const photos = Array.isArray(quote.photos) ? quote.photos : [];
  const done = new Map((quote.analysis?.photos ?? []).map((p) => [p.storageKey, p]));
  for (const p of photos) {
    if (done.has(p.storageKey)) continue;
    const buffer = await readPrivate(p.storageKey);
    if (!buffer) { done.set(p.storageKey, { storageKey: p.storageKey, error: "missing from storage" }); continue; }
    const r = await analyseImage(buffer, { caption: p.caption });
    done.set(p.storageKey, { storageKey: p.storageKey, observations: r.observations, model: r.model, ms: r.ms });
  }
  const perPhoto = [...done.values()];
  const readable = perPhoto.filter((p) => p.observations).map((p) => p.observations);
  // Unreadable files (e.g. storage lost) say nothing about the waste: retry, then hand to a person.
  if (!readable.length) throw new Error("no readable photos for this quote");
  const combined = combineObservations(readable);
  const analysisMs = perPhoto.reduce((t, p) => t + (p.ms ?? 0), 0);
  // The customer may have added photos or numbers while the model was running.
  // Keep the per-photo work and analyse again rather than quote from stale input.
  const latest = await prisma.wasteQuote.findUnique({ where: { id: quote.id }, select: { status: true, updatedAt: true } });
  if (latest?.status === "ANALYSING" && latest.updatedAt.getTime() !== quote.updatedAt.getTime()) {
    await prisma.wasteQuote.updateMany({ where: { id: quote.id, status: "ANALYSING" }, data: { analysis: { photos: perPhoto }, analysisLeaseUntil: null, analysisAttempts: { decrement: 1 } } });
    return { skipped: "quote changed during analysis; re-queued" };
  }
  const decision = await evaluate(quote, combined);
  // Only write if nobody cancelled or changed the quote meanwhile.
  const { count } = await prisma.wasteQuote.updateMany({
    where: { id: quote.id, status: "ANALYSING", updatedAt: quote.updatedAt },
    data: { ...decision.data, analysis: { photos: perPhoto, combined, basis: decision.basis ?? null }, analysisModel: perPhoto.find((p) => p.model)?.model ?? null, analysisMs, analysisLeaseUntil: null },
  });
  if (!count) {
    await prisma.wasteQuote.updateMany({ where: { id: quote.id, status: "ANALYSING" }, data: { analysis: { photos: perPhoto }, analysisLeaseUntil: null, analysisAttempts: { decrement: 1 } } });
    return { skipped: "quote changed during analysis" };
  }
  const fresh = await prisma.wasteQuote.findUnique({ where: { id: quote.id } });
  await deliver(fresh, decision.send, { startedAt });
  if (decision.notifyTeam) {
    await notifyRoles(["admin", "operations_admin"], { type: "recycling.no_rate", title: "WhatsApp waste with no active rate", body: `${fresh.quoteNumber}: ${decision.notifyTeam}`, entityType: "WasteQuote", entityId: fresh.id });
  }
  await recordEvent({ eventType: "waste_quote.analysed", entityType: "WasteQuote", entityId: fresh.id, metadata: { status: fresh.status, analysisMs, photos: perPhoto.length, basis: decision.basis ?? null } });
  return { status: fresh.status, analysisMs };
}

let running = false;
/** One pass: expire, give up on stuck quotes, analyse due quotes one by one. Never throws. */
export async function processAnalysisQueue() {
  if (running) return { busy: true };
  running = true;
  let processed = 0;
  try {
    await expireOld();
    await abandonStuck();
    for (let q = await claimNext(); q; q = await claimNext()) {
      try {
        await analyseQuote(q);
      } catch (e) {
        console.error(`[waste] analysis of ${q.quoteNumber} failed (attempt ${q.analysisAttempts}):`, e.message);
        await prisma.wasteQuote.updateMany({ where: { id: q.id, status: "ANALYSING" }, data: { analysisLeaseUntil: new Date(Date.now() + RETRY_BACKOFF_MS * q.analysisAttempts) } });
      }
      processed += 1;
    }
  } catch (e) {
    console.error("[waste] analysis worker:", e.message);
  } finally {
    running = false;
  }
  return { processed };
}

let timer = null;
export function startWasteWorker() {
  if (timer) return;
  timer = setInterval(() => void processAnalysisQueue(), WORKER_INTERVAL_MS);
  timer.unref?.();
}
export function stopWasteWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}
export const kickWasteWorker = () => setImmediate(() => void processAnalysisQueue());
