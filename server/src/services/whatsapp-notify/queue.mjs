// WhatsApp template notification engine.
//
//   business event (post-commit)
//     → queueTemplate({ key, userId, entityType, entityId })
//         gates: channel on · customer consent · phone · test mode ·
//                template APPROVED at Meta + enabled by admin · rate limit
//         values: resolved from the verified record (resolvers.mjs)
//         one NotificationDelivery row, PENDING, unique dedupeKey
//     → worker (processQueue): claims due rows with a lease, re-checks the
//       template and consent, sends, retries transient failures with backoff.
//   Delivery/read webhooks then move the same row forward (applyDeliveryStatus).
//
// Nothing here throws to the caller: a business action never fails because a
// WhatsApp message could not be queued.

import { prisma } from "../../lib/prisma.mjs";
import { getBotSettings } from "../whatsapp-bot.mjs";
import { deliverWhatsAppMessage, toWhatsAppNumber } from "../whatsapp.mjs";
import { getNotificationSettings, isWhatsAppConfigured } from "../settings.mjs";
import { renderPreview, sendPayload } from "../whatsapp-templates/payload.mjs";
import { READY, templateByKey, templateByName } from "../whatsapp-templates/registry/index.mjs";
import { categoryIsMarketing, sendableLanguage } from "../whatsapp-templates/store.mjs";
import { NOTIFICATION_EVENTS, defaultChannels } from "../notification-service.mjs";
import { NotSendable, RESOLVERS } from "./resolvers.mjs";

export const MAX_PER_RECIPIENT_PER_HOUR = 10;
export const MAX_ATTEMPTS = 4;
/** Wait before the 2nd, 3rd and 4th attempt (each attempt already retries quickly in-process). */
export const BACKOFF_MS = [30_000, 120_000, 600_000];
// One job is claimed at a time, so the lease only has to outlive one send
// (worst case ≈ 3 tries × 10 s timeout + 2 s backoff) — never a whole batch.
const LEASE_MS = 120_000;
const BATCH_SIZE = 10;
const EVENT_KEYS = new Set(NOTIFICATION_EVENTS.map((e) => e.key));
const WORKER_INTERVAL_MS = 5_000;
const HOUR_MS = 3_600_000;

const skipped = (reason) => ({ status: "SKIPPED", reason });

async function recordSkip({ t, userId, to, entityType, entityId, reason }) {
  try {
    await prisma.notificationDelivery.create({
      data: { channel: "whatsapp", provider: "none", recipient: to || "unconfigured", messageType: t.event.key ?? t.key, templateName: t.name, entityType, entityId, userId, status: "SKIPPED", error: reason },
    });
  } catch (e) {
    console.error(`[whatsapp-notify] could not record skip for ${t.name}:`, e.message);
  }
  return skipped(reason);
}

/** Hindi when the customer last chatted with us in Hindi; English otherwise. */
async function preferredLanguage(user) {
  const last = await prisma.whatsAppMessage.findFirst({
    where: { sender: "BOT", language: { not: null }, conversation: { userId: user.id } },
    orderBy: { createdAt: "desc" },
    select: { language: true },
  });
  return last?.language === "hi" ? "hi" : "en";
}

/**
 * Why this customer must not receive this template, or null. Marketing opt-in
 * is required when the registry says so OR when Meta filed the template as
 * MARKETING — Meta may recategorise a template we submitted as UTILITY.
 */
async function consentProblem(user, t) {
  const prefs = user.preferences && typeof user.preferences === "object" ? user.preferences : {};
  if (prefs.whatsapp === false) return "Customer opted out of WhatsApp";
  if (user.marketingConsentAt) return null;
  if (t.requiresMarketingConsent || (await categoryIsMarketing(t.name))) return "No marketing opt-in recorded";
  return null;
}

