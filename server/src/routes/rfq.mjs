// RFQ + Quotation routes.
//   /api/v1/rfqs/*        buyer-owned (authenticated)
//   /api/v1/quotations/*  buyer responds to quotations
//   /api/v1/admin/rfqs/*  admin queue + pricing
//
// Ownership is enforced in the service by querying on { id, userId }: a
// foreign RFQ returns null and 404s here rather than 403ing, so the API never
// confirms that someone else's RFQ number exists.
import { Router } from "express";
import { ok, wrap } from "../lib/http.mjs";
import { authenticate, requireAdmin } from "../middleware/auth.mjs";
import * as rfq from "../services/rfq.mjs";
import { assist as rfqAssist } from "../services/rfq-assist.mjs";
import * as chat from "../services/chat.mjs";
import { emitToRfq, emitUnread } from "../realtime/chat-gateway.mjs";

const notFound = (res) => res.status(404).json({ success: false, error: "Not found", code: "NOT_FOUND" });

// ---- Buyer ---------------------------------------------------------------
export const rfqRouter = Router();
rfqRouter.use(authenticate);

rfqRouter.get("/", wrap(async (req, res) => ok(res, { rfqs: await rfq.listMyRfqs(req.user.id, { status: req.query.status }) })));

rfqRouter.post("/", wrap(async (req, res) => {
  const { items, title, notes, requiredBy, ship, submit, autoMatch } = req.body ?? {};
  ok(res, await rfq.createRfq(req.user.id, { items, title, notes, requiredBy, ship, submit: submit !== false, autoMatch: autoMatch !== false }), 201);
}));

// Rule-based packaging assistant — returns EDITABLE suggestions, never submits.
// Declared before "/:id" so the literal path is matched first.
rfqRouter.post("/assist", wrap(async (req, res) => {
  ok(res, await rfqAssist(req.body?.prompt ?? ""));
}));

rfqRouter.get("/:id", wrap(async (req, res) => {
  const found = await rfq.getMyRfq(req.user.id, req.params.id);
  return found ? ok(res, found) : notFound(res);
}));

// Submit a DRAFT (created with submit:false so requirement sheets could be
// attached first). Triggers admin notification + matching + owner WhatsApp.
rfqRouter.post("/:id/submit", wrap(async (req, res) => {
  const updated = await rfq.submitMyRfq(req.user.id, req.params.id);
  return updated ? ok(res, updated) : notFound(res);
}));

rfqRouter.post("/:id/cancel", wrap(async (req, res) => {
  const updated = await rfq.cancelMyRfq(req.user.id, req.params.id);
  return updated ? ok(res, updated) : notFound(res);
}));

// ---- Requirement sheets (buyer-owned attachments) -------------------------
import * as rfqFiles from "../services/rfq-files.mjs";

/** Stream file bytes with the right headers for view/download. */
function sendFile(res, { buffer, fileName, mimeType }) {
  res.setHeader("Content-Type", mimeType);
  res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(fileName)}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(buffer);
}

rfqRouter.get("/:id/files", wrap(async (req, res) => {
  ok(res, { files: await rfqFiles.listMine(req.user.id, req.params.id) });
}));

rfqRouter.post("/:id/files", wrap(async (req, res) => {
  ok(res, await rfqFiles.attach(req.user.id, req.params.id, req.body ?? {}), 201);
}));

rfqRouter.get("/:id/files/:fileId/download", wrap(async (req, res) => {
  sendFile(res, await rfqFiles.readFile({ kind: "buyer", userId: req.user.id }, req.params.id, req.params.fileId));
}));

rfqRouter.delete("/:id/files/:fileId", wrap(async (req, res) => {
  ok(res, await rfqFiles.removeMine(req.user.id, req.params.id, req.params.fileId));
}));

