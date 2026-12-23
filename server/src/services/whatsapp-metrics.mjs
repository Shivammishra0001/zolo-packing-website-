// Assistant performance for the admin dashboard, computed from stored rows
// only. Nothing is estimated: customer satisfaction is reported as not
// collected because no rating is asked for yet.
import { z } from "zod";
import { prisma } from "../lib/prisma.mjs";
import { LEAD_STAGES } from "./whatsapp-leads.mjs";
import { REWRITTEN_PREFIX as REWRITTEN } from "./whatsapp-agent.mjs";

const DAY_MS = 86_400_000;
const MAX_SAMPLES = 5000;

const percentile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : null);

const querySchema = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });

export async function assistantMetrics(query) {
  const { days } = querySchema.parse(query ?? {});
  const since = new Date(Date.now() - days * DAY_MS);
  const now = new Date();
  const [replies, guarded, rewritten, unavailable, active, waiting, followUps, handoffs, stages, openTickets, resolved, pending, approved] = await Promise.all([
    // Model-written replies only (flow and template messages carry no model).
    prisma.whatsAppMessage.findMany({ where: { sender: "BOT", model: { not: null }, latencyMs: { not: null }, createdAt: { gte: since } }, select: { latencyMs: true }, orderBy: { createdAt: "desc" }, take: MAX_SAMPLES }),
    prisma.whatsAppMessage.count({ where: { sender: "BOT", guard: { not: null }, NOT: [{ guard: "ai_unavailable" }, { guard: { startsWith: REWRITTEN } }], createdAt: { gte: since } } }),
    prisma.whatsAppMessage.count({ where: { sender: "BOT", guard: { startsWith: REWRITTEN }, createdAt: { gte: since } } }),
    prisma.whatsAppMessage.count({ where: { sender: "BOT", guard: "ai_unavailable", createdAt: { gte: since } } }),
    prisma.whatsAppConversation.count({ where: { lastInboundAt: { gte: since } } }),
    prisma.whatsAppConversation.count({ where: { mode: "HUMAN" } }),
    prisma.whatsAppConversation.count({ where: { followUpAt: { lte: now } } }),
    prisma.auditLog.count({ where: { eventType: "whatsapp.handoff", createdAt: { gte: since } } }),
    prisma.whatsAppConversation.groupBy({ by: ["leadStage"], _count: { _all: true } }),
    prisma.supportTicket.groupBy({ by: ["category"], where: { status: { in: ["OPEN", "IN_PROGRESS"] } }, _count: { _all: true } }),
    prisma.supportTicket.count({ where: { resolvedAt: { gte: since } } }),
    prisma.whatsAppKnowledge.count({ where: { kind: "EXAMPLE", active: false } }),
    prisma.whatsAppKnowledge.count({ where: { kind: "EXAMPLE", active: true } }),
  ]);
  const latencies = replies.map((r) => r.latencyMs).sort((a, b) => a - b);
  const funnel = Object.fromEntries(LEAD_STAGES.map((s) => [s, stages.find((x) => x.leadStage === s)?._count._all ?? 0]));
  const leads = LEAD_STAGES.filter((s) => s !== "NEW_INQUIRY").reduce((n, s) => n + funnel[s], 0);
  return {
    days,
    replies: {
      count: latencies.length,
      p50Ms: percentile(latencies, 0.5), p90Ms: percentile(latencies, 0.9),
      avgMs: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null,
      guardReplaced: guarded, rewritten, aiUnavailable: unavailable,
    },
    conversations: { active, waitingForPerson: waiting, followUpsDue: followUps, handoffs },
    funnel,
    conversion: { leads, won: funnel.ORDER_CONFIRMED, rate: leads ? funnel.ORDER_CONFIRMED / leads : null },
    tickets: { open: openTickets.reduce((n, t) => n + t._count._all, 0), byCategory: Object.fromEntries(openTickets.map((t) => [t.category, t._count._all])), resolved },
    corrections: { pending, approved },
    satisfaction: null,
  };
}
