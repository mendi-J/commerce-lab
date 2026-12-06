-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "cancellationRequestReason" TEXT,
ADD COLUMN     "cancellationRequestedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "effectivePrice" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Product_effectivePrice_idx" ON "Product"("effectivePrice");
