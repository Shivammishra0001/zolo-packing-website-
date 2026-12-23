// WhatsApp assistant — conversations and messages behind the Kapso webhook.
//
// Flow: the webhook route verifies the signature, then calls
// recordInboundMessage() synchronously (so a stored message is never lost and
// a retried delivery is recognised by its wamid), answers 200, and only then
// runs replyToInbound() in the background.
//
// Invariants:
//   - One stored row per provider message id (wamid UNIQUE). A webhook retry or
//     a batched duplicate is a no-op and is never answered twice.
//   - The assistant replies only when: the bot is enabled, the conversation is
//     in BOT mode, the message came to OUR configured business number, the
//     per-conversation rate cap is not hit, and — in test mode — the sender is
//     on the admin's test-number list. Each refusal is a logged reason.
//   - Nothing invented: replies come from whatsapp-agent.mjs, which answers
//     only from live data and rejects ungrounded prices/order numbers. If the
//     AI is unavailable the customer gets a fixed acknowledgement instead.
//   - A reply the assistant cannot handle hands the conversation to HUMAN mode
//     and notifies the admins in-app.
//   - Free-form messages are only allowed inside the 24-hour window after the
//     customer's last message; an agent send outside it is refused, not faked.
import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";
import { prisma } from "../lib/prisma.mjs";
import { conflict, notFound } from "../lib/http.mjs";
import { recordEvent, notifyRoles } from "./events.mjs";
import { getNotificationSettings, isWhatsAppConfigured } from "./settings.mjs";
import { deliverWhatsAppMessage, deliverWhatsAppText, showTyping, toWhatsAppNumber } from "./whatsapp.mjs";
import { generateReply, REWRITTEN_PREFIX } from "./whatsapp-agent.mjs";
import { warmProductVectors } from "./whatsapp-context.mjs";
import { chat, ollamaStatus } from "./ollama.mjs";
import { HANDOFF_CONFIRMATION, OPT_OUT_CONFIRMATION, applyOptOut, inboundIntent } from "./whatsapp-notify/inbound.mjs";
import { configureWasteFlow, handleWasteTurn } from "./waste-pickup/flow.mjs";
import { assistantMessages, handleSalesTurn } from "./whatsapp-sales.mjs";
import { activeConfig } from "./whatsapp-agent-config.mjs";
import { escalate, finalReply, recordTurn } from "./whatsapp-outcome.mjs";
import { forgetPhone } from "./whatsapp-memory.mjs";
import { LEAD_STAGES, syncStagesFromRfqs } from "./whatsapp-leads.mjs";

export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** True while free-form messages are allowed: within 24 h of the customer's last message. */
export const windowIsOpen = (lastInboundAt, now = Date.now()) => Boolean(lastInboundAt && now - new Date(lastInboundAt).getTime() <= SERVICE_WINDOW_MS);
const RATE_WINDOW_MS = 60_000;
const MAX_BOT_REPLIES_PER_WINDOW = 6;
// Waste-pickup messages answer explicit taps one-for-one (photo, buttons,
// location, address, slot), so they have their own, higher ceiling.
const MAX_FLOW_REPLIES_PER_WINDOW = 20;
const FLOW_INTENT = "waste_pickup";
const MAX_BODY = 4096;
// A chat handed to a person returns to the assistant when staff have done
// nothing with it for this long, so a customer is never left unanswered for
// good after a "Talk to sales" tap nobody picked up.
export const HUMAN_IDLE_HANDBACK_HOURS = 24;
const HOUR_MS = 3_600_000;
// Audit events that mean a person (or the handoff itself) touched the chat.
const STAFF_ACTIVITY_EVENTS = ["whatsapp.handoff", "whatsapp.conversation_mode", "whatsapp.agent_message"];
const STATUS_RANK = { sending: 0, sent: 1, delivered: 2, read: 3 };

