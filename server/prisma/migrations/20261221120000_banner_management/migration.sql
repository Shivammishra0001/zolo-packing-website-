-- Banner management: MediaAsset + Banner + BannerRevision.
-- (Hand-trimmed: the generated diff also wanted to DROP the Marketing* tables,
-- which live outside schema.prisma. Those statements were removed.)

-- CreateEnum
CREATE TYPE "BannerPlacement" AS ENUM ('home_hero', 'marketplace', 'design_3d', 'rewards', 'category', 'promotion', 'services');

-- CreateEnum
CREATE TYPE "BannerMediaType" AS ENUM ('image', 'video');

-- CreateEnum
CREATE TYPE "BannerStatus" AS ENUM ('draft', 'published', 'archived');

-- CreateEnum
CREATE TYPE "BannerTextAlign" AS ENUM ('left', 'center', 'right');

-- CreateEnum
CREATE TYPE "MediaAssetKind" AS ENUM ('image', 'video');

-- CreateEnum
CREATE TYPE "MediaAssetStatus" AS ENUM ('queued', 'processing', 'ready', 'failed');

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "kind" "MediaAssetKind" NOT NULL,
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'queued',
    "originalName" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "purpose" TEXT,
    "tempPath" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "variants" JSONB,
    "outputBytes" INTEGER,
    "storageKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Banner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "placement" "BannerPlacement" NOT NULL,
    "categoryId" TEXT,
    "mediaType" "BannerMediaType" NOT NULL DEFAULT 'image',
    "desktopAssetId" TEXT,
    "tabletAssetId" TEXT,
    "mobileAssetId" TEXT,
    "posterAssetId" TEXT,
    "heading" TEXT,
    "description" TEXT,
    "ctaLabel" TEXT,
    "ctaUrl" TEXT,
    "altText" TEXT,
    "textAlign" "BannerTextAlign" NOT NULL DEFAULT 'left',
    "textColor" TEXT,
    "backgroundColor" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 6000,
    "startAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "status" "BannerStatus" NOT NULL DEFAULT 'draft',
    "live" JSONB,
    "version" INTEGER NOT NULL DEFAULT 0,
    "draftUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "updatedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Banner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BannerRevision" (
    "id" TEXT NOT NULL,
    "bannerId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "publishedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BannerRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MediaAsset_status_leaseUntil_idx" ON "MediaAsset"("status", "leaseUntil");

-- CreateIndex
CREATE INDEX "Banner_placement_status_displayOrder_idx" ON "Banner"("placement", "status", "displayOrder");

-- CreateIndex
CREATE INDEX "Banner_deletedAt_idx" ON "Banner"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BannerRevision_bannerId_version_key" ON "BannerRevision"("bannerId", "version");

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_desktopAssetId_fkey" FOREIGN KEY ("desktopAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_tabletAssetId_fkey" FOREIGN KEY ("tabletAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_mobileAssetId_fkey" FOREIGN KEY ("mobileAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_posterAssetId_fkey" FOREIGN KEY ("posterAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BannerRevision" ADD CONSTRAINT "BannerRevision_bannerId_fkey" FOREIGN KEY ("bannerId") REFERENCES "Banner"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Carry existing homepage_hero campaigns over as DRAFT banners so nothing an
-- admin made is lost when the hero moves from Campaigns to Banners. They are
-- NOT published: the storefront keeps showing exactly what it showed until an
-- admin reviews and publishes them. Idempotent (deterministic ids).
INSERT INTO "MediaAsset" ("id", "kind", "status", "originalName", "mime", "sizeBytes", "purpose", "variants", "updatedAt", "processedAt")
SELECT 'legacy_d_' || c."id", 'image', 'ready', 'campaign-image', 'image/*', 0, 'legacy',
       jsonb_build_object('image', jsonb_build_object('avif', '[]'::jsonb, 'webp', '[]'::jsonb, 'fallback', c."imageUrl", 'thumb', c."imageUrl")),
       NOW(), NOW()
FROM "Campaign" c JOIN "CampaignPlacement" p ON p."campaignId" = c."id" AND p."placement" = 'homepage_hero'
WHERE c."deletedAt" IS NULL AND c."imageUrl" IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "MediaAsset" ("id", "kind", "status", "originalName", "mime", "sizeBytes", "purpose", "variants", "updatedAt", "processedAt")
SELECT 'legacy_m_' || c."id", 'image', 'ready', 'campaign-mobile-image', 'image/*', 0, 'legacy',
       jsonb_build_object('image', jsonb_build_object('avif', '[]'::jsonb, 'webp', '[]'::jsonb, 'fallback', c."mobileImageUrl", 'thumb', c."mobileImageUrl")),
       NOW(), NOW()
FROM "Campaign" c JOIN "CampaignPlacement" p ON p."campaignId" = c."id" AND p."placement" = 'homepage_hero'
WHERE c."deletedAt" IS NULL AND c."imageUrl" IS NOT NULL AND c."mobileImageUrl" IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Banner" ("id", "name", "placement", "mediaType", "desktopAssetId", "mobileAssetId", "heading", "description",
                      "ctaLabel", "ctaUrl", "altText", "displayOrder", "startAt", "endAt", "status", "updatedAt")
SELECT 'legacy_' || c."id", c."name" || ' (from Campaigns)', 'home_hero', 'image', 'legacy_d_' || c."id",
       CASE WHEN c."mobileImageUrl" IS NOT NULL THEN 'legacy_m_' || c."id" END,
       CASE WHEN c."contentType" = 'image' THEN NULL ELSE c."title" END,
       CASE WHEN c."contentType" = 'image' THEN NULL ELSE c."description" END,
       c."buttonText",
       CASE c."ctaType" WHEN 'external' THEN c."ctaUrl" WHEN 'shop' THEN '/products' WHEN 'cart' THEN '/cart' END,
       c."imageAlt", c."priority", c."startAt", c."endAt", 'draft', NOW()
FROM "Campaign" c JOIN "CampaignPlacement" p ON p."campaignId" = c."id" AND p."placement" = 'homepage_hero'
WHERE c."deletedAt" IS NULL AND c."imageUrl" IS NOT NULL
ON CONFLICT ("id") DO NOTHING;
