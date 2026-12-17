-- Zolo Helping Hand (docs/HELPING-HAND.md): applications, files, history, partner enquiries.
-- Generated with `prisma migrate diff`; the DROP statements the diff produced for the
-- retired AdSens marketing tables were removed on purpose — those tables are left in
-- place by decision (see the AdSens removal commit), and this migration only ADDS.

-- CreateEnum
CREATE TYPE "HelpingHandJourney" AS ENUM ('START', 'GROW', 'WASTE_TO_WEALTH');

-- CreateEnum
CREATE TYPE "HelpingHandStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'GUIDANCE_SCHEDULED', 'SUPPORT_PLAN_CREATED', 'ACTIVE_PARTICIPANT', 'COMPLETED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "PartnerType" AS ENUM ('NGO', 'SELF_HELP_GROUP', 'CORPORATE_SPONSOR', 'TRAINING_INSTITUTION', 'RECYCLING_PARTNER', 'PACKAGING_MANUFACTURER', 'EXPORT_PARTNER', 'MENTOR', 'SUPPORTER');

-- CreateEnum
CREATE TYPE "PartnerEnquiryStatus" AS ENUM ('NEW', 'IN_CONVERSATION', 'ACCEPTED', 'DECLINED');

-- CreateTable
CREATE TABLE "EntrepreneurApplication" (
    "id" TEXT NOT NULL,
    "applicationNumber" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "HelpingHandStatus" NOT NULL DEFAULT 'SUBMITTED',
    "journey" "HelpingHandJourney" NOT NULL,
    "fullName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "state" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "preferredLanguage" TEXT NOT NULL DEFAULT 'hi',
    "hasExistingBusiness" BOOLEAN NOT NULL DEFAULT false,
    "businessName" TEXT,
    "skills" TEXT NOT NULL,
    "productCategory" TEXT NOT NULL,
    "challenges" TEXT,
    "supportNeeded" TEXT[],
    "description" TEXT,
    "interestedInStarterKit" BOOLEAN NOT NULL DEFAULT false,
    "coordinatorId" TEXT,
    "reviewNotes" TEXT,
    "rejectionReason" TEXT,
    "decidedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EntrepreneurApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntrepreneurApplicationFile" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntrepreneurApplicationFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntrepreneurApplicationHistory" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "fromStatus" "HelpingHandStatus",
    "toStatus" "HelpingHandStatus" NOT NULL,
    "changedById" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntrepreneurApplicationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerEnquiry" (
    "id" TEXT NOT NULL,
    "enquiryNumber" TEXT NOT NULL,
    "partnerType" "PartnerType" NOT NULL,
    "status" "PartnerEnquiryStatus" NOT NULL DEFAULT 'NEW',
    "organisationName" TEXT,
    "contactName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "city" TEXT,
    "state" TEXT,
    "message" TEXT NOT NULL,
    "contributions" TEXT[],
    "userId" TEXT,
    "internalNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerEnquiry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EntrepreneurApplication_applicationNumber_key" ON "EntrepreneurApplication"("applicationNumber");

-- CreateIndex
CREATE INDEX "EntrepreneurApplication_userId_createdAt_idx" ON "EntrepreneurApplication"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "EntrepreneurApplication_status_createdAt_idx" ON "EntrepreneurApplication"("status", "createdAt");

-- CreateIndex
CREATE INDEX "EntrepreneurApplication_journey_idx" ON "EntrepreneurApplication"("journey");

-- CreateIndex
CREATE INDEX "EntrepreneurApplication_state_district_idx" ON "EntrepreneurApplication"("state", "district");

-- CreateIndex
CREATE INDEX "EntrepreneurApplicationFile_applicationId_idx" ON "EntrepreneurApplicationFile"("applicationId");

-- CreateIndex
CREATE INDEX "EntrepreneurApplicationHistory_applicationId_createdAt_idx" ON "EntrepreneurApplicationHistory"("applicationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerEnquiry_enquiryNumber_key" ON "PartnerEnquiry"("enquiryNumber");

-- CreateIndex
CREATE INDEX "PartnerEnquiry_partnerType_status_createdAt_idx" ON "PartnerEnquiry"("partnerType", "status", "createdAt");

-- CreateIndex
CREATE INDEX "PartnerEnquiry_email_idx" ON "PartnerEnquiry"("email");

-- AddForeignKey
ALTER TABLE "EntrepreneurApplication" ADD CONSTRAINT "EntrepreneurApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntrepreneurApplication" ADD CONSTRAINT "EntrepreneurApplication_coordinatorId_fkey" FOREIGN KEY ("coordinatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntrepreneurApplicationFile" ADD CONSTRAINT "EntrepreneurApplicationFile_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "EntrepreneurApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntrepreneurApplicationHistory" ADD CONSTRAINT "EntrepreneurApplicationHistory_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "EntrepreneurApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerEnquiry" ADD CONSTRAINT "PartnerEnquiry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
