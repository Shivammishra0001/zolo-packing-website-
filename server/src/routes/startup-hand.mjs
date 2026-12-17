// Zolo Marketplace application routes (formerly "Z4 Startup Hand"; the API path is unchanged).
//
//   /startup-hand/program              PUBLIC — programme vocabulary for the page and the form
//   /startup-hand/partner-enquiries    PUBLIC — partner / mentor / sponsor enquiries (rate-limited)
//   /startup-hand/applications/*       applicant-owned (authenticated; owner-scoped → 404 for foreign ids)
//   /admin/startup-hand/*              queue, transitions, coordinators, enquiries (requireAdmin at mount)
import { Router } from "express";
import { ok, wrap } from "../lib/http.mjs";
import { rateLimit } from "../middleware/rate-limit.mjs";
import * as sh from "../services/startup-hand.mjs";

const notFound = (res) => res.status(404).json({ success: false, error: "Not found", code: "NOT_FOUND" });

function sendFile(res, { buffer, fileName, mimeType }) {
  res.setHeader("Content-Type", mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(fileName)}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(buffer);
}

// ---- Public ----------------------------------------------------------------
export const publicStartupHandRouter = Router();

publicStartupHandRouter.get("/program", wrap(async (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=300");
  ok(res, sh.program());
}));

const enquiryLimit = rateLimit({ windowMs: 15 * 60_000, max: 10, message: "Too many enquiries from this connection — please try again in a few minutes." });
publicStartupHandRouter.post("/partner-enquiries", enquiryLimit, wrap(async (req, res) => {
  ok(res, await sh.createPartnerEnquiry(req.body ?? {}, { userId: req.user?.id ?? null }), 201);
}));

// ---- Applicant -------------------------------------------------------------
export const startupHandRouter = Router();

startupHandRouter.get("/applications", wrap(async (req, res) => ok(res, await sh.listMine(req.user.id))));
startupHandRouter.post("/applications", wrap(async (req, res) => ok(res, await sh.createApplication(req.user.id, req.body ?? {}), 201)));
startupHandRouter.get("/applications/:id", wrap(async (req, res) => {
  const a = await sh.getMine(req.user.id, req.params.id);
  return a ? ok(res, a) : notFound(res);
}));
startupHandRouter.post("/applications/:id/withdraw", wrap(async (req, res) => {
  const a = await sh.withdrawMine(req.user.id, req.params.id);
  return a ? ok(res, a) : notFound(res);
}));
startupHandRouter.post("/applications/:id/listing-consent", wrap(async (req, res) => {
  const a = await sh.setListingConsent(req.user.id, req.params.id, req.body ?? {});
  return a ? ok(res, a) : notFound(res);
}));
startupHandRouter.post("/applications/:id/files", wrap(async (req, res) => {
  const f = await sh.attachFile(req.user.id, req.params.id, req.body ?? {});
  return f ? ok(res, f, 201) : notFound(res);
}));
startupHandRouter.get("/applications/:id/files/:fileId/download", wrap(async (req, res) =>
  sendFile(res, await sh.readFile({ kind: "buyer", userId: req.user.id }, req.params.id, req.params.fileId))));

// ---- Admin -----------------------------------------------------------------
export const adminStartupHandRouter = Router();

adminStartupHandRouter.get("/applications", wrap(async (req, res) => {
  const { status, journey, q, take, skip } = req.query;
  ok(res, await sh.adminList({ status, journey, q, take, skip }));
}));
adminStartupHandRouter.get("/applications/:id", wrap(async (req, res) => ok(res, await sh.adminGet(req.params.id))));
adminStartupHandRouter.post("/applications/:id/status", wrap(async (req, res) => ok(res, await sh.adminTransition(req.user.id, req.params.id, req.body ?? {}))));
adminStartupHandRouter.post("/applications/:id/coordinator", wrap(async (req, res) => ok(res, await sh.adminAssignCoordinator(req.user.id, req.params.id, req.body ?? {}))));
adminStartupHandRouter.get("/applications/:id/files/:fileId/download", wrap(async (req, res) =>
  sendFile(res, await sh.readFile({ kind: "admin" }, req.params.id, req.params.fileId))));
adminStartupHandRouter.get("/partner-enquiries", wrap(async (req, res) => {
  const { status, partnerType, take, skip } = req.query;
  ok(res, await sh.adminListPartnerEnquiries({ status, partnerType, take, skip }));
}));
adminStartupHandRouter.post("/partner-enquiries/:id/status", wrap(async (req, res) => ok(res, await sh.adminUpdatePartnerEnquiry(req.user.id, req.params.id, req.body ?? {}))));
