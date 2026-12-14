CREATE TABLE "ExperienceAttestation" (
    "applicationId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "sealed" BYTEA NOT NULL,
    CONSTRAINT "ExperienceAttestation_pkey" PRIMARY KEY ("applicationId"),
    CONSTRAINT "ExperienceAttestation_applicationId_fkey" FOREIGN KEY ("applicationId")
        REFERENCES "ExperienceApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
