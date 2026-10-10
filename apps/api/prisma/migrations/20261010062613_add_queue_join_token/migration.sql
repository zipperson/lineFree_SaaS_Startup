-- CreateTable
CREATE TABLE "QueueJoinToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "queueId" TEXT NOT NULL,

    CONSTRAINT "QueueJoinToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QueueJoinToken_token_key" ON "QueueJoinToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "QueueJoinToken_queueId_key" ON "QueueJoinToken"("queueId");

-- CreateIndex
CREATE INDEX "QueueJoinToken_token_idx" ON "QueueJoinToken"("token");

-- AddForeignKey
ALTER TABLE "QueueJoinToken" ADD CONSTRAINT "QueueJoinToken_queueId_fkey" FOREIGN KEY ("queueId") REFERENCES "Queue"("id") ON DELETE CASCADE ON UPDATE CASCADE;
