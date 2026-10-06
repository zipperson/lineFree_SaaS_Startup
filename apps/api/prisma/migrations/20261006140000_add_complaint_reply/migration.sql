-- Business reply to a complaint.
ALTER TABLE "Complaint" ADD COLUMN "reply" TEXT;
ALTER TABLE "Complaint" ADD COLUMN "repliedAt" TIMESTAMP(3);