// ---- Customer <-> Admin negotiation chat ---------------------------------
// The same handlers back both the buyer (/rfqs) and admin (/admin/rfqs)
// routers; chat.* gates every call by the AUTHENTICATED user's role, so a
// buyer only reaches their own RFQ thread and an admin reaches any.
function registerChatRoutes(router) {
  router.get("/:id/chat", wrap(async (req, res) => {
    ok(res, await chat.listMessages(req.user, req.params.id, { before: req.query.before, limit: req.query.limit }));
  }));

  router.get("/:id/chat/context", wrap(async (req, res) => {
    const ctx = await chat.chatContext(req.user, req.params.id);
    delete ctx._rfq;
    ok(res, ctx);
  }));

  router.post("/:id/chat", wrap(async (req, res) => {
    const msg = await chat.postMessage(req.user, req.params.id, { body: req.body?.body });
    emitToRfq(req.params.id, "new_message", msg);
    emitUnread(req.params.id).catch(() => {});
    ok(res, msg, 201);
  }));

  router.post("/:id/chat/read", wrap(async (req, res) => {
    const r = await chat.markRead(req.user, req.params.id);
    emitToRfq(req.params.id, "message_read", { rfqId: req.params.id, by: req.user.id });
    emitUnread(req.params.id).catch(() => {});
    ok(res, r);
  }));

  router.post("/:id/chat/attachments", wrap(async (req, res) => {
    const msg = await chat.attachAndPost(req.user, req.params.id, req.body ?? {});
    emitToRfq(req.params.id, "new_message", msg);
    emitUnread(req.params.id).catch(() => {});
    ok(res, msg, 201);
  }));
}
// Batch unread counts for the buyer's own RFQ admin threads (badges). Declared
// as a 2-segment literal so it never collides with GET "/:id".
rfqRouter.get("/chat/unread-counts", wrap(async (req, res) => {
  ok(res, { counts: await chat.unreadCountsForBuyer(req.user) });
}));
registerChatRoutes(rfqRouter);

// ---- Buyer responds to a quotation ---------------------------------------
export const quotationRouter = Router();
quotationRouter.use(authenticate);

quotationRouter.post("/:id/accept", wrap(async (req, res) => {
  const result = await rfq.acceptQuotation(req.user.id, req.params.id);
  return result ? ok(res, result, 201) : notFound(res);
}));

quotationRouter.post("/:id/respond", wrap(async (req, res) => {
  const { action, message } = req.body ?? {};
  const updated = await rfq.respondToQuotation(req.user.id, req.params.id, { action, message });
  return updated ? ok(res, updated) : notFound(res);
}));

// ---- Admin ---------------------------------------------------------------
export const adminRfqRouter = Router();
adminRfqRouter.use(authenticate, requireAdmin);

adminRfqRouter.get("/", wrap(async (req, res) => {
  const { status, q, source, take, skip } = req.query;
  ok(res, await rfq.adminListRfqs({ status, q, source, take, skip }));
}));

adminRfqRouter.get("/:id", wrap(async (req, res) => {
  const found = await rfq.adminGetRfq(req.params.id);
  return found ? ok(res, found) : notFound(res);
}));

adminRfqRouter.post("/:id/review", wrap(async (req, res) => {
  const updated = await rfq.adminMarkUnderReview(req.user.id, req.params.id);
  return updated ? ok(res, updated) : notFound(res);
}));

adminRfqRouter.post("/:id/quotations", wrap(async (req, res) => {
  ok(res, await rfq.adminCreateQuotation(req.user.id, req.params.id, req.body ?? {}), 201);
}));

// Admin reads any RFQ's requirement sheet; requireAdmin on the router is the gate.
adminRfqRouter.get("/:id/files/:fileId/download", wrap(async (req, res) => {
  sendFile(res, await rfqFiles.readFile({ kind: "admin" }, req.params.id, req.params.fileId));
}));

// ---- Admin negotiation chat ----------------------------------------------
// Inbox path is two segments so it never collides with GET "/:id".
adminRfqRouter.get("/chat/inbox", wrap(async (req, res) => {
  ok(res, await chat.adminInbox(req.user, { sort: req.query.sort }));
}));

