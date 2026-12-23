// Support tickets: customer problems the assistant cannot settle itself
// (damaged or wrong goods, delivery, billing, refunds, payment disputes).
//
// The model only classifies the message; the backend decides whether a ticket
// is opened, numbers it, and links an order ONLY when that order belongs to the
// customer's own account. A ticket is an internal work item: it promises the
// customer nothing beyond "our team will look into it".
import { z } from "zod";
import { prisma } from "../lib/prisma.mjs";
import { notFound } from "../lib/http.mjs";
import { recordEvent } from "./events.mjs";
import { TICKET_CATEGORIES } from "./whatsapp-agent-config.mjs";

const STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];
const OPEN_STATUSES = ["OPEN", "IN_PROGRESS"];
const HIGH_PRIORITY = new Set(["PAYMENT_DISPUTE", "DAMAGED", "WRONG_ITEM", "REFUND"]);
const MAX_SUMMARY = 1000;
const FIRST_NUMBER = 1001;
const NUMBER_RETRIES = 3;
const ORDER_REF = /\bORD-[A-Z0-9-]+/i;

const isUniqueViolation = (e) => e?.code === "P2002";

async function nextTicketNumber(tx) {
  const last = await tx.supportTicket.findFirst({ orderBy: { createdAt: "desc" }, select: { ticketNumber: true } });
  const n = last ? Number(last.ticketNumber.replace(/\D/g, "")) : NaN;
  return `TKT-${Number.isFinite(n) && n >= FIRST_NUMBER ? n + 1 : FIRST_NUMBER}`;
}

/** The customer's own order named in the message, or null. Someone else's order is never linked. */
async function ownOrderId(userId, text) {
  const ref = ORDER_REF.exec(text ?? "")?.[0];
  if (!ref || !userId) return null;
  const order = await prisma.order.findFirst({ where: { orderNumber: ref.toUpperCase(), userId }, select: { id: true } });
  return order?.id ?? null;
}

/**
 * Open a ticket for a conversation, or return the one already open for the
 * same problem (a customer repeating a complaint does not get a second number).
 * @returns {{ ticket, created: boolean }}
 */
export async function openTicket(conversation, { category, summary, priority = null }) {
  const cat = TICKET_CATEGORIES.includes(category) ? category : "OTHER";
  const existing = await prisma.supportTicket.findFirst({
    where: { conversationId: conversation.id, category: cat, status: { in: OPEN_STATUSES } },
    orderBy: { createdAt: "desc" },
  });
  if (existing) return { ticket: existing, created: false };
  const text = String(summary ?? "").trim().slice(0, MAX_SUMMARY) || "(no text)";
  const orderId = await ownOrderId(conversation.userId, text);
  for (let attempt = 1; ; attempt += 1) {
    try {
      const ticket = await prisma.$transaction(async (tx) => tx.supportTicket.create({
        data: {
          ticketNumber: await nextTicketNumber(tx), conversationId: conversation.id, userId: conversation.userId ?? null, orderId,
          category: cat, priority: priority ?? (HIGH_PRIORITY.has(cat) ? "high" : "normal"), summary: text,
        },
      }));
      await recordEvent({ eventType: "support.ticket_opened", entityType: "SupportTicket", entityId: ticket.id, metadata: { ticketNumber: ticket.ticketNumber, category: cat, source: "whatsapp" } });
      return { ticket, created: true };
    } catch (e) {
      // Two tickets numbered at the same moment: take the next number.
      if (!isUniqueViolation(e) || attempt >= NUMBER_RETRIES) throw e;
    }
  }
}

const listSchema = z.object({
  status: z.enum(STATUSES).optional(),
  category: z.enum(TICKET_CATEGORIES).optional(),
  conversationId: z.string().max(40).optional(),
  take: z.coerce.number().int().min(1).max(100).default(50),
  skip: z.coerce.number().int().min(0).default(0),
});

export async function listTickets(query) {
  const q = listSchema.parse(query ?? {});
  const where = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.category ? { category: q.category } : {}),
    ...(q.conversationId ? { conversationId: q.conversationId } : {}),
  };
  const [rows, total, open] = await Promise.all([
    prisma.supportTicket.findMany({
      where, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: q.take, skip: q.skip,
      include: { conversation: { select: { id: true, contactName: true, phone: true } } },
    }),
    prisma.supportTicket.count({ where }),
    prisma.supportTicket.count({ where: { status: { in: OPEN_STATUSES } } }),
  ]);
  return { rows, total, open };
}

const updateSchema = z.object({
  status: z.enum(STATUSES).optional(),
  priority: z.enum(["normal", "high"]).optional(),
  resolution: z.string().trim().max(MAX_SUMMARY).nullable().optional(),
}).strict();

export async function updateTicket(adminId, id, input) {
  const p = updateSchema.parse(input ?? {});
  const existing = await prisma.supportTicket.findUnique({ where: { id } });
  if (!existing) throw notFound("Ticket not found");
  const closing = p.status && ["RESOLVED", "CLOSED"].includes(p.status);
  const row = await prisma.supportTicket.update({
    where: { id },
    data: {
      ...p,
      ...(p.status === "IN_PROGRESS" && !existing.assignedToId ? { assignedToId: adminId } : {}),
      ...(closing && !existing.resolvedAt ? { resolvedAt: new Date() } : {}),
      ...(p.status && !closing ? { resolvedAt: null } : {}),
    },
  });
  await recordEvent({ eventType: "support.ticket_updated", actorId: adminId, entityType: "SupportTicket", entityId: id, metadata: { from: existing.status, to: row.status, fields: Object.keys(p) } });
  return row;
}