export const ACKNOWLEDGEMENT =
  "Namaste! Thank you for messaging Zolo Packaging. We have received your message and our team will reply shortly.\n\n" +
  "नमस्ते! Zolo Packaging को message करने के लिए धन्यवाद। आपका message हमें मिल गया है, हमारी team जल्द ही जवाब देगी।";

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getBotSettings() {
  return prisma.whatsAppBotSetting.upsert({ where: { id: "default" }, update: {}, create: { id: "default" } });
}

/** Is the 24-hour window open for this WhatsApp number (digits, e.g. 9199…)? */
export async function serviceWindowOpen(phone) {
  if (!phone) return false;
  const latest = await prisma.whatsAppConversation.findFirst({ where: { phone }, orderBy: { lastInboundAt: "desc" }, select: { lastInboundAt: true } });
  return windowIsOpen(latest?.lastInboundAt);
}

/** Digits with country code; a bare 10-digit number is taken as Indian. */
const waNumber = z
  .string()
  .transform((v) => toWhatsAppNumber(v))
  .refine((v) => /^\d{11,15}$/.test(v), "Enter a WhatsApp number with country code, e.g. 919812345678");

const botSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  testMode: z.boolean().optional(),
  testNumbers: z.array(waNumber).max(20).optional(),
});
// Instructions, sales policy and escalation rules are published as versions
// (whatsapp-agent-config.mjs), not edited here.

export async function updateBotSettings(adminId, input) {
  const p = botSettingsSchema.parse(input ?? {});
  const data = {
    ...(p.enabled !== undefined ? { enabled: p.enabled } : {}),
    ...(p.testMode !== undefined ? { testMode: p.testMode } : {}),
    ...(p.testNumbers ? { testNumbers: [...new Set(p.testNumbers)] } : {}),
    updatedById: adminId,
  };
  const row = await prisma.whatsAppBotSetting.upsert({ where: { id: "default" }, update: data, create: { id: "default", ...data } });
  await recordEvent({
    eventType: "whatsapp.bot.settings_updated", actorId: adminId, entityType: "WhatsAppBotSetting", entityId: "default",
    metadata: { enabled: row.enabled, testMode: row.testMode, testNumberCount: row.testNumbers.length },
  });
  return row;
}

/** Admin status panel: bot switches plus whether the transport is wired up. Never returns secrets. */
export async function getBotStatus() {
  const [bot, s] = await Promise.all([getBotSettings(), getNotificationSettings()]);
  return {
    ...bot,
    provider: s.whatsapp.provider || null,
    providerConfigured: isWhatsAppConfigured(s),
    businessPhoneNumberId: s.whatsapp.phoneNumberId || null,
    webhookSecretSet: Boolean(String(process.env.KAPSO_WEBHOOK_SECRET || "").trim()),
    ai: await ollamaStatus(),
  };
}

// ---------------------------------------------------------------------------
// Inbound
// ---------------------------------------------------------------------------

/** A customer account owns this number only for Indian numbers (User.phone = last 10 digits). */
async function matchUserId(phone) {
  if (!/^91\d{10}$/.test(phone)) return null;
  const user = await prisma.user.findUnique({ where: { phone: phone.slice(2) }, select: { id: true } });
  return user?.id ?? null;
}

const isUniqueViolation = (e) => e?.code === "P2002";

/**
 * Store one `whatsapp.message.received` event. Returns
 * { duplicate: true } when the wamid was already stored, otherwise the stored
 * message with its conversation, or { ignored } for an event it cannot use
 * (a retry would not fix a malformed event, so it is not an error).
 */
