-- Intentionally no default or backfill: pre-policy drafts never enter the purge.
ALTER TABLE "ExperienceApplication" ADD COLUMN "draftExpiresAt" TIMESTAMP(3);
CREATE INDEX "ExperienceApplication_draftExpiresAt_idx" ON "ExperienceApplication"("draftExpiresAt");
