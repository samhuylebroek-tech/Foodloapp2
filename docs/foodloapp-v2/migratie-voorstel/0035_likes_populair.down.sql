-- Terugdraaien van voorstel 0035 (populair). Alleen de functie; likes blijven.
BEGIN;
DROP FUNCTION IF EXISTS public.populaire_recepten(integer);
COMMIT;
