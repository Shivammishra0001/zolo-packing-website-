// WhatsApp waste pickup conversation. Every step is decided in code from the
// stored quote state; the language model is never asked what to do next.
//   photo -> ANALYSING -> (worker) QUOTED | NEEDS_INFO | REJECTED
//   [Schedule] -> AWAITING_LOCATION -> location -> AWAITING_ADDRESS -> address
//   -> [Confirm] -> AWAITING_SLOT -> slot -> SCHEDULED (RecyclingRequest)
import { prisma } from "../../lib/prisma.mjs";
import { HttpError } from "../../lib/http.mjs";
import { recordEvent, notifyRoles } from "../events.mjs";
import { getPickupSettings, findServiceArea, availableSlots } from "./config.mjs";
import { parseCustomerNumbers } from "./estimate.mjs";
import { imageRef, downloadImage, MediaError } from "./vision.mjs";
import { kickWasteWorker, MAX_PHOTOS_PER_QUOTE as MAX_PHOTOS, setSender } from "./analysis.mjs";
import { bookPickup } from "./booking.mjs";
import { autoAssign, respondToOffer } from "./collectors.mjs";
import * as msg from "./messages.mjs";

const OPEN = ["ANALYSING", "NEEDS_INFO", "QUOTED", "AWAITING_LOCATION", "AWAITING_ADDRESS", "AWAITING_SLOT"];
const COLLECTING = ["ANALYSING", "NEEDS_INFO", "QUOTED"];
const MIN_ADDRESS_CHARS = 10;
const MAX_NOTES = 500;
const MS_PER_HOUR = 3_600_000;

let send = null; // (conversation, { body, payload, meta, handoff, preview }) => result
/** Wire the bot's sender in at startup (the bot imports this module, not the reverse). */
export function configureWasteFlow(sender) {
  send = sender;
  setSender(sender);
}

const reply = (conversation, body, payload = null, meta = {}) => send(conversation, { body, payload, meta: { intent: "waste_pickup", ...meta } });

/** The id of a tapped button / list row, from a stored inbound message. */
export function tappedId(m) {
  const i = m?.raw?.interactive;
  return i?.button_reply?.id ?? i?.list_reply?.id ?? null;
}

/** A shared location from a stored inbound message, validated, or null. */
export function sharedLocation(m) {
  const l = m?.raw?.location;
  if (m?.type !== "location" || !l) return null;
  const latitude = Number(l.latitude);
  const longitude = Number(l.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude, name: l.name ? String(l.name).slice(0, 120) : null, address: l.address ? String(l.address).slice(0, 300) : null };
}