// Reuse the same per-RFQ chat handlers (chat.* re-checks admin access).
registerChatRoutes(adminRfqRouter);

// Admin sends a REVISED QUOTATION that appears as a quote card in the chat.
// Creates a real Quotation (existing versioning) then a QUOTE message.
adminRfqRouter.post("/:id/chat/quote", wrap(async (req, res) => {
  const quotation = await rfq.adminCreateQuotation(req.user.id, req.params.id, { ...(req.body ?? {}), send: true });
  const msg = await chat.postQuoteCard(req.user, req.params.id, quotation.id, req.body?.note);
  emitToRfq(req.params.id, "new_message", msg);
  emitToRfq(req.params.id, "quote_sent", { rfqId: req.params.id, quotationId: quotation.id });
  emitUnread(req.params.id).catch(() => {});
  ok(res, { quotation, message: msg }, 201);
}));

// ---- Marketplace: seller leads, competing quotes, messaging --------------
// Mounted at /api/v1/sellers/rfqs (seller) and extended onto the buyer routers.
// supplierId ALWAYS comes from req.supplierProfile — never from the body — so
// a seller cannot act as one of their rivals.
import * as marketplace from "../services/marketplace.mjs";

export const sellerRfqRouter = Router();

sellerRfqRouter.get("/", wrap(async (req, res) => {
  ok(res, { leads: await marketplace.listSellerLeads(req.supplierProfile.id, { status: req.query.status }) });
}));

sellerRfqRouter.post("/:rfqId/view", wrap(async (req, res) => {
  const m = await marketplace.markLeadViewed(req.supplierProfile.id, req.params.rfqId);
  return m ? ok(res, m) : notFound(res);
}));

sellerRfqRouter.post("/:rfqId/decline", wrap(async (req, res) => {
  const m = await marketplace.declineLead(req.supplierProfile.id, req.params.rfqId);
  return m ? ok(res, m) : notFound(res);
}));

sellerRfqRouter.post("/:rfqId/quote", wrap(async (req, res) => {
  ok(res, await marketplace.sellerSubmitQuote(req.supplierProfile.id, req.user.id, req.params.rfqId, req.body ?? {}), 201);
}));

// An invited seller reads the buyer's requirement sheet for that lead only.
sellerRfqRouter.get("/:rfqId/files/:fileId/download", wrap(async (req, res) => {
  sendFile(res, await rfqFiles.readFile({ kind: "seller", supplierId: req.supplierProfile.id }, req.params.rfqId, req.params.fileId));
}));

// ---- Messaging (buyer or invited seller) ---------------------------------
quotationRouter.get("/:id/history", wrap(async (req, res) => {
  ok(res, { versions: await marketplace.quoteHistory(req.params.id) });
}));

rfqRouter.get("/:id/messages", wrap(async (req, res) => {
  const msgs = await marketplace.listMessages(req.user, req.params.id, req.query.supplierId);
  return msgs ? ok(res, { messages: msgs }) : notFound(res);
}));

rfqRouter.post("/:id/messages", wrap(async (req, res) => {
  ok(res, await marketplace.postMessage(req.user, req.params.id, req.body ?? {}), 201);
}));

// Admin can re-run matching if the first fan-out found nobody.
adminRfqRouter.post("/:id/match", wrap(async (req, res) => {
  ok(res, await marketplace.matchRfqToSuppliers(req.params.id));
}));

// ---- Saved requirement profiles (buyer) ---------------------------------
import * as saved from "../services/saved-requirements.mjs";

rfqRouter.get("/saved/list", wrap(async (req, res) => {
  ok(res, { requirements: await saved.listMine(req.user.id) });
}));

rfqRouter.post("/saved", wrap(async (req, res) => {
  ok(res, await saved.save(req.user.id, req.body ?? {}), 201);
}));

rfqRouter.delete("/saved/:id", wrap(async (req, res) => {
  const removed = await saved.remove(req.user.id, req.params.id);
  return removed ? ok(res, { deleted: true }) : notFound(res);
}));
