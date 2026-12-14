-- CreateTable
CREATE TABLE "ExperienceApplication" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "stream" TEXT NOT NULL,
    "cycle" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "answers" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "reviewNote" TEXT,

    CONSTRAINT "ExperienceApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExperienceDocument" (
    "applicationId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "name" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExperienceDocument_pkey" PRIMARY KEY ("applicationId","slot")
);

-- CreateIndex
CREATE INDEX "ExperienceApplication_stream_cycle_submittedAt_idx" ON "ExperienceApplication"("stream", "cycle", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExperienceApplication_userId_stream_cycle_key" ON "ExperienceApplication"("userId", "stream", "cycle");

-- AddForeignKey
ALTER TABLE "ExperienceDocument" ADD CONSTRAINT "ExperienceDocument_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "ExperienceApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
