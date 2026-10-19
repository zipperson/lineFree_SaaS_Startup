-- Subscription tier for each business (admin-set for now). Gates features and
-- capacity. Existing rows default to FREE via the column default.
CREATE TYPE "BusinessPlan" AS ENUM ('FREE', 'LOW', 'MEDIUM', 'HIGH');

ALTER TABLE "Business" ADD COLUMN "plan" "BusinessPlan" NOT NULL DEFAULT 'FREE';
