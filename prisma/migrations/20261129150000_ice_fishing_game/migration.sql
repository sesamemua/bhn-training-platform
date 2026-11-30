-- CreateTable
CREATE TABLE "IceFishingPlayer" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "balanceCents" INTEGER NOT NULL DEFAULT 0,
    "earnedCents" INTEGER NOT NULL DEFAULT 0,
    "bestHaulCents" INTEGER NOT NULL DEFAULT 0,
    "deliveries" INTEGER NOT NULL DEFAULT 0,
    "caught" JSONB NOT NULL DEFAULT '{}',
    "bucket" JSONB NOT NULL DEFAULT '[]',
    "holes" INTEGER NOT NULL DEFAULT 1,
    "snowmobile" INTEGER NOT NULL DEFAULT 1,
    "shack" INTEGER NOT NULL DEFAULT 1,
    "tripUntil" TIMESTAMP(3),
    "lastCatchAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IceFishingPlayer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IceFishingPlayer_userId_key" ON "IceFishingPlayer"("userId");

-- CreateIndex
CREATE INDEX "IceFishingPlayer_earnedCents_idx" ON "IceFishingPlayer"("earnedCents");

-- AddForeignKey
ALTER TABLE "IceFishingPlayer" ADD CONSTRAINT "IceFishingPlayer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