const activeQuote = (conversationId) => prisma.wasteQuote.findFirst({
  where: { conversationId, status: { in: OPEN }, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" },
});

async function nextQuoteNumber(tx) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('waste-quote-number'))`;
  const head = `WQ-${new Date().getFullYear()}-`;
  const last = await tx.wasteQuote.findFirst({ where: { quoteNumber: { startsWith: head } }, orderBy: { quoteNumber: "desc" }, select: { quoteNumber: true } });
  const n = last ? Number(last.quoteNumber.slice(head.length)) : 0;
  return `${head}${String((Number.isFinite(n) ? n : 0) + 1).padStart(6, "0")}`;
}

const appendNotes = (existing, texts) => [existing, ...texts].filter(Boolean).join("\n").slice(-MAX_NOTES) || null;

// --- Photos ------------------------------------------------------------------------
async function acceptPhotos(conversation, active, images, texts) {
  const stored = [];
  for (const m of images) {
    const ref = imageRef(m);
    if (!ref) continue;
    try {
      const file = await downloadImage(ref);
      stored.push({ wamid: file.wamid, storageKey: file.storageKey, mimeType: file.mimeType, size: file.size, sha256: file.sha256, caption: ref.caption });
    } catch (e) {
      console.warn(`[waste] photo ${m.wamid} rejected: ${e instanceof MediaError ? e.code : e.message}`);
    }
  }
  if (!stored.length) return reply(conversation, msg.photoProblemText());
  // Counts and sizes are often written as the photo's caption.
  const notes = [...texts, ...stored.map((p) => p.caption).filter(Boolean)];

  const settings = await getPickupSettings();
  const keep = active && COLLECTING.includes(active.status) ? active : null;
  if (active && !keep) await prisma.wasteQuote.update({ where: { id: active.id }, data: { status: "CANCELLED", closedReason: "replaced by a new photo" } });
  const quote = await prisma.$transaction(async (tx) => {
    if (keep) {
      const photos = [...(Array.isArray(keep.photos) ? keep.photos : []), ...stored].slice(-MAX_PHOTOS);
      return tx.wasteQuote.update({ where: { id: keep.id }, data: { photos, status: "ANALYSING", analysisAttempts: 0, analysisLeaseUntil: null, customerNotes: appendNotes(keep.customerNotes, notes) } });
    }
    return tx.wasteQuote.create({
      data: {
        quoteNumber: await nextQuoteNumber(tx), conversationId: conversation.id, phone: conversation.phone, userId: conversation.userId,
        photos: stored.slice(0, MAX_PHOTOS), customerNotes: appendNotes(null, notes), expiresAt: new Date(Date.now() + settings.quoteValidityHours * MS_PER_HOUR),
      },
    });
  });
  await recordEvent({ eventType: "waste_quote.photo_received", entityType: "WasteQuote", entityId: quote.id, metadata: { quoteNumber: quote.quoteNumber, photos: stored.length } });
  const sent = await reply(conversation, msg.analysingText());
  kickWasteWorker();
  return sent;
}

// --- Buttons -------------------------------------------------------------------------
async function onQuoteButton(conversation, tap, active) {
  const quote = await prisma.wasteQuote.findUnique({ where: { id: tap.id } });
  // Conversation isolation: a tap only ever acts on this chat's own quote.
  if (!quote || quote.conversationId !== conversation.id) return reply(conversation, "Sorry, we could not find that estimate. Please send a new photo.");
  if (quote.status === "EXPIRED" || quote.expiresAt < new Date()) return reply(conversation, "This estimate has expired. Please send a new photo for a fresh estimate.");
  if (active && active.id !== quote.id && tap.action !== "cancel") return reply(conversation, "That button belongs to an older estimate. Please use the latest message.");

  if (tap.action === "cancel") {
    if (!OPEN.includes(quote.status)) return reply(conversation, quote.status === "SCHEDULED" ? "This pickup is already booked. Reply \"talk to a person\" if you need to change it." : msg.cancelledText(quote));
    await prisma.wasteQuote.update({ where: { id: quote.id }, data: { status: "CANCELLED", closedReason: "customer" } });
    return reply(conversation, msg.cancelledText(quote));
  }
  if (tap.action === "more") {
    if (!COLLECTING.includes(quote.status)) return reply(conversation, "This estimate can no longer take new photos. Send a photo to start a new one.");
    await prisma.wasteQuote.update({ where: { id: quote.id }, data: { status: quote.status === "ANALYSING" ? "ANALYSING" : "NEEDS_INFO" } });
    return reply(conversation, msg.morePhotosText());
  }
  if (tap.action === "schedule") {
    if (quote.status !== "QUOTED") return reply(conversation, "Please wait for the estimate before scheduling.");
    await prisma.wasteQuote.update({ where: { id: quote.id }, data: { status: "AWAITING_LOCATION" } });
    return reply(conversation, msg.locationRequestText(), msg.locationRequestMessage());
  }
  if (tap.action === "addrok" && quote.status === "AWAITING_ADDRESS" && quote.addressText) return offerSlots(conversation, quote);
  if (tap.action === "addredit" && quote.status === "AWAITING_ADDRESS") {
    await prisma.wasteQuote.update({ where: { id: quote.id }, data: { addressText: null, landmark: null } });
    return reply(conversation, msg.addressRequestText());
  }
  if (tap.action === "slot" && quote.status === "AWAITING_SLOT") return chooseSlot(conversation, quote, tap.extra);
  return reply(conversation, "That option is no longer available for this estimate.");
}

async function offerSlots(conversation, quote) {
  const slots = await availableSlots();
  await prisma.wasteQuote.update({ where: { id: quote.id }, data: { status: "AWAITING_SLOT", slotOptions: slots } });
  if (!slots.length) {
    await notifyRoles(["admin", "operations_admin"], { type: "pickup.no_slots", title: "No pickup slots available", body: `${quote.quoteNumber} is waiting for a pickup time.`, entityType: "WasteQuote", entityId: quote.id });
    return reply(conversation, msg.noSlotsText());
  }
  return reply(conversation, `Choose a pickup time: ${slots.map((s) => s.label).join("; ")}`, msg.slotListMessage(quote, slots));
}

async function chooseSlot(conversation, quote, slotId) {
  const offered = (Array.isArray(quote.slotOptions) ? quote.slotOptions : []).find((s) => s.id === slotId);
  if (!offered) return offerSlots(conversation, quote);
  let booked;
  try {
    booked = await bookPickup({ quote, conversation, windowId: offered.windowId, date: offered.date });
  } catch (e) {
    if (e instanceof HttpError && ["SLOT_FULL", "SLOT_UNAVAILABLE"].includes(e.code)) {
      await reply(conversation, msg.slotTakenText());
      return offerSlots(conversation, quote);
    }
    throw e;
  }
  if (booked.duplicate) return null; // a double tap: the first one already replied
  // Confirmation only now: the slot is reserved and the request exists.
  const sent = await reply(conversation, msg.scheduledText({ requestNumber: booked.request.requestNumber, slotLabel: offered.label, code: booked.code }));
  if ((await getPickupSettings()).autoAssign) await autoAssign(booked.request.id).catch((e) => console.error("[waste] auto-assign:", e.message));
  return sent;
}

async function onCollectorButton(conversation, tap) {
  const profile = await prisma.collectorProfile.findFirst({ where: { whatsappNumber: conversation.phone, isActive: true, user: { isActive: true } } });
  if (!profile) return reply(conversation, "This option is only for Zolo collection partners.");
  try {
    const { unchanged } = await respondToOffer(profile, tap.id, tap.action === "accept");
    if (unchanged) return null;
    return reply(conversation, tap.action === "accept" ? "Thank you, the pickup is yours. Details follow." : "Thank you, we will offer it to someone else.");
  } catch (e) {
    if (e instanceof HttpError) return reply(conversation, e.message);
    throw e;
  }
}

// --- Location and address -------------------------------------------------------------
async function onLocation(conversation, quote, location) {
  const area = await findServiceArea(location.latitude, location.longitude);
  await prisma.wasteQuote.update({
    where: { id: quote.id },
    data: { latitude: location.latitude, longitude: location.longitude, serviceAreaId: area?.id ?? null, status: area ? "AWAITING_ADDRESS" : "NOT_SERVICEABLE", ...(area ? {} : { closedReason: "outside service areas" }) },
  });
  if (!area) {
    await notifyRoles(["admin", "operations_admin"], { type: "pickup.not_serviceable", title: "Pickup requested outside service areas", body: `${quote.quoteNumber} at ${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`, entityType: "WasteQuote", entityId: quote.id });
    return reply(conversation, msg.notServiceableText());
  }
  return reply(conversation, msg.addressRequestText());
}

/** "B-12, Sector 5, Noida, near City Park" -> address + landmark. */
export function splitLandmark(text) {
  const t = String(text).trim().replace(/\s+/g, " ").slice(0, 300);
  const m = /(?:^|[,\n.]\s*|\s)(landmark\s*[:-]?|near|opp(?:osite)?\.?|behind|ke\s+paas|ke\s+pass)\s+(.+)$/i.exec(t);
  if (!m) return { addressText: t, landmark: null };
  const landmark = /^landmark/i.test(m[1]) ? m[2] : `${m[1]} ${m[2]}`;
  return { addressText: t.slice(0, m.index).replace(/[,\s]+$/, "") || t, landmark: landmark.trim().slice(0, 120) };
}

// --- Entry point ------------------------------------------------------------------------
/**
 * Handle the pending customer messages if they belong to the waste flow.
 * @returns the send result, or undefined when the normal assistant should answer.
 */
export async function handleWasteTurn(conversation, pending) {
  const last = pending[pending.length - 1];
  const id = tappedId(last);
  const tap = id ? msg.parseReplyId(id) : null;
  if (tap?.kind === "pa") return onCollectorButton(conversation, tap);

  const active = await activeQuote(conversation.id);
  if (tap?.kind === "wq") return onQuoteButton(conversation, tap, active);

  const texts = pending.filter((m) => m.type === "text" && m.body).map((m) => m.body);
  const images = pending.filter((m) => m.type === "image");
  if (images.length) return acceptPhotos(conversation, active, images, texts);

  const location = [...pending].reverse().map(sharedLocation).find(Boolean);
  if (location && active?.status === "AWAITING_LOCATION") return onLocation(conversation, active, location);
  if (!active) return undefined;

  const text = texts.join("\n");
  if (active.status === "AWAITING_LOCATION") return reply(conversation, msg.locationRequestText(), msg.locationRequestMessage());
  if (active.status === "AWAITING_ADDRESS" && text.length >= MIN_ADDRESS_CHARS) {
    const updated = await prisma.wasteQuote.update({ where: { id: active.id }, data: splitLandmark(text) });
    return reply(conversation, `Confirm address: ${updated.addressText}`, msg.addressConfirmMessage(updated));
  }
  if (active.status === "AWAITING_SLOT") return offerSlots(conversation, active);
  if (COLLECTING.includes(active.status) && Object.keys(parseCustomerNumbers(text)).length) {
    // Typed counts / size / weight refine the estimate: re-run the same decision.
    await prisma.wasteQuote.update({ where: { id: active.id }, data: { customerNotes: appendNotes(active.customerNotes, texts), status: "ANALYSING", analysisAttempts: 0, analysisLeaseUntil: null } });
    kickWasteWorker();
    return reply(conversation, "Thank you, updating your estimate now.");
  }
  return undefined;
}
