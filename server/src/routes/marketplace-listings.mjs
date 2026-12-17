// Zolo Marketplace listings.
//   /marketplace/businesses[?q&category&state&verified&womenLed&page]   PUBLIC — published listings only
//   /marketplace/businesses/:slug                                      PUBLIC — 404 unless published
//   /marketplace/stats                                                 PUBLIC — live counts
//   /admin/marketplace/*                                               requireAdmin at mount
import { Router } from "express";
import { ok, wrap } from "../lib/http.mjs";
import * as ml from "../services/marketplace-listings.mjs";

const notFound = (res) => res.status(404).json({ success: false, error: "Not found", code: "NOT_FOUND" });

export const publicMarketplaceRouter = Router();
publicMarketplaceRouter.get("/businesses", wrap(async (req, res) => ok(res, await ml.listBusinesses(req.query))));
publicMarketplaceRouter.get("/businesses/:slug", wrap(async (req, res) => {
  const b = await ml.getBusiness(req.params.slug);
  return b ? ok(res, b) : notFound(res);
}));
publicMarketplaceRouter.get("/stats", wrap(async (_req, res) => ok(res, await ml.stats())));

export const adminMarketplaceRouter = Router();
adminMarketplaceRouter.get("/businesses", wrap(async (req, res) => ok(res, await ml.adminList(req.query))));
adminMarketplaceRouter.post("/businesses", wrap(async (req, res) => ok(res, await ml.adminCreate(req.user.id, req.body ?? {}), 201)));
adminMarketplaceRouter.patch("/businesses/:id", wrap(async (req, res) => ok(res, await ml.adminUpdate(req.user.id, req.params.id, req.body ?? {}))));
adminMarketplaceRouter.post("/businesses/:id/verify", wrap(async (req, res) => ok(res, await ml.adminVerify(req.user.id, req.params.id, req.body ?? {}))));
adminMarketplaceRouter.post("/businesses/:id/status", wrap(async (req, res) => ok(res, await ml.adminSetStatus(req.user.id, req.params.id, req.body ?? {}))));
adminMarketplaceRouter.post("/businesses/:id/products", wrap(async (req, res) => ok(res, await ml.adminAddProduct(req.user.id, req.params.id, req.body ?? {}), 201)));
adminMarketplaceRouter.patch("/products/:id", wrap(async (req, res) => ok(res, await ml.adminUpdateProduct(req.user.id, req.params.id, req.body ?? {}))));
adminMarketplaceRouter.delete("/products/:id", wrap(async (req, res) => ok(res, await ml.adminDeleteProduct(req.user.id, req.params.id))));
