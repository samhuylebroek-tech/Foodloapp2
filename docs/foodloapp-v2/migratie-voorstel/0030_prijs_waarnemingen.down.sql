-- Terugdraaien van 0030. De eigen prijzen en het "echt uitgegeven" per week op het account gaan
-- verloren; de app bewaart ze dan weer alleen op het toestel (niets breekt).
BEGIN;
DROP FUNCTION IF EXISTS public.ruim_prijzen_op();
DROP TABLE IF EXISTS public.prijs_waarnemingen;
DROP FUNCTION IF EXISTS public.prijzen_gezin_lid(uuid);
DO $$
BEGIN
  IF to_regclass('public.budget_weken') IS NOT NULL THEN
    ALTER TABLE public.budget_weken DROP COLUMN IF EXISTS werkelijk;
  END IF;
END $$;
COMMIT;
