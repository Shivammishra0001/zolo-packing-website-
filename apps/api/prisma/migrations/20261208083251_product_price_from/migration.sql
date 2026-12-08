-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "priceFromMinor" INTEGER;

-- CreateIndex
CREATE INDEX "Product_status_priceFromMinor_idx" ON "Product"("status", "priceFromMinor");
