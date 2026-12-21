-- Terugdraaien van voorstel 0037 (gedeelde rem). De app valt daarna vanzelf terug op de
-- geheugenrem per serverinstantie (src/lib/beveiliging/rem.ts). Er gaan alleen tellers verloren.
BEGIN;
DROP FUNCTION IF EXISTS public.rem_opruimen();
DROP FUNCTION IF EXISTS public.rem_neem(text, integer, integer);
DROP TABLE IF EXISTS public.rem_tellers;
COMMIT;
