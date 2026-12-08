-- Terugdraaien van 0029. De winkels op het account (voorkeurswinkel, levering, minimum, gedeelde
-- afdelingsvolgorde) gaan verloren; de app bewaart ze dan weer alleen op het toestel (niets breekt).
-- 0001 is nooit uitgevoerd, dus de tabel stores verdwijnt volledig.
BEGIN;
DROP TABLE IF EXISTS public.stores;
DROP FUNCTION IF EXISTS public.stores_vaste_velden();
DROP FUNCTION IF EXISTS public.winkels_gezin_lezen(uuid);
DROP FUNCTION IF EXISTS public.winkels_gezin_bewerken(uuid);
COMMIT;
