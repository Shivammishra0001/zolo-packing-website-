// Admin → WhatsApp: the assistant (switches, test numbers, conversations,
// takeover) and template notifications (Meta status, enable/disable, retry,
// consent counts). Mounted behind authenticate + requireAdmin. Unknown ids are
// 404. The delivery log itself is GET /admin/settings/notifications/deliveries.
import { Router } from "express";
import { z } from "zod";
import { HttpError, badRequest, ok, wrap } from "../lib/http.mjs";
import { rateLimit } from "../middleware/rate-limit.mjs";
import * as bot from "../services/whatsapp-bot.mjs";
import * as knowledge from "../services/whatsapp-knowledge.mjs";
import * as notifications from "../services/whatsapp-notify/admin.mjs";
import { salesOverview } from "../services/whatsapp-sales.mjs";
import * as agentConfig from "../services/whatsapp-agent-config.mjs";
import * as tickets from "../services/support-tickets.mjs";
import { clearProfile } from "../services/whatsapp-memory.mjs";
import { setLeadStage } from "../services/whatsapp-leads.mjs";
import { assistantMetrics } from "../services/whatsapp-metrics.mjs";
import { setTemplateEnabled, syncTemplateStatuses } from "../services/whatsapp-templates/store.mjs";
import { KapsoTemplateError } from "../services/whatsapp-templates/kapso-templates.mjs";

const enabledSchema = z.object({ enabled: z.boolean() }).strict();

export const adminWhatsAppRouter = Router();

adminWhatsAppRouter.get("/settings", wrap(async (_req, res) => ok(res, await bot.getBotStatus())));
adminWhatsAppRouter.put("/settings", wrap(async (req, res) => {
  await bot.updateBotSettings(req.user.id, req.body);
  ok(res, await bot.getBotStatus());
}));

adminWhatsAppRouter.get("/conversations", wrap(async (req, res) => ok(res, await bot.listConversations(req.query))));
adminWhatsAppRouter.get("/conversations/:id", wrap(async (req, res) => ok(res, await bot.getConversation(req.params.id))));
adminWhatsAppRouter.patch("/conversations/:id", wrap(async (req, res) => ok(res, await bot.setConversationMode(req.user.id, req.params.id, req.body))));
adminWhatsAppRouter.post(
  "/conversations/:id/messages",
  rateLimit({ windowMs: 60_000, max: 30, keyFn: (req) => `wa-agent:${req.user.id}`, message: "Too many messages — wait a minute." }),
  wrap(async (req, res) => ok(res, await bot.sendAgentMessage(req.user.id, req.params.id, req.body), 201)),
);

adminWhatsAppRouter.patch("/conversations/:id/lead", wrap(async (req, res) => ok(res, await setLeadStage(req.user.id, req.params.id, req.body))));
adminWhatsAppRouter.delete("/conversations/:id/profile", wrap(async (req, res) => ok(res, await clearProfile(req.user.id, req.params.id))));

// ---- AI agent: configuration versions, knowledge, corrections, metrics -------
adminWhatsAppRouter.get("/agent", wrap(async (_req, res) => ok(res, await agentConfig.getAgentConfig())));
adminWhatsAppRouter.post("/agent/versions", wrap(async (req, res) => ok(res, await agentConfig.publishVersion(req.user.id, req.body), 201)));
adminWhatsAppRouter.post("/agent/versions/:version/activate", wrap(async (req, res) => ok(res, await agentConfig.activateVersion(req.user.id, req.params.version))));
adminWhatsAppRouter.get("/agent/metrics", wrap(async (req, res) => ok(res, await assistantMetrics(req.query))));

adminWhatsAppRouter.get("/knowledge", wrap(async (req, res) => ok(res, await knowledge.listKnowledge(req.query))));
adminWhatsAppRouter.post("/knowledge", wrap(async (req, res) => ok(res, await knowledge.createKnowledge(req.user.id, req.body), 201)));
adminWhatsAppRouter.patch("/knowledge/:id", wrap(async (req, res) => ok(res, await knowledge.updateKnowledge(req.user.id, req.params.id, req.body))));
adminWhatsAppRouter.delete("/knowledge/:id", wrap(async (req, res) => ok(res, await knowledge.deleteKnowledge(req.user.id, req.params.id))));
adminWhatsAppRouter.post("/messages/:id/correction", wrap(async (req, res) => ok(res, await knowledge.createCorrection(req.user.id, req.params.id, req.body), 201)));

// ---- support tickets -----------------------------------------------------------
adminWhatsAppRouter.get("/tickets", wrap(async (req, res) => ok(res, await tickets.listTickets(req.query))));
adminWhatsAppRouter.patch("/tickets/:id", wrap(async (req, res) => ok(res, await tickets.updateTicket(req.user.id, req.params.id, req.body))));

// ---- template notifications ---------------------------------------------------

adminWhatsAppRouter.get("/templates", wrap(async (_req, res) => ok(res, await notifications.templateOverview())));
adminWhatsAppRouter.post(
  "/templates/sync",
  // Reads from Kapso/Meta only; still bounded so a stuck button cannot hammer the API.
  rateLimit({ windowMs: 60_000, max: 6, keyFn: (req) => `wa-sync:${req.user.id}`, message: "Synced recently — wait a minute." }),
  wrap(async (_req, res) => {
    let stored;
    try {
      stored = await syncTemplateStatuses();
    } catch (e) {
      if (e instanceof KapsoTemplateError) throw new HttpError(502, `Could not read template status from Kapso: ${e.message}`, "PROVIDER_ERROR");
      throw e;
    }
    ok(res, { ...stored, ...(await notifications.templateOverview()) });
  }),
);
adminWhatsAppRouter.patch("/templates/:name", wrap(async (req, res) => {
  const parsed = enabledSchema.safeParse(req.body);
  if (!parsed.success) throw badRequest("Send { enabled: true | false }", "VALIDATION_ERROR");
  ok(res, await setTemplateEnabled(req.params.name, parsed.data.enabled, req.user.id));
}));
adminWhatsAppRouter.post("/deliveries/:id/retry", wrap(async (req, res) => ok(res, await notifications.retryFailedDelivery(req.params.id, req.user.id))));
// ---- sales: recommendations, WhatsApp quote/custom leads, conversions ----------
adminWhatsAppRouter.get("/sales", wrap(async (_req, res) => ok(res, await salesOverview())));

adminWhatsAppRouter.get("/consent", wrap(async (_req, res) => ok(res, await notifications.consentSummary())));
