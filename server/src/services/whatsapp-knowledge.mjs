// Admin-managed knowledge for the WhatsApp assistant.
//
//   FACT     business information (policies, services, contact details)
//   FAQ      a customer question with its approved answer
//   EXAMPLE  a corrected assistant reply, used as a few-shot example
//
// The improvement loop is controlled: a correction is created INACTIVE from a
// real assistant reply, and only an admin's approval makes the assistant use
// it. Customer messages never become knowledge on their own. Entries are
// re-embedded automatically when edited (the vector cache keys on updatedAt).
import { z } from "zod";
import { prisma } from "../lib/prisma.mjs";
import { badRequest, conflict, notFound } from "../lib/http.mjs";
import { recordEvent } from "./events.mjs";

const KINDS = ["FACT", "FAQ", "EXAMPLE"];
const MAX_CONTENT = 4000;
const MAX_QUESTION = 1000;
const TITLE_QUESTION_CHARS = 60;

const baseSchema = z.object({
  title: z.string().trim().min(3).max(120),
  kind: z.enum(["FACT", "FAQ"]).default("FACT"),
  question: z.string().trim().min(3).max(MAX_QUESTION).nullable().optional(),
  content: z.string().trim().min(10).max(MAX_CONTENT),
  active: z.boolean().optional(),
}).strict();
const createSchema = baseSchema.refine((v) => v.kind !== "FAQ" || v.question, { message: "An FAQ needs the customer question", path: ["question"] });
const updateSchema = baseSchema.omit({ kind: true }).partial().strict();

export async function listKnowledge(query = {}) {
  const kind = KINDS.includes(query?.kind) ? query.kind : undefined;
  return prisma.whatsAppKnowledge.findMany({
    where: kind ? { kind } : {},
    orderBy: [{ active: "desc" }, { kind: "asc" }, { updatedAt: "desc" }],
  });
}

async function assertTitleFree(title, exceptId = null) {
  const clash = await prisma.whatsAppKnowledge.findFirst({ where: { title, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true } });
  if (clash) throw conflict("An entry with this title already exists", "DUPLICATE_TITLE");
}

export async function createKnowledge(adminId, input) {
  const p = createSchema.parse(input ?? {});
  await assertTitleFree(p.title);
  const row = await prisma.whatsAppKnowledge.create({ data: { ...p, question: p.question ?? null, updatedById: adminId } });
  await recordEvent({ eventType: "whatsapp.knowledge.created", actorId: adminId, entityType: "WhatsAppKnowledge", entityId: row.id, metadata: { title: row.title, kind: row.kind } });
  return row;
}

/** Edit an entry. Activating a correction is its approval, and records who approved it. */
export async function updateKnowledge(adminId, id, input) {
  const p = updateSchema.parse(input ?? {});
  const existing = await prisma.whatsAppKnowledge.findUnique({ where: { id }, select: { id: true, kind: true, active: true } });
  if (!existing) throw notFound("Knowledge entry not found");
  if (p.title) await assertTitleFree(p.title, id);
  const approving = existing.kind === "EXAMPLE" && p.active === true && !existing.active;
  const row = await prisma.whatsAppKnowledge.update({
    where: { id },
    data: { ...p, updatedById: adminId, ...(approving ? { approvedById: adminId, approvedAt: new Date() } : {}) },
  });
  await recordEvent({
    eventType: approving ? "whatsapp.knowledge.approved" : "whatsapp.knowledge.updated", actorId: adminId,
    entityType: "WhatsAppKnowledge", entityId: id, metadata: { fields: Object.keys(p), kind: existing.kind },
  });
  return row;
}

/** Only an unapproved correction can be deleted (rejected); facts and FAQs are deactivated instead. */
export async function deleteKnowledge(adminId, id) {
  const existing = await prisma.whatsAppKnowledge.findUnique({ where: { id }, select: { id: true, kind: true, active: true, title: true } });
  if (!existing) throw notFound("Knowledge entry not found");
  if (existing.kind !== "EXAMPLE" || existing.active) throw badRequest("Only a correction that is not approved can be deleted. Turn other entries off instead.", "NOT_DELETABLE");
  await prisma.whatsAppKnowledge.delete({ where: { id } });
  await recordEvent({ eventType: "whatsapp.knowledge.rejected", actorId: adminId, entityType: "WhatsAppKnowledge", entityId: id, metadata: { title: existing.title } });
  return { deleted: true };
}

/** The customer text an assistant reply answered. */
async function questionFor(message) {
  const answeredId = message.raw?.answers;
  const answered = answeredId ? await prisma.whatsAppMessage.findUnique({ where: { id: answeredId }, select: { body: true } }) : null;
  if (answered?.body) return answered.body;
  const before = await prisma.whatsAppMessage.findFirst({
    where: { conversationId: message.conversationId, direction: "INBOUND", createdAt: { lte: message.createdAt }, body: { not: null } },
    orderBy: { createdAt: "desc" }, select: { body: true },
  });
  return before?.body ?? null;
}

const correctionSchema = z.object({ answer: z.string().trim().min(2).max(MAX_CONTENT) }).strict();

/**
 * Staff correct an assistant reply. Creates an INACTIVE example (question =
 * what the customer asked, content = the right answer) for review; nothing is
 * sent to the customer and the assistant does not use it until approved.
 */
export async function createCorrection(adminId, messageId, input) {
  const { answer } = correctionSchema.parse(input ?? {});
  const message = await prisma.whatsAppMessage.findUnique({ where: { id: messageId } });
  if (!message || message.sender !== "BOT") throw notFound("Assistant message not found");
  const question = await questionFor(message);
  if (!question) throw badRequest("This reply does not answer a customer text, so it cannot become an example.", "NO_QUESTION");
  const existing = await prisma.whatsAppKnowledge.findFirst({ where: { kind: "EXAMPLE", sourceMessageId: messageId }, select: { id: true } });
  if (existing) throw conflict("This reply already has a correction. Edit that one instead.", "DUPLICATE_CORRECTION");
  const row = await prisma.whatsAppKnowledge.create({
    data: {
      kind: "EXAMPLE", active: false, sourceMessageId: messageId, updatedById: adminId,
      title: `Correction ${messageId.slice(-6)}: ${question.replace(/\s+/g, " ").slice(0, TITLE_QUESTION_CHARS)}`,
      question: question.slice(0, MAX_QUESTION), content: answer,
    },
  });
  await recordEvent({ eventType: "whatsapp.knowledge.correction", actorId: adminId, entityType: "WhatsAppKnowledge", entityId: row.id, metadata: { messageId } });
  return row;
}
