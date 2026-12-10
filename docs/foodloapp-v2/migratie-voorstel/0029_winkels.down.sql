-- Terugdraaien van 0029. De winkels op het account (voorkeurswinkel, levering, minimum, gedeelde
-- afdelingsvolgorde) gaan verloren; de app bewaart ze dan weer alleen op het toestel (niets breekt).
-- stores hoort alleen bij 0029 (M10-E); draai eerst 0036.down (verwijzingen naar stores), daarna dit.
BEGIN;
DROP TABLE IF EXISTS public.stores;
DROP FUNCTION IF EXISTS public.stores_vaste_velden();
DROP FUNCTION IF EXISTS public.winkels_gezin_lezen(uuid);
DROP FUNCTION IF EXISTS public.winkels_gezin_bewerken(uuid);
COMMIT;
