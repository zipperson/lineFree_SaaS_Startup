-- Manual (admin) verification flag for businesses. New signups default to
-- false; existing (seeded/legacy) businesses are treated as already verified
-- so they keep appearing in the customer app.
ALTER TABLE "Business" ADD COLUMN "verified" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Business" SET "verified" = true;
