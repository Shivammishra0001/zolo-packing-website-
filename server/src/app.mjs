// Zolo API — composed Express app (exported for tests; started by index.mjs).
// Preserves the original product/upload contract and adds auth, seller
// onboarding, admin review, notifications — all on Express + Prisma + Postgres.
import express from "express";
import cors from "cors";
import { prisma } from "./lib/prisma.mjs";
import { env, isAllowedOrigin } from "./lib/env.mjs";
import { ok, wrap, errorHandler } from "./lib/http.mjs";
import { UPLOADS_PATH } from "./lib/storage.mjs";
import { authenticate, requireAdmin, requireSeller, requireBuyer, requireSalesperson, requireRole, loadSupplierOrg, requireWritableSupplier } from "./middleware/auth.mjs";
import { authRouter } from "./routes/auth.mjs";
import { productsRouter } from "./routes/products.mjs";
import { categoriesRouter } from "./routes/categories.mjs";
import { sellerRouter } from "./routes/seller.mjs";
import { adminRouter } from "./routes/admin.mjs";
import { notificationsRouter } from "./routes/notifications.mjs";
import { cartRouter } from "./routes/cart.mjs";
import { rfqRouter, quotationRouter, adminRfqRouter, sellerRfqRouter } from "./routes/rfq.mjs";
import { salesRouter, adminSalesRouter } from "./routes/sales.mjs";
import { returnsRouter, adminReturnsRouter } from "./routes/returns.mjs";
import { addressRouter } from "./routes/addresses.mjs";
import { orderRouter } from "./routes/orders.mjs";
import { adminSettingsRouter } from "./routes/settings.mjs";
import { adminCouponsRouter, adminCampaignsRouter, publicCampaignsRouter } from "./routes/marketing.mjs";
import { adminBannersRouter, publicBannersRouter } from "./routes/banners.mjs";
import { publicRecyclingRouter, recyclingRouter, ecoCreditsRouter, adminRecyclingRouter, adminEcoCreditsRouter } from "./routes/recycling.mjs";
import { adminPickupRouter, collectorRouter } from "./routes/waste-pickup.mjs";
import { adminPaymentRequestsRouter, buyerPaymentRequestsRouter, publicPayRouter } from "./routes/payment-requests.mjs";
import { publicStartupHandRouter, startupHandRouter, adminStartupHandRouter } from "./routes/startup-hand.mjs";
import { publicMarketplaceRouter, adminMarketplaceRouter } from "./routes/marketplace-listings.mjs";
import { kapsoWebhookRouter } from "./routes/whatsapp-webhook.mjs";
import { adminWhatsAppRouter } from "./routes/admin-whatsapp.mjs";