export async function recordInboundMessage(event) {
  const message = event?.message;
  const wamid = typeof message?.id === "string" ? message.id : "";
  const phoneNumberId = String(event?.phone_number_id ?? event?.conversation?.phone_number_id ?? "");
  const phone = toWhatsAppNumber(event?.conversation?.phone_number ?? message?.from ?? "");
  if (!wamid || !phoneNumberId || !phone) {
    console.warn("[WhatsApp bot] ignored message.received without message id, phone_number_id or sender");
    return { ignored: "malformed event" };
  }
  if (message?.kapso?.direction === "outbound") return { ignored: "outbound echo" };

  const existing = await prisma.whatsAppMessage.findUnique({ where: { wamid }, select: { id: true } });
  if (existing) return { duplicate: true };

  const now = new Date();
  const contactName = event?.conversation?.kapso?.contact_name ? String(event.conversation.kapso.contact_name).slice(0, 120) : null;
  const kapsoConversationId = event?.conversation?.id ? String(event.conversation.id).slice(0, 120) : null;
  const conversation = await prisma.whatsAppConversation.upsert({
    where: { phoneNumberId_phone: { phoneNumberId, phone } },
    update: { lastInboundAt: now, ...(contactName ? { contactName } : {}), ...(kapsoConversationId ? { kapsoConversationId } : {}) },
    create: { phoneNumberId, phone, contactName, kapsoConversationId, lastInboundAt: now, userId: await matchUserId(phone) },
  });

  // Template quick replies arrive as `button`; interactive replies as `interactive`.
  const body = message?.text?.body ?? message?.button?.text ?? message?.interactive?.button_reply?.title ?? message?.interactive?.list_reply?.title ?? message?.image?.caption ?? message?.kapso?.transcript?.text ?? message?.kapso?.content ?? null;
  const type = String(message?.type || "unknown").slice(0, 40);
  // Consent first, and before the message row is committed: if the opt-out
  // fails, the webhook errors and Kapso's retry runs it again instead of
  // stopping at the duplicate check. Honoured whether or not the assistant is on.
  if (inboundIntent({ type, body }) === "opt_out") {
    await applyOptOut(phone);
    await forgetPhone(phone);
  }
  try {
    const stored = await prisma.whatsAppMessage.create({
      data: {
        conversationId: conversation.id,
        direction: "INBOUND",
        sender: "CUSTOMER",
        wamid,
        type,
        body: body == null ? null : String(body).slice(0, MAX_BODY),
        status: "received",
        raw: message,
      },
    });
    return { message: stored, conversation };
  } catch (e) {
    // Two concurrent deliveries of the same event: the loser is a duplicate.
    if (isUniqueViolation(e)) return { duplicate: true };
    throw e;
  }
}

/** Why the assistant must stay silent, or null when it may reply. */
export async function replyBlockedReason(conversation, { bot, settings } = {}) {
  const b = bot ?? (await getBotSettings());
  const s = settings ?? (await getNotificationSettings());
  if (!b.enabled) return "assistant disabled";
  if (conversation.mode !== "BOT") return "conversation taken over by a human";
  if (!isWhatsAppConfigured(s)) return "WhatsApp provider not configured";
  if (conversation.phoneNumberId !== s.whatsapp.phoneNumberId) return "message was for a different business number";
  if (b.testMode && !b.testNumbers.includes(conversation.phone)) return "test mode: sender is not a test number";
  const since = new Date(Date.now() - RATE_WINDOW_MS);
  const [assistant, flow] = await Promise.all([
    prisma.whatsAppMessage.count({ where: { conversationId: conversation.id, sender: "BOT", createdAt: { gte: since }, OR: [{ intent: null }, { intent: { not: FLOW_INTENT } }] } }),
    prisma.whatsAppMessage.count({ where: { conversationId: conversation.id, sender: "BOT", createdAt: { gte: since }, intent: FLOW_INTENT } }),
  ]);
  if (assistant >= MAX_BOT_REPLIES_PER_WINDOW || flow >= MAX_FLOW_REPLIES_PER_WINDOW) return "rate limit: too many automatic replies in the last minute";
  return null;
}

const HISTORY_LOOKBACK = 30;
const ANSWERED_STATUSES = new Set(["sent", "delivered", "read"]);
const MEDIA_RECEIVED =
  "Thank you, we have received your file. Our team will review it and reply shortly.\nधन्यवाद, आपकी फ़ाइल हमें मिल गई है। हमारी टीम इसे देखकर जल्द जवाब देगी।";