/** Admin switches: the channel itself, and WhatsApp for this template's event in Settings. */
function channelProblem(settings, t) {
  if (!settings.whatsappEnabled || !isWhatsAppConfigured(settings)) return "WhatsApp channel disabled or not configured";
  const event = t.event?.key;
  if (event && EVENT_KEYS.has(event)) {
    const channels = { ...defaultChannels(event), ...(settings.eventMatrix?.[event] ?? {}) };
    if (channels.whatsapp === false) return "WhatsApp turned off for this event in Settings";
  }
  return null;
}

const testModeProblem = (bot, to) => (bot.testMode && !bot.testNumbers.includes(to) ? "Test mode: recipient is not an approved test number" : null);

async function overRateLimit(to, now) {
  const recent = await prisma.notificationDelivery.count({
    where: { channel: "whatsapp", recipient: to, templateName: { not: null }, status: { not: "SKIPPED" }, createdAt: { gte: new Date(now - HOUR_MS) } },
  });
  return recent >= MAX_PER_RECIPIENT_PER_HOUR;
}

/** One message per template, record and recipient. A suffix marks a genuinely new fact (e.g. a rescheduled pickup date). */
export const dedupeKeyFor = (t, { entityType, entityId, userId, dedupeSuffix = null }) =>
  `${t.name}:${entityType}:${entityId}:${userId}${dedupeSuffix ? `:${dedupeSuffix}` : ""}`;

/**
 * Queues one template notification for a business event. Returns
 * { status: "QUEUED"|"DUPLICATE"|"SKIPPED", reason?, deliveryId? }. Never throws.
 */
export async function queueTemplate({ key, userId, entityType, entityId, dedupeSuffix = null }) {
  const t = templateByKey(key);
  if (!t || t.status !== READY || !RESOLVERS[key]) return skipped(`No ready template "${key}"`);
  try {
    const settings = await getNotificationSettings();
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, phone: true, isActive: true, preferences: true, marketingConsentAt: true } });
    if (!user?.isActive) return skipped("Recipient not found or inactive");
    const to = toWhatsAppNumber(user.phone);
    const ctx = { t, userId, to, entityType, entityId };

    const blocked = channelProblem(settings, t) ?? (await consentProblem(user, t)) ?? (to ? null : "No phone number on the account") ?? testModeProblem(await getBotSettings(), to);
    if (blocked) return recordSkip({ ...ctx, reason: blocked });
    const language = await sendableLanguage(t.name, await preferredLanguage(user));
    if (!language) return recordSkip({ ...ctx, reason: "Template not approved by Meta or not enabled by admin" });
    const values = await RESOLVERS[key]({ entityId, userId });
    if (await overRateLimit(to, Date.now())) return recordSkip({ ...ctx, reason: `Rate limit: ${MAX_PER_RECIPIENT_PER_HOUR} template messages per hour` });

    const preview = renderPreview(t, language, values);
    const row = await prisma.notificationDelivery.create({
      data: {
        channel: "whatsapp", provider: settings.whatsapp.provider, recipient: to, messageType: t.event.key, templateName: t.name, language,
        payload: values, dedupeKey: dedupeKeyFor(t, { entityType, entityId, userId, dedupeSuffix }), entityType, entityId, userId,
        subject: preview.header, body: preview.body, status: "PENDING", nextAttemptAt: new Date(),
      },
    });
    setImmediate(() => processQueue().catch((e) => console.error("[whatsapp-notify] worker:", e.message)));
    return { status: "QUEUED", deliveryId: row.id };
  } catch (e) {
    if (e instanceof NotSendable) {
      console.warn(`[whatsapp-notify] ${t.name} not sent for ${entityType} ${entityId}: ${e.message}`);
      return recordSkip({ t, userId, to: null, entityType, entityId, reason: `Record check failed: ${e.message}` });
    }
    if (e?.code === "P2002") return { status: "DUPLICATE" };
    console.error(`[whatsapp-notify] queue ${t.name} failed:`, e.message);
    return skipped(e.message);
  }
}

