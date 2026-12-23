// Waste pickup routes.
//   /admin/recycling/*   collectors, assignment, pickup settings, service areas,
//                        slot windows, WhatsApp estimates   (requireAdmin at mount)
//   /collector/*         the signed-in collection partner's own pickups
//                        (authenticate + requireRole("collection_partner") at mount)
import { Router } from "express";
import { z } from "zod";
import { WasteQuoteStatus } from "@prisma/client";
import { ok, wrap, notFound } from "../lib/http.mjs";
import { prisma } from "../lib/prisma.mjs";
import { readPrivate } from "../lib/storage.mjs";
import { rateLimit } from "../middleware/rate-limit.mjs";
import * as config from "../services/waste-pickup/config.mjs";
import * as collectors from "../services/waste-pickup/collectors.mjs";
import * as completion from "../services/waste-pickup/completion.mjs";

const MAX_QUOTES = 100;
const idParam = z.string().min(1).max(40);

function sendFile(res, { buffer, fileName, mimeType }) {
  res.setHeader("Content-Type", mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(fileName)}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.send(buffer);
}

// ---- Admin ---------------------------------------------------------------------
export const adminPickupRouter = Router();

adminPickupRouter.get("/pickup-settings", wrap(async (_req, res) => ok(res, await config.getPickupSettings())));
adminPickupRouter.put("/pickup-settings", wrap(async (req, res) => ok(res, await config.updatePickupSettings(req.user.id, req.body))));

adminPickupRouter.get("/service-areas", wrap(async (_req, res) => ok(res, { areas: await config.listServiceAreas() })));
adminPickupRouter.post("/service-areas", wrap(async (req, res) => ok(res, await config.saveServiceArea(req.user.id, null, req.body), 201)));
adminPickupRouter.patch("/service-areas/:id", wrap(async (req, res) => ok(res, await config.saveServiceArea(req.user.id, idParam.parse(req.params.id), req.body))));

adminPickupRouter.get("/slot-windows", wrap(async (_req, res) => ok(res, { windows: await config.listSlotWindows() })));
adminPickupRouter.post("/slot-windows", wrap(async (req, res) => ok(res, await config.saveSlotWindow(req.user.id, null, req.body), 201)));
adminPickupRouter.patch("/slot-windows/:id", wrap(async (req, res) => ok(res, await config.saveSlotWindow(req.user.id, idParam.parse(req.params.id), req.body))));
adminPickupRouter.get("/slots", wrap(async (_req, res) => ok(res, { slots: await config.availableSlots() })));

adminPickupRouter.get("/collectors", wrap(async (_req, res) => ok(res, { collectors: await collectors.listCollectors() })));
adminPickupRouter.post("/collectors", wrap(async (req, res) => ok(res, await collectors.createCollector(req.user.id, req.body), 201)));
adminPickupRouter.patch("/collectors/:id", wrap(async (req, res) => ok(res, await collectors.updateCollector(req.user.id, idParam.parse(req.params.id), req.body))));

async function requestOr404(id) {
  const r = await prisma.recyclingRequest.findFirst({ where: { OR: [{ id }, { requestNumber: id }] } });
  if (!r) throw notFound("Recycling request not found");
  return r;
}
adminPickupRouter.get("/requests/:id/collectors", wrap(async (req, res) =>
  ok(res, { collectors: await collectors.eligibleCollectors(await requestOr404(idParam.parse(req.params.id))) })));
adminPickupRouter.post("/requests/:id/assign", wrap(async (req, res) => {
  const { collectorId } = z.object({ collectorId: idParam }).strict().parse(req.body ?? {});
  const r = await requestOr404(idParam.parse(req.params.id));
  ok(res, await collectors.offerPickup(r.id, collectorId, { method: "MANUAL", adminId: req.user.id }));
}));
adminPickupRouter.post("/requests/:id/auto-assign", wrap(async (req, res) => {
  const r = await requestOr404(idParam.parse(req.params.id));
  ok(res, await collectors.autoAssign(r.id));
}));

/** WhatsApp estimates, including those that never became a booking. */
adminPickupRouter.get("/quotes", wrap(async (req, res) => {
  const status = z.enum(["all", ...Object.values(WasteQuoteStatus)]).optional().parse(req.query.status);
  const quotes = await prisma.wasteQuote.findMany({
    where: status && status !== "all" ? { status } : {}, orderBy: { createdAt: "desc" }, take: MAX_QUOTES,
    select: {
      id: true, quoteNumber: true, status: true, phone: true, material: true, estimatedMinGrams: true, estimatedMaxGrams: true,
      payoutMinMinor: true, payoutMaxMinor: true, creditsMin: true, creditsMax: true, analysisMs: true, analysisModel: true, closedReason: true,
      conversationId: true, recyclingRequestId: true, createdAt: true, analysis: true, limitations: true, photos: true,
    },
  });
  ok(res, { quotes: quotes.map((q) => ({ ...q, analysis: q.analysis?.combined ?? null, photos: (Array.isArray(q.photos) ? q.photos : []).map((_p, i) => ({ index: i })) })) });
}));
adminPickupRouter.get("/quotes/:id/photos/:index", wrap(async (req, res) => {
  const q = await prisma.wasteQuote.findUnique({ where: { id: idParam.parse(req.params.id) }, select: { photos: true, quoteNumber: true } });
  const photo = Array.isArray(q?.photos) ? q.photos[Number(req.params.index)] : null;
  const buffer = photo ? await readPrivate(photo.storageKey) : null;
  if (!buffer) throw notFound("Photo not found");
  sendFile(res, { buffer, mimeType: photo.mimeType, fileName: `${q.quoteNumber}-${req.params.index}` });
}));

// ---- Collector -------------------------------------------------------------------
export const collectorRouter = Router();
const completeLimit = rateLimit({ windowMs: 60_000, max: 10, keyFn: (req) => `collector-complete:${req.user.id}`, message: "Too many attempts — wait a minute." });

collectorRouter.get("/pickups", wrap(async (req, res) => ok(res, await completion.myPickups(req.user))));
collectorRouter.get("/pickups/:id", wrap(async (req, res) => ok(res, await completion.myPickup(req.user, idParam.parse(req.params.id)))));
collectorRouter.post("/pickups/:id/accept", wrap(async (req, res) => ok(res, await completion.respond(req.user, idParam.parse(req.params.id), true))));
collectorRouter.post("/pickups/:id/decline", wrap(async (req, res) => ok(res, await completion.respond(req.user, idParam.parse(req.params.id), false))));
collectorRouter.post("/pickups/:id/complete", completeLimit, wrap(async (req, res) => ok(res, await completion.completePickup(req.user, idParam.parse(req.params.id), req.body))));
collectorRouter.get("/pickups/:id/files/:fileId", wrap(async (req, res) =>
  sendFile(res, await completion.readPickupFile(req.user, idParam.parse(req.params.id), idParam.parse(req.params.fileId)))));
collectorRouter.put("/availability", wrap(async (req, res) =>
  ok(res, await completion.setAvailability(req.user, z.object({ isAvailable: z.boolean() }).strict().parse(req.body ?? {}).isAvailable))));
