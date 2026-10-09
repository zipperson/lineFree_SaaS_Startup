-- Owner-controlled temporary "closed" switch, independent of operating hours.
ALTER TABLE "Business" ADD COLUMN "manuallyClosed" BOOLEAN NOT NULL DEFAULT false;