/** Seller events go to the seller organisation's owner (one contact per business). */
export async function queueSellerTemplate({ key, supplierProfileId, entityType, entityId }) {
  try {
    const profile = await prisma.supplierProfile.findUnique({ where: { id: supplierProfileId }, select: { organizationId: true } });
    const owner = profile && (await prisma.organizationMember.findFirst({ where: { organizationId: profile.organizationId, memberRole: "owner" }, select: { userId: true } }));
    if (!owner) return skipped("Seller has no owner account");
    return queueTemplate({ key, userId: owner.userId, entityType, entityId });
  } catch (e) {
    console.error(`[whatsapp-notify] seller template ${key} failed:`, e.message);
    return skipped(e.message);
  }
}

/**
 * Claims due jobs with a lease so two workers (or two processes) never send
 * the same row. Times are computed in SQL as UTC: Prisma stores DateTime in
 * these `timestamp` (no time zone) columns as UTC, and a JS Date bound into
 * raw SQL would be shifted by the session time zone (IST on a dev machine).
 */
async function claimDueJobs() {
  return prisma.$queryRaw`
    UPDATE "NotificationDelivery"
    SET "nextAttemptAt" = (NOW() AT TIME ZONE 'UTC') + make_interval(secs => ${LEASE_MS / 1000}),
        "attempts" = "attempts" + 1,
        "updatedAt" = (NOW() AT TIME ZONE 'UTC')
    WHERE "id" IN (
      SELECT "id" FROM "NotificationDelivery"
      WHERE "status" = 'PENDING' AND "templateName" IS NOT NULL AND "attempts" < ${MAX_ATTEMPTS}
        AND "nextAttemptAt" <= (NOW() AT TIME ZONE 'UTC')
      ORDER BY "createdAt" LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING "id", "recipient", "templateName", "language", "payload", "attempts", "userId", "entityType", "entityId"`;
}

/**
 * A job whose last attempt's lease ran out without a recorded outcome (the
 * process died mid-send, or the result could not be saved). It may or may not
 * have reached the customer, so it is never sent again automatically.
 */
async function abandonStuckJobs() {
  return prisma.$executeRaw`
    UPDATE "NotificationDelivery"
    SET "status" = 'FAILED', "failedAt" = (NOW() AT TIME ZONE 'UTC'), "nextAttemptAt" = NULL,
        "error" = 'Outcome unknown after the last attempt — check the customer''s chat before retrying',
        "updatedAt" = (NOW() AT TIME ZONE 'UTC')
    WHERE "status" = 'PENDING' AND "templateName" IS NOT NULL AND "attempts" >= ${MAX_ATTEMPTS}
      AND "nextAttemptAt" <= (NOW() AT TIME ZONE 'UTC')`;
}

/**
 * Writes a job's outcome only while this worker still holds it: if the lease
 * expired and another worker re-claimed the row, `attempts` has moved on and
 * this update matches nothing.
 */
const settle = (job, data) =>
  prisma.notificationDelivery.updateMany({ where: { id: job.id, status: "PENDING", attempts: job.attempts }, data });

const failJob = (job, error) => settle(job, { status: "FAILED", error: String(error).slice(0, 500), failedAt: new Date(), nextAttemptAt: null });

/** The message is no longer appropriate (not an error, so nothing to retry). */
const skipJob = (job, reason) => settle(job, { status: "SKIPPED", error: String(reason).slice(0, 500), nextAttemptAt: null });

