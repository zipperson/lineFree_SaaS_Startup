-- Multi-branch support: introduce Branch, backfill a "Main Branch" per
-- business, and move operational rows (services, queues, resources, tickets,
-- reservations, complaints, hours, activity) onto a branch.

-- AlterEnum: add MANAGER role.
ALTER TYPE "StaffRole" ADD VALUE 'MANAGER';

-- CreateTable
CREATE TABLE "Branch" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "businessId" TEXT NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Branch_businessId_idx" ON "Branch"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_businessId_name_key" ON "Branch"("businessId", "name");

-- AddForeignKey
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Backfill: one primary "Main Branch" per existing business.
-- ---------------------------------------------------------------------------
INSERT INTO "Branch" ("id", "name", "address", "phone", "active", "isPrimary", "createdAt", "updatedAt", "businessId")
SELECT
    'br_' || "b"."id",
    'Main Branch',
    "b"."address",
    "b"."phone",
    true,
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    "b"."id"
FROM "Business" "b";

-- ---------------------------------------------------------------------------
-- Add branchId columns (nullable first, backfill, then enforce).
-- ---------------------------------------------------------------------------

-- Staff: nullable (owners stay null; managers/staff get the primary branch).
ALTER TABLE "Staff" ADD COLUMN "branchId" TEXT;
UPDATE "Staff" "s"
SET "branchId" = 'br_' || "s"."businessId"
WHERE "s"."role" <> 'OWNER';

-- Service
ALTER TABLE "Service" ADD COLUMN "branchId" TEXT;
UPDATE "Service" SET "branchId" = 'br_' || "businessId";
ALTER TABLE "Service" ALTER COLUMN "branchId" SET NOT NULL;

-- Queue
ALTER TABLE "Queue" ADD COLUMN "branchId" TEXT;
UPDATE "Queue" SET "branchId" = 'br_' || "businessId";
ALTER TABLE "Queue" ALTER COLUMN "branchId" SET NOT NULL;

-- Ticket
ALTER TABLE "Ticket" ADD COLUMN "branchId" TEXT;
UPDATE "Ticket" SET "branchId" = 'br_' || "businessId";
ALTER TABLE "Ticket" ALTER COLUMN "branchId" SET NOT NULL;

-- Resource
ALTER TABLE "Resource" ADD COLUMN "branchId" TEXT;
UPDATE "Resource" SET "branchId" = 'br_' || "businessId";
ALTER TABLE "Resource" ALTER COLUMN "branchId" SET NOT NULL;

-- Reservation
ALTER TABLE "Reservation" ADD COLUMN "branchId" TEXT;
UPDATE "Reservation" SET "branchId" = 'br_' || "businessId";
ALTER TABLE "Reservation" ALTER COLUMN "branchId" SET NOT NULL;

-- Complaint
ALTER TABLE "Complaint" ADD COLUMN "branchId" TEXT;
UPDATE "Complaint" SET "branchId" = 'br_' || "businessId";
ALTER TABLE "Complaint" ALTER COLUMN "branchId" SET NOT NULL;

-- BusinessHours (per-branch now; drop the business-wide unique key)
ALTER TABLE "BusinessHours" ADD COLUMN "branchId" TEXT;
UPDATE "BusinessHours" SET "branchId" = 'br_' || "businessId";
ALTER TABLE "BusinessHours" ALTER COLUMN "branchId" SET NOT NULL;
DROP INDEX IF EXISTS "BusinessHours_businessId_dayOfWeek_key";

-- ActivityLog (nullable; keep business-wide events null)
ALTER TABLE "ActivityLog" ADD COLUMN "branchId" TEXT;
UPDATE "ActivityLog" SET "branchId" = 'br_' || "businessId";

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
CREATE INDEX "Staff_branchId_idx" ON "Staff"("branchId");
CREATE INDEX "Service_branchId_idx" ON "Service"("branchId");
CREATE INDEX "Queue_branchId_idx" ON "Queue"("branchId");
CREATE INDEX "Ticket_branchId_idx" ON "Ticket"("branchId");
CREATE INDEX "Resource_branchId_idx" ON "Resource"("branchId");
CREATE INDEX "Reservation_branchId_idx" ON "Reservation"("branchId");
CREATE INDEX "Complaint_branchId_status_idx" ON "Complaint"("branchId", "status");
CREATE INDEX "BusinessHours_branchId_idx" ON "BusinessHours"("branchId");
CREATE UNIQUE INDEX "BusinessHours_branchId_dayOfWeek_key" ON "BusinessHours"("branchId", "dayOfWeek");
CREATE INDEX "ActivityLog_branchId_createdAt_idx" ON "ActivityLog"("branchId", "createdAt");

-- ---------------------------------------------------------------------------
-- Foreign keys
-- ---------------------------------------------------------------------------
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Service" ADD CONSTRAINT "Service_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Queue" ADD CONSTRAINT "Queue_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Resource" ADD CONSTRAINT "Resource_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessHours" ADD CONSTRAINT "BusinessHours_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
