-- Append-only audit of OTP requests, for per-phone / per-IP rate limiting of
-- the request-otp endpoint (OtpCode is wiped per request so it can't measure
-- request frequency).
CREATE TABLE "OtpRequestLog" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OtpRequestLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OtpRequestLog_phone_createdAt_idx" ON "OtpRequestLog"("phone", "createdAt");
CREATE INDEX "OtpRequestLog_ip_createdAt_idx" ON "OtpRequestLog"("ip", "createdAt");