/**
 * The customer messages not yet answered (everything after the last delivered
 * outbound message) and the conversation before them.
 */
// The inbound message the current reply turn is answering. A bot reply records
// it, so a message that arrived DURING the turn (stored before the reply row)
// is still pending afterwards. Bot messages sent outside a turn (photo worker,
// offer sweep, notifications) answer nothing.
const turnContext = new AsyncLocalStorage();

export function splitTurn(messages) {
  const indexById = new Map(messages.map((m, i) => [m.id, i]));
  let lastAnswered = -1;
  messages.forEach((m, i) => {
    if (m.direction !== "OUTBOUND" || !ANSWERED_STATUSES.has(m.status) || m.raw?.push) return;
    // A reply covers up to the message it answered; agent and older rows cover up to themselves.
    // An answered message older than this window covers nothing inside it.
    const covers = m.raw?.answers ? (indexById.get(m.raw.answers) ?? -1) : i;
    lastAnswered = Math.max(lastAnswered, covers);
  });
  const pending = messages.slice(lastAnswered + 1).filter((m) => m.direction === "INBOUND");
  const firstPending = pending.length ? messages.indexOf(pending[0]) : messages.length;
  const history = messages.slice(0, firstPending).filter((m) => m.direction === "INBOUND" || ANSWERED_STATUSES.has(m.status));
  return { pending, history };
}

async function handOff(conversation, preview) {
  await prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { mode: "HUMAN" } });
  await notifyRoles(["admin", "operations_admin"], {
    type: "whatsapp.handoff",
    title: "WhatsApp customer needs a person",
    body: `${conversation.contactName || `+${conversation.phone}`}: ${preview.slice(0, 160)}`,
    entityType: "WhatsAppConversation",
    entityId: conversation.id,
  });
  await recordEvent({ eventType: "whatsapp.handoff", entityType: "WhatsAppConversation", entityId: conversation.id, metadata: { reason: "assistant" } });
}

/**
 * The waste flow's sender. Background-worker sends happen minutes after the
 * customer's message, so the same gate as a normal reply is checked again.
 */
configureWasteFlow(async (conversation, { body, payload = null, meta = {}, handoff = false, preview = null }) => {
  const fresh = await prisma.whatsAppConversation.findUnique({ where: { id: conversation.id } });
  const blocked = fresh ? await replyBlockedReason(fresh) : "conversation not found";
  if (blocked) {
    console.log(`[WhatsApp bot] waste-flow message not sent for conversation ${conversation.id}: ${blocked}`);
    return { status: "SKIPPED", error: blocked };
  }
  const sent = await sendConversationMessage(fresh, { body, payload, sender: "BOT", meta });
  if (handoff) await handOff(fresh, preview ?? body);
  return sent;
});

/** Latest staff activity per conversation (handoff, take-over, hand-back or staff reply). */
async function lastStaffActivity(conversationIds) {
  if (!conversationIds.length) return new Map();
  const rows = await prisma.auditLog.groupBy({
    by: ["entityId"],
    where: { entityType: "WhatsAppConversation", entityId: { in: conversationIds }, eventType: { in: STAFF_ACTIVITY_EVENTS } },
    _max: { createdAt: true },
  });
  return new Map(rows.map((r) => [r.entityId, r._max.createdAt]));
}

/** When a HUMAN chat goes back to the assistant on its own, or null for a BOT chat. */
function handbackAt(conversation, staffAt) {
  if (conversation.mode !== "HUMAN") return null;
  const since = staffAt ?? conversation.lastOutboundAt ?? conversation.createdAt;
  return new Date(since.getTime() + HUMAN_IDLE_HANDBACK_HOURS * HOUR_MS);
}

