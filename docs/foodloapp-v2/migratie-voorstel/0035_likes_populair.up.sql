-- VOORSTEL — NIET UITGEVOERD. M10-D (DEEL 3B/6): "Populair" op Ontdek op basis van "Vind ik leuk".
-- Bouwt op 0008 (is_openbaar_recept, content_meldingen) en 0033 (recept_likes).
-- Regels:
-- - alleen openbare, gepubliceerde, goedgekeurde, niet-verwijderde recepten zonder open melding;
-- - alleen recepten met minstens 5 likes (onder 5 zegt een plaats in de lijst te veel over weinig
--   mensen); het antwoord is het recept-id en het totaal als tekst — nooit WIE;
-- - alleen voor aangemelde gebruikers, hoogstens 24 rijen;
-- - likes bepalen alleen deze aparte rij "Populair": ze veranderen niets aan allergie, dieet,
--   veiligheid of de volgorde van persoonlijke voorstellen. De app filtert de rij daarna nog eens
--   hard op allergie en dieet (veiligheid.ts), zoals elk ander voorstel.
-- De app toont de rij alleen als deze functie bestaat; anders niets (src/lib/likes.ts).
-- Lokaal getest met tests/rls/likes-populair-0035.mjs (PGlite). Terugdraaien: 0035_likes_populair.down.sql.

BEGIN;

CREATE OR REPLACE FUNCTION public.populaire_recepten(p_limiet integer DEFAULT 12)
RETURNS TABLE (recipe_id uuid, telling text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.recipe_id, count(*)::text
    FROM public.recept_likes l
   WHERE auth.uid() IS NOT NULL
     AND public.is_openbaar_recept(l.recipe_id)
     AND NOT EXISTS (
       SELECT 1 FROM public.content_meldingen m
        WHERE m.soort = 'recept' AND m.doel_id = l.recipe_id AND m.status = 'open'
     )
   GROUP BY l.recipe_id
  HAVING count(*) >= 5
   ORDER BY count(*) DESC, l.recipe_id
   LIMIT greatest(1, least(coalesce(p_limiet, 12), 24));
$$;
REVOKE ALL ON FUNCTION public.populaire_recepten(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.populaire_recepten(integer) TO authenticated, service_role;

COMMIT;
