-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "category" TEXT NOT NULL DEFAULT 'Other',
ADD COLUMN     "imageUrl" TEXT,
ADD COLUMN     "rating" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "aiActionsUsed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "aiUnlimited" BOOLEAN NOT NULL DEFAULT false;
