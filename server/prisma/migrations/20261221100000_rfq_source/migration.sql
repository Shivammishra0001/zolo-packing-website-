-- WhatsApp sales leads reuse the RFQ table. Additive only.
ALTER TABLE "Rfq" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'web';
ALTER TABLE "Rfq" ADD COLUMN "sourceRef" TEXT;
CREATE UNIQUE INDEX "Rfq_sourceRef_key" ON "Rfq"("sourceRef");
CREATE INDEX "Rfq_source_idx" ON "Rfq"("source");
