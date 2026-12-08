-- M8 — Aanvulling vóór de migraties, alleen voor een LEEG staging-project (nooit productie).
-- Supabase zet rollen, auth, storage en de realtime-publicatie zelf klaar. Wat de migraties uit de
-- repository daarnaast verwachten en wat een nieuw Supabase-project niet heeft:
--   - de rol sandbox_exec (tooling van Lovable; drizzle 0019 geeft ze rechten op het cron-schema).
--     Zonder betekenis voor de app; NOLOGIN, dus niemand kan ermee aanmelden.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sandbox_exec') THEN
    CREATE ROLE sandbox_exec NOLOGIN;
  END IF;
END $$;
