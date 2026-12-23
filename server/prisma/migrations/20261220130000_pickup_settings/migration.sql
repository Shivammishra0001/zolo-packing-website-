-- Waste pickup settings singleton (auto-assign, offer window, quote validity).

-- CreateTable
CREATE TABLE "PickupSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "autoAssign" BOOLEAN NOT NULL DEFAULT false,
    "offerMinutes" INTEGER NOT NULL DEFAULT 30,
    "quoteValidityHours" INTEGER NOT NULL DEFAULT 48,
    "slotDaysAhead" INTEGER NOT NULL DEFAULT 3,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PickupSetting_pkey" PRIMARY KEY ("id")
);