async function sendJob(job) {
  const t = templateByName(job.templateName);
  if (!t) return failJob(job, "Template no longer in the registry");
  // Re-check everything at send time: a retry can go out minutes after it was
  // queued, and the admin, the customer or the record may have changed since.
  if ((await sendableLanguage(t.name, job.language)) !== job.language) return skipJob(job, "Template no longer approved or enabled");
  const [settings, bot] = await Promise.all([getNotificationSettings(), getBotSettings()]);
  const user = job.userId ? await prisma.user.findUnique({ where: { id: job.userId }, select: { preferences: true, marketingConsentAt: true } }) : null;
  const blocked = user ? channelProblem(settings, t) ?? (await consentProblem(user, t)) ?? testModeProblem(bot, job.recipient) : "Recipient account removed";
  if (blocked) return skipJob(job, blocked);

  let values;
  try {
    // Fresh values from the record as it is now: a stale "confirmed" must not
    // follow a "cancelled", nor an old pickup date a newer one.
    values = await RESOLVERS[t.key]({ entityId: job.entityId, userId: job.userId });
  } catch (e) {
    if (e instanceof NotSendable) return skipJob(job, `No longer true: ${e.message}`);
    throw e;
  }

  let message;
  try {
    message = sendPayload(t, job.language, job.recipient, values);
  } catch (e) {
    return failJob(job, e.message);
  }
  const result = await deliverWhatsAppMessage(message);
  if (result.status === "SENT") {
    await settle(job, { status: "SENT", payload: values, providerMessageId: result.providerMessageId, sentAt: new Date(), error: null, nextAttemptAt: null });
    return;
  }
  const retry = result.status === "FAILED" && result.retryable && job.attempts < MAX_ATTEMPTS;
  if (retry) {
    await settle(job, { error: result.error, nextAttemptAt: new Date(Date.now() + BACKOFF_MS[job.attempts - 1]) });
    return;
  }
  await failJob(job, result.error ?? result.status);
}

let running = false;

/** Sends every due job. Safe to call often; overlapping calls in one process are collapsed. */
export async function processQueue() {
  if (running) return { processed: 0 };
  running = true;
  let processed = 0;
  try {
    await abandonStuckJobs();
    // Bounded per run so one tick cannot monopolise the event loop; the next
    // tick (or the next queueTemplate) carries on.
    while (processed < BATCH_SIZE) {
      const [job] = await claimDueJobs();
      if (!job) break;
      try {
        await sendJob(job);
      } catch (e) {
        console.error(`[whatsapp-notify] job ${job.id} errored:`, e.message);
      }
      processed += 1;
    }
  } finally {
    running = false;
  }
  return { processed };
}

let timer = null;

/** Starts the background worker (idempotent). Also picks up jobs left by a restart. */
export function startNotificationWorker() {
  if (timer) return;
  timer = setInterval(() => processQueue().catch((e) => console.error("[whatsapp-notify] worker:", e.message)), WORKER_INTERVAL_MS);
  timer.unref();
}

export function stopNotificationWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Admin action: put a FAILED template message back in the queue. */
export async function retryDelivery(id) {
  const row = await prisma.notificationDelivery.findUnique({ where: { id } });
  if (!row || !row.templateName) return null;
  if (row.status !== "FAILED") return row;
  const updated = await prisma.notificationDelivery.update({ where: { id }, data: { status: "PENDING", attempts: 0, error: null, failedAt: null, nextAttemptAt: new Date() } });
  setImmediate(() => processQueue().catch(() => {}));
  return updated;
}

const STATUS_RANK = { PENDING: 0, SENT: 1, DELIVERED: 2, READ: 3 };

/** Delivery/read/failed webhook for a template message. Status only moves forward. */
export async function applyDeliveryStatus({ providerMessageId, status, error = null, at = new Date() }) {
  if (!providerMessageId) return 0;
  const next = { sent: "SENT", delivered: "DELIVERED", read: "READ", failed: "FAILED" }[status];
  if (!next) return 0;
  const rows = await prisma.notificationDelivery.findMany({ where: { providerMessageId, channel: "whatsapp" }, select: { id: true, status: true } });
  let changed = 0;
  for (const r of rows) {
    const forward = next === "FAILED" ? r.status !== "FAILED" : (STATUS_RANK[next] ?? -1) > (STATUS_RANK[r.status] ?? 99);
    if (!forward) continue;
    const data = next === "DELIVERED" ? { status: next, deliveredAt: at } : next === "READ" ? { status: next, readAt: at } : next === "FAILED" ? { status: next, failedAt: at, error } : { status: next };
    await prisma.notificationDelivery.update({ where: { id: r.id }, data });
    changed += 1;
  }
  return changed;
}
