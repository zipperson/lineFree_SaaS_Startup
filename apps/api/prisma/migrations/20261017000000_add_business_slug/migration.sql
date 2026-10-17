-- Frozen, URL-safe public handle for per-business links (/b/[slug]).
-- Generated once from the name and never changed on rename.
--
-- Added in three steps so existing rows get valid, unique slugs before the
-- NOT NULL + UNIQUE constraints are enforced:
--   1) add the column nullable
--   2) backfill a base slug from the name, de-duplicated with a -N suffix
--   3) enforce NOT NULL and add the unique index

-- 1) nullable column
ALTER TABLE "Business" ADD COLUMN "slug" TEXT;

-- 2) backfill. Build a base slug from the name (lowercase; non-alphanumerics
-- -> hyphen; collapse repeats; trim hyphens; fall back to 'business'), then
-- append "-<n>" for the 2nd+ row sharing a base so every slug is unique.
WITH base AS (
  SELECT
    "id",
    COALESCE(
      NULLIF(
        trim(
          both '-' from
          regexp_replace(lower("name"), '[^a-z0-9]+', '-', 'g')
        ),
        ''
      ),
      'business'
    ) AS base_slug
  FROM "Business"
),
ranked AS (
  SELECT
    "id",
    base_slug,
    row_number() OVER (PARTITION BY base_slug ORDER BY "id") AS rn
  FROM base
)
UPDATE "Business" b
SET "slug" = CASE
  WHEN r.rn = 1 THEN r.base_slug
  ELSE r.base_slug || '-' || r.rn::text
END
FROM ranked r
WHERE b."id" = r."id";

-- 3) enforce constraints
ALTER TABLE "Business" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");
