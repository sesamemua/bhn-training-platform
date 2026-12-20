-- Run at UTC midnight even while collection is disabled.
BEGIN;
DELETE FROM "WebsiteHeatDay" WHERE day < (now() AT TIME ZONE 'UTC')::date - 29;
INSERT INTO "WebsiteHeatMaintenance" VALUES (1, (now() AT TIME ZONE 'UTC')::date)
ON CONFLICT (id) DO UPDATE SET cleaned=excluded.cleaned;
COMMIT;