/** Return an idle HUMAN chat to the assistant before deciding whether to reply. */
async function resumeIdleHandoff(conversation, now = new Date()) {
  if (conversation.mode !== "HUMAN") return conversation;
  const due = handbackAt(conversation, (await lastStaffActivity([conversation.id])).get(conversation.id));
  if (due > now) return conversation;
  const resumed = await prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { mode: "BOT", takenOverById: null } });
  await recordEvent({
    eventType: "whatsapp.conversation_mode", entityType: "WhatsAppConversation", entityId: conversation.id,
    metadata: { mode: "BOT", reason: "idle_handback", idleHours: HUMAN_IDLE_HANDBACK_HOURS },
  });
  console.log(`[WhatsApp bot] conversation ${conversation.id} returned to the assistant after ${HUMAN_IDLE_HANDBACK_HOURS} h without staff activity`);
  return resumed;
}

async function answerConversation(conversationId) {
  const found = await prisma.whatsAppConversation.findUnique({ where: { id: conversationId } });
  if (!found) return { status: "SKIPPED", error: "conversation not found" };
  const conversation = await resumeIdleHandoff(found);
  const bot = await getBotSettings();
  const blocked = await replyBlockedReason(conversation, { bot });
  if (blocked) {
    console.log(`[WhatsApp bot] no reply for conversation ${conversation.id}: ${blocked}`);
    return { status: "SKIPPED", error: blocked };
  }
  const recent = await prisma.whatsAppMessage.findMany({ where: { conversationId }, orderBy: { createdAt: "desc" }, take: HISTORY_LOOKBACK });
  const { pending, history } = splitTurn(recent.reverse());
  if (!pending.length) return { status: "SKIPPED", error: "nothing to answer" };

  const last = pending[pending.length - 1];
  return turnContext.run({ answers: last.id }, () => answerTurn({ conversation, bot, pending, history, last }));
}

async function answerTurn({ conversation, bot, pending, history, last }) {
  await showTyping(last.wamid);
  const latencyMs = () => Date.now() - last.createdAt.getTime();

  // Decided in code, never by the model: opt-outs and template button taps.
  const intent = inboundIntent(last);
  if (intent === "opt_out") {
    return sendConversationMessage(conversation, { body: OPT_OUT_CONFIRMATION, sender: "BOT", meta: { intent: "opt_out", latencyMs: latencyMs() } });
  }
  if (intent === "handoff") {
    const sent = await sendConversationMessage(conversation, { body: HANDOFF_CONFIRMATION, sender: "BOT", meta: { intent: "handoff", latencyMs: latencyMs() } });
    await handOff(conversation, last.body ?? "");
    return sent;
  }

  // Sales buttons (bulk quote, more options, custom quote, talk to sales) are
  // handled in code first, so an open waste quote never swallows the tap.
  const sales = await handleSalesTurn(conversation, pending, { send: sendSequence, handOff });
  if (sales !== undefined) return sales ?? { status: "SKIPPED", error: "duplicate button tap" };

  // Waste pickup (photos, its buttons, location, typed answers mid-flow) is a
  // state machine in code; anything it does not claim goes to the assistant.
  const waste = await handleWasteTurn(conversation, pending);
  if (waste !== undefined) return waste ?? { status: "SKIPPED", error: "duplicate button tap" };

  const texts = pending.filter((m) => m.body).map((m) => m.body);

  if (!texts.length) {
    return sendConversationMessage(conversation, { body: MEDIA_RECEIVED, sender: "BOT", meta: { intent: "media", latencyMs: Date.now() - last.createdAt.getTime() } });
  }

  const message = texts.join("\n");
  const config = activeConfig(bot);
  let answer;
  try {
    answer = await generateReply({ message, history, userId: conversation.userId, conversation, config });
  } catch (e) {
    console.error(`[WhatsApp bot] AI unavailable for conversation ${conversation.id}:`, e.message);
    answer = { reply: ACKNOWLEDGEMENT, intent: null, language: null, model: null, guard: "ai_unavailable", handoff: false, facts: {}, supportCategory: null };
  }
  if (answer.guard) console.warn(`[WhatsApp bot] guard "${answer.guard}" replaced the reply for conversation ${conversation.id}`);
  // Rules decided in code: a ticket (its number goes in the reply) and a forced hand-off.
  const decision = await escalate(conversation, answer, message, config);
  const final = { ...answer, reply: finalReply(answer, decision), handoff: decision.handoff };
  // A draft the model rewrote after a guard is kept apart from a replaced one.
  const guard = answer.guard ?? (answer.revisedFrom ? `${REWRITTEN_PREFIX}${answer.revisedFrom}` : null);
  const meta = { intent: answer.intent, language: answer.language, model: answer.model, guard, latencyMs: latencyMs() };
  // Buying questions get the catalogue matches as buttons; everything else plain text.
  const cards = assistantMessages(final, message);
  const sent = await sendSequence(conversation, cards ?? [{ body: final.reply }], meta);
  if (decision.handoff) await handOff(conversation, message);
  const customerText = [...history.filter((m) => m.direction === "INBOUND" && m.body).map((m) => m.body), message].join("\n");
  await recordTurn(conversation, answer, { customerText, message, productsShown: Boolean(cards && answer.products?.length) }).catch((e) => {
    console.error(`[WhatsApp bot] could not record memory/lead stage for conversation ${conversation.id}:`, e.message);
  });
  return { ...sent, handoff: decision.handoff, ticket: decision.ticket?.ticketNumber ?? null };
}

