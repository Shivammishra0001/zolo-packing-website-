-- WhatsApp assistant: reply metrics + admin knowledge base. Additive only.

-- AlterTable
ALTER TABLE "WhatsAppMessage" ADD COLUMN     "guard" TEXT,
ADD COLUMN     "intent" TEXT,
ADD COLUMN     "language" TEXT,
ADD COLUMN     "latencyMs" INTEGER,
ADD COLUMN     "model" TEXT;

-- CreateTable
CREATE TABLE "WhatsAppKnowledge" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppKnowledge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppKnowledge_title_key" ON "WhatsAppKnowledge"("title");

-- CreateIndex
CREATE INDEX "WhatsAppKnowledge_active_idx" ON "WhatsAppKnowledge"("active");
