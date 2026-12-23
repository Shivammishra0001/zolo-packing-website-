-- WhatsApp AI agent: lead stage + requirement memory on conversations,
-- knowledge kinds (fact / FAQ / approved example), versioned agent settings
-- and support tickets. Additive only.

-- CreateEnum
CREATE TYPE "WhatsAppLeadStage" AS ENUM ('NEW_INQUIRY', 'REQUIREMENT_IDENTIFIED', 'QUALIFIED_LEAD', 'PRODUCTS_RECOMMENDED', 'QUOTATION_REQUESTED', 'QUOTATION_SHARED', 'NEGOTIATION', 'ORDER_CONFIRMED', 'FOLLOW_UP_REQUIRED', 'CLOSED_LOST');

-- CreateEnum
CREATE TYPE "WhatsAppKnowledgeKind" AS ENUM ('FACT', 'FAQ', 'EXAMPLE');

-- CreateEnum
CREATE TYPE "SupportTicketCategory" AS ENUM ('ORDER_STATUS', 'DELIVERY', 'WRONG_ITEM', 'DAMAGED', 'BILLING', 'PRODUCT_COMPLAINT', 'CANCELLATION', 'REFUND', 'PAYMENT_DISPUTE', 'OTHER');

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- AlterTable
ALTER TABLE "WhatsAppBotSetting" ADD COLUMN     "activeVersion" INTEGER,
ADD COLUMN     "escalation" JSONB,
ADD COLUMN     "salesPolicy" TEXT;

-- AlterTable
ALTER TABLE "WhatsAppConversation" ADD COLUMN     "followUpAt" TIMESTAMP(3),
ADD COLUMN     "leadStage" "WhatsAppLeadStage" NOT NULL DEFAULT 'NEW_INQUIRY',
ADD COLUMN     "leadStageAt" TIMESTAMP(3),
ADD COLUMN     "profile" JSONB,
ADD COLUMN     "profileUpdatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "WhatsAppKnowledge" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "kind" "WhatsAppKnowledgeKind" NOT NULL DEFAULT 'FACT',
ADD COLUMN     "question" TEXT,
ADD COLUMN     "sourceMessageId" TEXT;

-- CreateTable
CREATE TABLE "WhatsAppAgentVersion" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "instructions" TEXT,
    "salesPolicy" TEXT,
    "escalation" JSONB NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppAgentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "ticketNumber" TEXT NOT NULL,
    "conversationId" TEXT,
    "userId" TEXT,
    "orderId" TEXT,
    "category" "SupportTicketCategory" NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "summary" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'whatsapp',
    "assignedToId" TEXT,
    "resolution" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppAgentVersion_version_key" ON "WhatsAppAgentVersion"("version");

-- CreateIndex
CREATE UNIQUE INDEX "SupportTicket_ticketNumber_key" ON "SupportTicket"("ticketNumber");

-- CreateIndex
CREATE INDEX "SupportTicket_status_createdAt_idx" ON "SupportTicket"("status", "createdAt");

-- CreateIndex
CREATE INDEX "SupportTicket_conversationId_idx" ON "SupportTicket"("conversationId");

-- CreateIndex
CREATE INDEX "SupportTicket_userId_idx" ON "SupportTicket"("userId");

-- CreateIndex
CREATE INDEX "WhatsAppConversation_leadStage_idx" ON "WhatsAppConversation"("leadStage");

-- CreateIndex
CREATE INDEX "WhatsAppKnowledge_kind_active_idx" ON "WhatsAppKnowledge"("kind", "active");

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WhatsAppConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
