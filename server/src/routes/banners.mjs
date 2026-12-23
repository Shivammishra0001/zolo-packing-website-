// Banner management routes.
//
//   /admin/banners/*   admin only (mounted behind authenticate + requireAdmin)
//   /banners/live      PUBLIC — only published, in-schedule snapshots
//
// The media upload takes the RAW request body (not JSON/base64), streamed to a
// private temp file with a byte cap, so a 100 MB video never sits in memory.
import { Router } from "express";
import { ok, wrap } from "../lib/http.mjs";
import { rateLimit } from "../middleware/rate-limit.mjs";
import * as banners from "../services/banners.mjs";
import * as media from "../services/banner-media.mjs";
import { LIMITS, PLACEMENTS } from "../services/banner-specs.mjs";

const UPLOAD_WINDOW_MS = 15 * 60_000;
const UPLOADS_PER_WINDOW = 60;
const PUBLIC_MAX_AGE_S = 60;

export const adminBannersRouter = Router();

adminBannersRouter.get("/", wrap(async (req, res) => {
  const { placement, state, mediaType, search, sort } = req.query;
  ok(res, await banners.listBanners({ placement, state, mediaType, search, sort }));
}));
// Placement rules + upload limits for the editor (and whether video can be processed here).
adminBannersRouter.get("/specs", (_req, res) => {
  ok(res, { specs: PLACEMENTS, limits: LIMITS, videoProcessing: media.ffmpegAvailable() });
});
adminBannersRouter.post("/", wrap(async (req, res) => ok(res, await banners.createBanner(req.user.id, req.body), 201)));
adminBannersRouter.post("/reorder", wrap(async (req, res) => ok(res, await banners.reorderBanners(req.user.id, req.body))));

// POST /admin/banners/media?kind=image&purpose=home_hero:desktop&name=diwali.jpg
// Body: the file bytes (Content-Type: application/octet-stream).
adminBannersRouter.post(
  "/media",
  rateLimit({
    windowMs: UPLOAD_WINDOW_MS,
    max: UPLOADS_PER_WINDOW,
    keyFn: (req) => `banner-upload:${req.user?.id ?? req.ip}`,
    message: "Too many uploads. Wait a few minutes and try again.",
  }),
  wrap(async (req, res) => {
    const { kind, purpose, name } = req.query;
    ok(res, await media.receiveUpload(req, { userId: req.user.id, kind, purpose, name }), 202);
  }),
);
adminBannersRouter.get("/media/:id", wrap(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  ok(res, await media.getAsset(req.params.id));
}));

adminBannersRouter.get("/:id", wrap(async (req, res) => ok(res, await banners.getBanner(req.params.id))));
adminBannersRouter.patch("/:id", wrap(async (req, res) => ok(res, await banners.updateBanner(req.user.id, req.params.id, req.body))));
adminBannersRouter.delete("/:id", wrap(async (req, res) => ok(res, await banners.deleteBanner(req.user.id, req.params.id))));
adminBannersRouter.post("/:id/publish", wrap(async (req, res) => ok(res, await banners.publishBanner(req.user.id, req.params.id))));
adminBannersRouter.post("/:id/unpublish", wrap(async (req, res) => ok(res, await banners.unpublishBanner(req.user.id, req.params.id))));
adminBannersRouter.post("/:id/archive", wrap(async (req, res) => ok(res, await banners.archiveBanner(req.user.id, req.params.id))));
adminBannersRouter.post("/:id/unarchive", wrap(async (req, res) => ok(res, await banners.unarchiveBanner(req.user.id, req.params.id))));
adminBannersRouter.post("/:id/duplicate", wrap(async (req, res) => ok(res, await banners.duplicateBanner(req.user.id, req.params.id), 201)));
adminBannersRouter.post("/:id/revisions/:revisionId/restore", wrap(async (req, res) => {
  ok(res, await banners.restoreRevision(req.user.id, req.params.id, req.params.revisionId));
}));

export const publicBannersRouter = Router();

// One small request per page view: every live banner, grouped by placement.
// Short shared cache (+ ETag from Express) — a publish shows within a minute.
publicBannersRouter.get("/live", wrap(async (_req, res) => {
  res.setHeader("Cache-Control", `public, max-age=${PUBLIC_MAX_AGE_S}, stale-while-revalidate=300`);
  ok(res, await banners.listLiveBanners());
}));
