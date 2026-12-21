-- Terugdraaien van voorstel 0033 (likes). Wist alle likes; niets anders verandert.
BEGIN;
DROP FUNCTION IF EXISTS public.recept_likes_telling(uuid);
DROP TABLE IF EXISTS public.recept_likes;
DROP FUNCTION IF EXISTS public.is_eigen_recept(uuid);
COMMIT;