/**
 * Background half of the webhook. One reply job per conversation at a time:
 * messages that arrive while a reply is being written are answered together
 * in one follow-up pass, so a burst of messages never produces a burst of
 * replies. In-process state — correct for a single server process. Never throws.
 */
const inFlight = new Map();

export function replyToInbound(conversationId) {
  const running = inFlight.get(conversationId);
  if (running) {
    running.rerun = true;
    return running.promise;
  }
  const state = { rerun: false, promise: null };
  inFlight.set(conversationId, state);
  state.promise = (async () => {
    let result;
    do {
      state.rerun = false;
      try {
        result = await answerConversation(conversationId);
      } catch (e) {
        console.error(`[WhatsApp bot] reply failed for conversation ${conversationId}:`, e.message);
        result = { status: "FAILED", error: e.message };
      }
    } while (state.rerun);
    return result;
  })().finally(() => inFlight.delete(conversationId));
  return state.promise;
}

/** Startup hook: warm the assistant only when it is switched on. Never throws. */
export async function warmUpIfEnabled() {
  try {
    if ((await getBotSettings()).enabled) await warmUpAssistant();
  } catch (e) {
    console.warn("[WhatsApp bot] warm-up skipped:", e.message);
  }
}

/** Load the chat model and embed the catalogue so the first customer does not wait for it. */
export async function warmUpAssistant() {
  const started = Date.now();
  try {
    const products = await warmProductVectors();
    await chat({ messages: [{ role: "user", content: "ok" }], maxTokens: 1 });
    console.log(`[WhatsApp bot] assistant warm: ${products} products embedded, model loaded in ${Date.now() - started} ms`);
    return true;
  } catch (e) {
    console.warn("[WhatsApp bot] warm-up failed (replies fall back to the acknowledgement until Ollama is reachable):", e.message);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Outbound
// ---------------------------------------------------------------------------

/** Store an outbound message, send it, and record the provider outcome on the same row. */
/**
 * Send into a conversation and log it. `body` is the readable text kept in the
 * history; `payload` (optional) is a full message object such as an interactive
 * button list or location request, sent instead of plain text.
 */
export async function sendConversationMessage(conversation, { body, sender, agentId = null, meta = {}, payload = null, rec = null }) {
  const turn = turnContext.getStore();
  const raw = sender === "BOT" ? { ...(turn ? { answers: turn.answers } : { push: true }), ...(rec ? { rec } : {}) } : undefined;
  const row = await prisma.whatsAppMessage.create({
    data: { conversationId: conversation.id, direction: "OUTBOUND", sender, agentId, type: payload?.type ?? "text", body: body.slice(0, MAX_BODY), status: "sending", raw, ...meta },
  });
  const result = payload ? await deliverWhatsAppMessage({ ...payload, to: conversation.phone }) : await deliverWhatsAppText({ to: conversation.phone, body });
  const sent = result.status === "SENT";
  const updated = await prisma.whatsAppMessage.update({
    where: { id: row.id },
    data: sent
      ? { status: "sent", wamid: result.providerMessageId }
      : { status: result.status === "SKIPPED" ? "skipped" : "failed", error: String(result.error || "send failed").slice(0, 500) },
  });
  if (sent) await prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { lastOutboundAt: new Date() } });
  else console.error(`[WhatsApp bot] ${sender} message ${row.id} not sent: ${result.error}`);
  return { status: result.status, error: result.error ?? null, message: updated };
}

