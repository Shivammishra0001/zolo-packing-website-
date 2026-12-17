-- Z4 by Zolo — Startup Hand.
--
-- Folds the Helping Hand tables (20261214120000_helping_hand) into Startup
-- Hand, where Helping Hand becomes the resource-support strand. Every change
-- is a rename or an addition, and each enum value is mapped explicitly, so the
-- migration keeps any row that exists. Neither migration has reached
-- production; the development database held no rows when this was written.

-- Journeys: START/GROW/WASTE_TO_WEALTH -> IDEA/BUSINESS/SUPPORT
ALTER TYPE "HelpingHandJourney" RENAME TO "StartupHandJourney";
ALTER TYPE "StartupHandJourney" RENAME VALUE 'START' TO 'IDEA';
ALTER TYPE "StartupHandJourney" RENAME VALUE 'GROW' TO 'BUSINESS';
ALTER TYPE "StartupHandJourney" RENAME VALUE 'WASTE_TO_WEALTH' TO 'SUPPORT';

ALTER TYPE "HelpingHandStatus" RENAME TO "StartupHandStatus";

-- Application: "district" becomes "city or village"; new optional fields.
ALTER TABLE "EntrepreneurApplication" RENAME COLUMN "district" TO "cityOrVillage";
ALTER INDEX "EntrepreneurApplication_state_district_idx" RENAME TO "EntrepreneurApplication_state_cityOrVillage_idx";
ALTER TABLE "EntrepreneurApplication" ALTER COLUMN "skills" DROP NOT NULL;
ALTER TABLE "EntrepreneurApplication"
  ADD COLUMN "budgetRange" TEXT,
  ADD COLUMN "resourceNeeds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "resourceDetails" TEXT;

-- Partner types: the Startup Hand list. Old values are mapped, never dropped.
ALTER TYPE "PartnerType" RENAME TO "PartnerType_old";
CREATE TYPE "PartnerType" AS ENUM ('MENTOR', 'MANUFACTURER', 'DESIGNER', 'NGO', 'TRAINING_INSTITUTION', 'CORPORATE_SPONSOR', 'RESOURCE_PROVIDER', 'EXPORT_PARTNER', 'INDIVIDUAL_SPONSOR');
ALTER TABLE "PartnerEnquiry" ALTER COLUMN "partnerType" TYPE "PartnerType" USING (
  CASE "partnerType"::text
    WHEN 'PACKAGING_MANUFACTURER' THEN 'MANUFACTURER'
    WHEN 'SUPPORTER' THEN 'INDIVIDUAL_SPONSOR'
    WHEN 'SELF_HELP_GROUP' THEN 'NGO'
    WHEN 'RECYCLING_PARTNER' THEN 'RESOURCE_PROVIDER'
    ELSE "partnerType"::text
  END
)::"PartnerType";
DROP TYPE "PartnerType_old";
