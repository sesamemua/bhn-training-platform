CREATE TABLE "ExperiencePass" (
    "id" TEXT NOT NULL,
    "stream" TEXT NOT NULL,
    "cycle" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "ipHash" TEXT NOT NULL,
    "linkHash" TEXT,
    "sessionHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "codeHash" TEXT,
    "codeUntil" TIMESTAMP(3),
    "codeSentAt" TIMESTAMP(3),
    "codeCount" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ExperiencePass_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ExperienceSignoff" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "declaration" TEXT NOT NULL,
    "passId" TEXT,
    "signedAt" TIMESTAMP(3),
    "signedName" TEXT,

    CONSTRAINT "ExperienceSignoff_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ExperiencePass_linkHash_key" ON "ExperiencePass"("linkHash");
CREATE UNIQUE INDEX "ExperiencePass_sessionHash_key" ON "ExperiencePass"("sessionHash");
CREATE INDEX "ExperiencePass_email_createdAt_idx" ON "ExperiencePass"("email", "createdAt");
CREATE INDEX "ExperiencePass_ipHash_createdAt_idx" ON "ExperiencePass"("ipHash", "createdAt");
CREATE UNIQUE INDEX "ExperienceSignoff_applicationId_revision_role_key" ON "ExperienceSignoff"("applicationId", "revision", "role");
CREATE UNIQUE INDEX "ExperienceSignoff_applicationId_revision_email_key" ON "ExperienceSignoff"("applicationId", "revision", "email");
ALTER TABLE "ExperienceSignoff" ADD CONSTRAINT "ExperienceSignoff_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "ExperienceApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