/**
 * Send several bot messages in order (a long reply, then its buttons). `meta`
 * is logged on the first; the result is the last send's, or the first failure.
 */
async function sendSequence(conversation, list, meta = {}) {
  let result = null;
  for (const [i, { body, payload = null, rec = null }] of list.entries()) {
    result = await sendConversationMessage(conversation, { body, payload, rec, sender: "BOT", meta: i === 0 ? meta : { intent: meta.intent } });
    if (result.status !== "SENT") return result;
  }
  return result;
}

/**
 * Admin reply. Sending as a human hands the conversation to HUMAN mode so the
 * assistant does not talk over the agent.
 */
export async function sendAgentMessage(adminId, conversationId, input) {
  const { body } = z.object({ body: z.string().trim().min(1).max(MAX_BODY) }).parse(input ?? {});
  const conversation = await prisma.whatsAppConversation.findUnique({ where: { id: conversationId } });
  if (!conversation) throw notFound("Conversation not found");
  if (!windowIsOpen(conversation.lastInboundAt)) {
    throw conflict("The 24-hour WhatsApp service window has closed. A free-form reply is only allowed within 24 hours of the customer's last message; an approved template is needed after that.", "WHATSAPP_WINDOW_CLOSED");
  }
  if (conversation.mode !== "HUMAN") {
    await prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { mode: "HUMAN", takenOverById: adminId } });
  }
  const result = await sendConversationMessage(conversation, { body, sender: "AGENT", agentId: adminId });
  await recordEvent({
    eventType: "whatsapp.agent_message", actorId: adminId, entityType: "WhatsAppConversation", entityId: conversation.id,
    metadata: { status: result.status, messageId: result.message.id },
  });
  return result;
}

export async function setConversationMode(adminId, conversationId, input) {
  const { mode } = z.object({ mode: z.enum(["BOT", "HUMAN"]) }).parse(input ?? {});
  const existing = await prisma.whatsAppConversation.findUnique({ where: { id: conversationId }, select: { id: true } });
  if (!existing) throw notFound("Conversation not found");
  const updated = await prisma.whatsAppConversation.update({
    where: { id: conversationId },
    data: { mode, takenOverById: mode === "HUMAN" ? adminId : null },
  });
  await recordEvent({ eventType: "whatsapp.conversation_mode", actorId: adminId, entityType: "WhatsAppConversation", entityId: conversationId, metadata: { mode } });
  return updated;
}

// ---------------------------------------------------------------------------
// Delivery status (whatsapp.message.sent / delivered / read / failed)
// ---------------------------------------------------------------------------