export function createApp() {
  const app = express();
  // `trust proxy: true` trusts an unlimited chain of X-Forwarded-For hops,
  // which makes req.ip attacker-controlled — and rate limiting keyed on IP
  // then becomes trivially bypassable by spoofing that header.
  //
  // Trust exactly the number of proxies actually in front of this server:
  // TRUST_PROXY_HOPS=1 for a single nginx/ALB, 0 (default) when the app is
  // reached directly. Express then takes the Nth-from-last XFF entry, which a
  // client cannot forge past.
  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  app.set("trust proxy", Number.isFinite(hops) && hops > 0 ? hops : false);

  // ---- CORS (must run BEFORE any route so preflights are answered) --------
  // The API is token-based (Authorization header), not cookie-based, so
  // credentials stay off and a reflected allow-list is safe. Non-browser
  // callers (curl, server-to-server, health probes) send no Origin at all and
  // are always allowed. An unknown Origin is rejected with a NAMED error so
  // the cause is obvious in the logs instead of surfacing as an opaque
  // browser-side "access control" failure.
  // A request whose Origin matches the host it was sent to is same-origin: the
  // browser attaches an Origin header, but nothing is crossing an origin
  // boundary. In a single-service deployment (SPA + API on one host) this is
  // every request the app makes about itself, so it must never be refused —
  // rejecting it returned 403 for the SPA's own JavaScript and CSS.
  //
  // Cross-origin requests fall through to the strict allow-list below.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (!origin) return next();
    try {
      const { host, protocol } = new URL(origin);
      // Host equality is the security-relevant test: the browser sets both the
      // Origin and the Host it dials, so a cross-site page cannot make them
      // agree on OUR hostname.
      //
      // The scheme is deliberately NOT required to match req.protocol. Behind a
      // TLS-terminating proxy (App Platform, nginx) the hop to this process is
      // plain HTTP, so an `https://` Origin would look mismatched and be
      // refused — a 403 on the SPA's own assets whenever X-Forwarded-Proto is
      // absent. Accepting https-over-http grants nothing extra: the request
      // already proved it targets this host.
      const forwardedProto = req.headers["x-forwarded-proto"]?.split(",")[0].trim() || req.protocol;
      const schemeOk = protocol === `${forwardedProto}:` || protocol === "https:";
      if (host === req.headers.host && schemeOk) {
        // Mark it so the cors() gate below admits it without consulting the
        // cross-origin allow-list. (`next("route")` does not skip middleware
        // registered with app.use, so a flag is the reliable mechanism.)
        req.isSameOrigin = true;
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        if (req.method === "OPTIONS") return res.sendStatus(204);
      }
    } catch {
      /* unparseable Origin — let the strict gate decide */
    }
    return next();
  });

  app.use(
    cors((req, done) =>
      done(null, {
      origin(origin, callback) {
        if (!origin) return callback(null, true); // curl / same-origin / probes
        // Same-origin was already established above; do not consult the
        // cross-origin allow-list for a request that crosses nothing.
        if (req.isSameOrigin) return callback(null, true);
        if (isAllowedOrigin(origin)) return callback(null, true);
        callback(new Error(`Origin ${origin} is not allowed by CORS`));
      },
      // NOTE: same-origin requests are admitted by the `sameOrigin` middleware
      // that runs BEFORE this one (see below) — a single-service deployment
      // serves the SPA and API from one host, so the browser sends an Origin
      // header that is not "cross-origin" in any meaningful sense.
      credentials: false,
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
      maxAge: 86400,
      }),
    ),
  );
  // Body cap for base64 image/document payloads and chunked catalog-import
  // batches. The bulk importer parses the ZIP in the BROWSER and sends the
  // server small chunks (one image per /uploads call; product rows in batches),
  // so this never has to hold a whole 500 MB catalog — 60 MB is generous
  // headroom for one image (~13 MB base64) or a batch of product rows.
  // Overflow surfaces as HTTP 413 (see errorHandler).
  // Kapso WhatsApp webhook: needs the raw bytes for its HMAC signature, so it
  // is mounted before the JSON parser (see routes/whatsapp-webhook.mjs).
  app.use("/api/v1/webhooks/kapso/whatsapp", kapsoWebhookRouter());
  app.use(express.json({ limit: process.env.JSON_BODY_LIMIT || "60mb" }));
  app.use("/uploads", express.static(UPLOADS_PATH, { maxAge: "7d", immutable: true }));

  const API = "/api/v1";

  // ---- Health (public, never authenticated) ----------------------------
  // Liveness: answers even when the database is down, so a failing DB is
  // distinguishable from a dead process.
  app.get(`${API}/public/health`, (_req, res) => {
    res.json({ ok: true, service: "zolo-packing-api" });
  });

  // Readiness: proves the API can actually reach PostgreSQL. Returns 503 when
  // it cannot, so the app never looks healthy while the database is gone.
  app.get(`${API}/public/ready`, async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, service: "zolo-packing-api", db: "up" });
    } catch (e) {
      console.error("[health] database unreachable:", e.message);
      res.status(503).json({ ok: false, service: "zolo-packing-api", db: "down", error: "Database unavailable" });
    }
  });

  // Homepage merchandising blocks — public, so the storefront renders without
  // authentication. Only ACTIVE blocks are exposed.
  app.get(`${API}/public/cms`, wrap(async (_req, res) => {
    const { listActiveBlocks } = await import("./services/cms.mjs");
    ok(res, { blocks: await listActiveBlocks() });
  }));

  // Payment links: token-only access (no session), rate-limited per link.
  app.use(`${API}/public/pay`, publicPayRouter);

  app.get(`${API}/health`, wrap(async (_req, res) => {
    const products = await prisma.product.count();
    ok(res, { db: "postgresql/zolo_packing", products });
  }));

  // Public auth
  app.use(`${API}/auth`, authRouter);

  // Products/catalog — kept OPEN to preserve the existing admin/storefront behavior.
  app.use(API, productsRouter);
  // Category tree (public read, admin writes) — mounted at the API root like
  // the products router so the existing /categories path is unchanged.
  app.use(API, categoriesRouter);

  // Live marketing campaigns — public, and mounted BEFORE the buyer-guarded
  // routers below (orderRouter is mounted at the API root behind authenticate).
  app.use(`${API}/campaigns`, publicCampaignsRouter);
  // Live website banners (published snapshots only) — public as well.
  app.use(`${API}/banners`, publicBannersRouter);
  // What can be recycled + what it earns (live rules/settings) — public too.
  app.use(`${API}/recycling`, publicRecyclingRouter);
  app.use(`${API}/startup-hand`, publicStartupHandRouter);
  // Marketplace business directory — public, BEFORE the buyer-guarded root router.
  app.use(`${API}/marketplace`, publicMarketplaceRouter);

  // Authenticated areas
  app.use(`${API}/notifications`, authenticate, notificationsRouter);
  // Buyer commerce (cart, addresses, checkout, orders) — any authenticated user.
  app.use(`${API}/cart`, authenticate, requireBuyer, cartRouter);
  app.use(`${API}/addresses`, authenticate, requireBuyer, addressRouter);
  app.use(`${API}/me/payment-requests`, authenticate, requireBuyer, buyerPaymentRequestsRouter);
  // Recycling requests + the Eco Credit wallet — owner-scoped in the services.
  app.use(`${API}/recycling`, authenticate, requireBuyer, recyclingRouter);
  app.use(`${API}/eco-credits`, authenticate, requireBuyer, ecoCreditsRouter);
  app.use(`${API}/startup-hand`, authenticate, requireBuyer, startupHandRouter);
  app.use(API, authenticate, requireBuyer, orderRouter); // /checkout/*, /orders/*
  // requireWritableSupplier runs AFTER loadSupplierOrg (it reads the profile it
  // attaches) and blocks writes from a SUSPENDED/REJECTED/INACTIVE supplier.
  // Without it, suspending a supplier changed a database field and nothing
  // else — they kept editing their profile and bank details.
  app.use(`${API}/sellers/rfqs`, authenticate, requireSeller, loadSupplierOrg, requireWritableSupplier, sellerRfqRouter);
  app.use(`${API}/sellers`, authenticate, requireSeller, loadSupplierOrg, requireWritableSupplier, sellerRouter);
  // RFQ -> Quotation -> Order. These routers authenticate internally (and the
  // admin one also requires the admin role), so they mount without a guard here.
  app.use(`${API}/rfqs`, rfqRouter);
  app.use(`${API}/quotations`, quotationRouter);
  app.use(`${API}/admin/rfqs`, adminRfqRouter);
  // Field sales: the rep portal, and admin management of reps.
  app.use(`${API}/sales`, authenticate, requireSalesperson, salesRouter);
  app.use(`${API}/admin/sales`, authenticate, requireAdmin, adminSalesRouter);
  // Returns & recycling: customer-created, admin-processed.
  app.use(`${API}/returns`, authenticate, requireBuyer, returnsRouter);
  app.use(`${API}/admin/returns`, authenticate, requireAdmin, adminReturnsRouter);
  app.use(`${API}/admin/recycling`, authenticate, requireAdmin, adminRecyclingRouter);
  app.use(`${API}/admin/recycling`, authenticate, requireAdmin, adminPickupRouter);
  // Waste collection partners: only their own assigned pickups.
  app.use(`${API}/collector`, authenticate, requireRole("collection_partner"), collectorRouter);
  app.use(`${API}/admin/eco-credits`, authenticate, requireAdmin, adminEcoCreditsRouter);
  app.use(`${API}/admin/startup-hand`, authenticate, requireAdmin, adminStartupHandRouter);
  app.use(`${API}/admin/marketplace`, authenticate, requireAdmin, adminMarketplaceRouter);
  app.use(`${API}/admin/whatsapp`, authenticate, requireAdmin, adminWhatsAppRouter);

  // Admin settings (payment methods, notifications) + payment requests.
  app.use(`${API}/admin/settings`, authenticate, requireAdmin, adminSettingsRouter);
  app.use(`${API}/admin/banners`, authenticate, requireAdmin, adminBannersRouter);
  app.use(`${API}/admin/payment-requests`, authenticate, requireAdmin, adminPaymentRequestsRouter);
  app.use(`${API}/admin/coupons`, authenticate, requireAdmin, adminCouponsRouter);
  app.use(`${API}/admin/campaigns`, authenticate, requireAdmin, adminCampaignsRouter);
  app.use(`${API}/admin`, authenticate, requireAdmin, adminRouter);

  // 404 for unknown API routes
  app.use(API, (_req, res) => res.status(404).json({ success: false, error: "Route not found", code: "NOT_FOUND" }));

  app.use(errorHandler);
  return app;
}
