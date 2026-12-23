-- WhatsApp waste pickup: AI photo quotes, pickup slots, service areas,
-- collection partners and assignments; optional cash rate on recycling rules.
-- Additive only. (A raw diff also proposed dropping the Marketing* tables,
-- which live outside the Prisma schema; those statements were removed.)

-- CreateEnum
CREATE TYPE "RecyclingPayoutStatus" AS ENUM ('NOT_APPLICABLE', 'DUE', 'PAID');

-- CreateEnum
CREATE TYPE "WasteQuoteStatus" AS ENUM ('ANALYSING', 'NEEDS_INFO', 'QUOTED', 'AWAITING_LOCATION', 'AWAITING_ADDRESS', 'AWAITING_SLOT', 'SCHEDULED', 'REJECTED', 'NOT_SERVICEABLE', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PickupAssignmentStatus" AS ENUM ('OFFERED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'COMPLETED');

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'collection_partner';

-- AlterTable
ALTER TABLE "RecyclingFile" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'CUSTOMER_PHOTO';

-- AlterTable
ALTER TABLE "RecyclingRequest" ADD COLUMN     "collectedAt" TIMESTAMP(3),
ADD COLUMN     "collectedById" TEXT,
ADD COLUMN     "customerConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "estimatedMaxGrams" INTEGER,
ADD COLUMN     "estimatedMinGrams" INTEGER,
ADD COLUMN     "payoutAmountMinor" INTEGER,
ADD COLUMN     "payoutPaidAt" TIMESTAMP(3),
ADD COLUMN     "payoutReference" TEXT,
ADD COLUMN     "payoutStatus" "RecyclingPayoutStatus" NOT NULL DEFAULT 'NOT_APPLICABLE',
ADD COLUMN     "pickupCodeHash" TEXT,
ADD COLUMN     "pickupLandmark" TEXT,
ADD COLUMN     "pickupLatitude" DOUBLE PRECISION,
ADD COLUMN     "pickupLongitude" DOUBLE PRECISION,
ADD COLUMN     "pickupSlotEndsAt" TIMESTAMP(3),
ADD COLUMN     "pickupSlotWindowId" TEXT,
ADD COLUMN     "rulePayoutPerUnitMinor" INTEGER,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'web';

-- AlterTable
ALTER TABLE "RecyclingRule" ADD COLUMN     "payoutPerUnitMinor" INTEGER;

-- CreateTable
CREATE TABLE "WasteQuote" (
    "id" TEXT NOT NULL,
    "quoteNumber" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "userId" TEXT,
    "status" "WasteQuoteStatus" NOT NULL DEFAULT 'ANALYSING',
    "photos" JSONB NOT NULL DEFAULT '[]',
    "analysis" JSONB,
    "analysisModel" TEXT,
    "analysisMs" INTEGER,
    "analysisAttempts" INTEGER NOT NULL DEFAULT 0,
    "analysisLeaseUntil" TIMESTAMP(3),
    "customerNotes" TEXT,
    "material" TEXT,
    "ruleId" TEXT,
    "unit" "RecyclingUnit",
    "creditsPerUnitX100" INTEGER,
    "payoutPerUnitMinor" INTEGER,
    "estimatedMinGrams" INTEGER,
    "estimatedMaxGrams" INTEGER,
    "creditsMin" INTEGER,
    "creditsMax" INTEGER,
    "payoutMinMinor" INTEGER,
    "payoutMaxMinor" INTEGER,
    "limitations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "addressText" TEXT,
    "landmark" TEXT,
    "serviceAreaId" TEXT,
    "slotDate" TIMESTAMP(3),
    "slotWindowId" TEXT,
    "slotOptions" JSONB,
    "recyclingRequestId" TEXT,
    "closedReason" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WasteQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickupServiceArea" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "centreLat" DOUBLE PRECISION NOT NULL,
    "centreLng" DOUBLE PRECISION NOT NULL,
    "radiusKm" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PickupServiceArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickupSlotWindow" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "weekdays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6]::INTEGER[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PickupSlotWindow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectorProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "whatsappNumber" TEXT NOT NULL,
    "vehicleType" TEXT NOT NULL,
    "capacityKg" INTEGER NOT NULL,
    "baseLat" DOUBLE PRECISION NOT NULL,
    "baseLng" DOUBLE PRECISION NOT NULL,
    "serviceRadiusKm" INTEGER NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectorProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickupAssignment" (
    "id" TEXT NOT NULL,
    "recyclingRequestId" TEXT NOT NULL,
    "collectorId" TEXT NOT NULL,
    "status" "PickupAssignmentStatus" NOT NULL DEFAULT 'OFFERED',
    "method" TEXT NOT NULL,
    "distanceKm" DOUBLE PRECISION,
    "assignedById" TEXT,
    "offeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PickupAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WasteQuote_quoteNumber_key" ON "WasteQuote"("quoteNumber");

-- CreateIndex
CREATE UNIQUE INDEX "WasteQuote_recyclingRequestId_key" ON "WasteQuote"("recyclingRequestId");

-- CreateIndex
CREATE INDEX "WasteQuote_conversationId_status_idx" ON "WasteQuote"("conversationId", "status");

-- CreateIndex
CREATE INDEX "WasteQuote_status_analysisLeaseUntil_idx" ON "WasteQuote"("status", "analysisLeaseUntil");

-- CreateIndex
CREATE UNIQUE INDEX "CollectorProfile_userId_key" ON "CollectorProfile"("userId");

-- CreateIndex
CREATE INDEX "PickupAssignment_recyclingRequestId_status_idx" ON "PickupAssignment"("recyclingRequestId", "status");

-- CreateIndex
CREATE INDEX "PickupAssignment_collectorId_status_idx" ON "PickupAssignment"("collectorId", "status");

-- CreateIndex
CREATE INDEX "PickupAssignment_status_expiresAt_idx" ON "PickupAssignment"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "RecyclingRequest_pickupScheduledFor_pickupSlotWindowId_idx" ON "RecyclingRequest"("pickupScheduledFor", "pickupSlotWindowId");

-- AddForeignKey
ALTER TABLE "RecyclingRequest" ADD CONSTRAINT "RecyclingRequest_pickupSlotWindowId_fkey" FOREIGN KEY ("pickupSlotWindowId") REFERENCES "PickupSlotWindow"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WasteQuote" ADD CONSTRAINT "WasteQuote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WasteQuote" ADD CONSTRAINT "WasteQuote_recyclingRequestId_fkey" FOREIGN KEY ("recyclingRequestId") REFERENCES "RecyclingRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectorProfile" ADD CONSTRAINT "CollectorProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupAssignment" ADD CONSTRAINT "PickupAssignment_recyclingRequestId_fkey" FOREIGN KEY ("recyclingRequestId") REFERENCES "RecyclingRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupAssignment" ADD CONSTRAINT "PickupAssignment_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "CollectorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

