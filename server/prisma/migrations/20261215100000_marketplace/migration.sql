-- Zolo Marketplace: micro-business listings + two optional application fields.
-- Additive only. (The retired AdSens Marketing* tables are intentionally not touched.)

-- CreateEnum
CREATE TYPE "MarketplaceBusinessStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'HIDDEN');

-- AlterTable
ALTER TABLE "EntrepreneurApplication" ADD COLUMN     "listingConsentAt" TIMESTAMP(3),
ADD COLUMN     "womenLed" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "MarketplaceBusiness" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "description" TEXT,
    "womenLed" BOOLEAN NOT NULL DEFAULT false,
    "status" "MarketplaceBusinessStatus" NOT NULL DEFAULT 'DRAFT',
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketplaceBusiness_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketplaceProduct" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "priceMinor" INTEGER,
    "imageKey" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketplaceProduct_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketplaceBusiness_slug_key" ON "MarketplaceBusiness"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "MarketplaceBusiness_applicationId_key" ON "MarketplaceBusiness"("applicationId");

-- CreateIndex
CREATE INDEX "MarketplaceBusiness_status_category_idx" ON "MarketplaceBusiness"("status", "category");

-- CreateIndex
CREATE INDEX "MarketplaceBusiness_status_state_idx" ON "MarketplaceBusiness"("status", "state");

-- CreateIndex
CREATE INDEX "MarketplaceBusiness_ownerId_idx" ON "MarketplaceBusiness"("ownerId");

-- CreateIndex
CREATE INDEX "MarketplaceProduct_businessId_isActive_sortOrder_idx" ON "MarketplaceProduct"("businessId", "isActive", "sortOrder");

-- AddForeignKey
ALTER TABLE "MarketplaceBusiness" ADD CONSTRAINT "MarketplaceBusiness_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "EntrepreneurApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketplaceBusiness" ADD CONSTRAINT "MarketplaceBusiness_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketplaceProduct" ADD CONSTRAINT "MarketplaceProduct_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "MarketplaceBusiness"("id") ON DELETE CASCADE ON UPDATE CASCADE;