/** Move an outbound message forward; never backwards (a late "delivered" must not undo "read"). */
export async function applyStatusEvent(event) {
  const wamid = event?.message?.id;
  const status = String(event?.message?.kapso?.status || "").toLowerCase();
  if (!wamid || !(status in STATUS_RANK || status === "failed")) return { ignored: true };
  const row = await prisma.whatsAppMessage.findUnique({ where: { wamid }, select: { id: true, status: true, direction: true } });
  if (!row || row.direction !== "OUTBOUND") return { ignored: true };
  if (status !== "failed" && (STATUS_RANK[row.status] ?? -1) >= STATUS_RANK[status]) return { unchanged: true };
  const failure = (event.message.kapso.statuses ?? []).flatMap((x) => x?.errors ?? [])[0];
  await prisma.whatsAppMessage.update({
    where: { id: row.id },
    data: { status, ...(status === "failed" ? { error: String(failure ? `${failure.title || "failed"} (code ${failure.code})` : "failed").slice(0, 500) } : {}) },
  });
  return { updated: true };
}

// ---------------------------------------------------------------------------
// Admin reads
// ---------------------------------------------------------------------------

const listSchema = z.object({
  search: z.string().trim().max(60).optional(),
  mode: z.enum(["BOT", "HUMAN"]).optional(),
  stage: z.enum(LEAD_STAGES).optional(),
  take: z.coerce.number().int().min(1).max(100).default(30),
  skip: z.coerce.number().int().min(0).default(0),
});

export async function listConversations(query) {
  const q = listSchema.parse(query ?? {});
  const digits = q.search ? q.search.replace(/[^\d]/g, "") : "";
  const where = {
    ...(q.mode ? { mode: q.mode } : {}),
    ...(q.stage ? { leadStage: q.stage } : {}),
    ...(q.search
      ? { OR: [{ contactName: { contains: q.search, mode: "insensitive" } }, ...(digits ? [{ phone: { contains: digits } }] : [])] }
      : {}),
  };
  const [found, total] = await Promise.all([
    prisma.whatsAppConversation.findMany({
      where, orderBy: { updatedAt: "desc" }, take: q.take, skip: q.skip,
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, type: true, direction: true, sender: true, status: true, createdAt: true } },
      },
    }),
    prisma.whatsAppConversation.count({ where }),
  ]);
  const rows = await syncStagesFromRfqs(found);
  const staff = await lastStaffActivity(rows.filter((c) => c.mode === "HUMAN").map((c) => c.id));
  return {
    rows: rows.map(({ messages, ...c }) => ({ ...c, lastMessage: messages[0] ?? null, handbackAt: handbackAt(c, staff.get(c.id)) })),
    total,
    handbackHours: HUMAN_IDLE_HANDBACK_HOURS,
  };
}

export async function getConversation(conversationId) {
  const conversation = await prisma.whatsAppConversation.findUnique({
    where: { id: conversationId },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, email: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 200, select: { id: true, direction: true, sender: true, agentId: true, type: true, body: true, status: true, error: true, createdAt: true } },
    },
  });
  if (!conversation) throw notFound("Conversation not found");
  const [synced] = await syncStagesFromRfqs([conversation]);
  const windowOpen = windowIsOpen(conversation.lastInboundAt);
  const botIds = conversation.messages.filter((m) => m.sender === "BOT").map((m) => m.id);
  const [staff, tickets, corrections] = await Promise.all([
    conversation.mode === "HUMAN" ? lastStaffActivity([conversation.id]) : new Map(),
    prisma.supportTicket.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: "desc" }, take: 10 }),
    botIds.length ? prisma.whatsAppKnowledge.findMany({ where: { kind: "EXAMPLE", sourceMessageId: { in: botIds } }, select: { id: true, sourceMessageId: true, active: true } }) : [],
  ]);
  const correctedBy = new Map(corrections.map((c) => [c.sourceMessageId, { id: c.id, approved: c.active }]));
  return {
    ...synced,
    messages: [...conversation.messages].reverse().map((m) => ({ ...m, correction: correctedBy.get(m.id) ?? null })),
    windowOpen, handbackAt: handbackAt(conversation, staff.get(conversation.id)), tickets,
  };
}
