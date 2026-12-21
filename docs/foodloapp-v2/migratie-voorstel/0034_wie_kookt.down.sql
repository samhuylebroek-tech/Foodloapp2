-- Terugdraaien van voorstel 0034 (wie kookt). Wist alleen de keuze van de kok; de maaltijden blijven.
BEGIN;
DROP TRIGGER IF EXISTS meal_plan_bewaak_kok ON public.meal_plan;
DROP FUNCTION IF EXISTS public.bewaak_kok();
DROP INDEX IF EXISTS public.meal_plan_kok_idx;
ALTER TABLE public.meal_plan DROP COLUMN IF EXISTS kok_lid_id;
COMMIT;
