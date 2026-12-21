-- VOORSTEL — NIET UITGEVOERD. M10-B (DEEL 6, werkregister B-01): "Vind ik leuk" op openbare recepten.
-- Bouwt op 0008 (recipe_publicaties, content_meldingen, is_openbaar_recept, is_admin).
-- Regels:
-- - je zet en wist alleen je EIGEN like; aanpassen kan niet (geen UPDATE);
-- - alleen op een openbaar, gepubliceerd, goedgekeurd recept dat niet verwijderd is, en nooit op
--   je eigen recept (geen opgeblazen tellingen);
-- - je leest alleen je eigen likes: niemand (ook de maker niet) krijgt een lijst van WIE iets leuk
--   vindt. Beheer leest ook geen lijst (alleen via de server met de service-sleutel, voor misbruik);
-- - de telling is publiek, maar alleen als totaal via recept_likes_telling(): 0 → '0', 1–4 →
--   'minder dan 5' (niemand is zo te herkennen), anders het getal als tekst. Voor een recept dat
--   niet (meer) openbaar is, afgewezen werd of een open melding heeft, is de telling NULL
--   (de app toont dan niets);
-- - likes hebben geen enkele invloed op allergie, dieet of veiligheid, en (voorlopig) ook niet op
--   de rangschikking: "populair" is een aparte, latere beslissing.
-- De app controleert eerst of recept_likes bestaat (src/lib/module-beschikbaar.ts) en toont anders
-- niets (geen knop, geen telling). Lokaal getest met tests/rls/likes-0033.mjs (PGlite).
-- Terugdraaien: 0033_likes.down.sql.

BEGIN;

CREATE TABLE public.recept_likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipe_id, user_id)
);
CREATE INDEX recept_likes_user_idx ON public.recept_likes (user_id, created_at DESC);

ALTER TABLE public.recept_likes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recept_likes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.recept_likes TO authenticated;

-- Niet je eigen recept (SECURITY DEFINER: de aanroeper mag het recept van een ander niet altijd lezen).
CREATE OR REPLACE FUNCTION public.is_eigen_recept(_recipe uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = _recipe AND r.user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.is_eigen_recept(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_eigen_recept(uuid) TO authenticated, service_role;

CREATE POLICY likes_eigen_lezen ON public.recept_likes FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY likes_zetten ON public.recept_likes FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_openbaar_recept(recipe_id)
    AND NOT public.is_eigen_recept(recipe_id)
  );
CREATE POLICY likes_wissen ON public.recept_likes FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Telling: alleen een totaal, nooit wie. NULL als het recept niet openbaar is of een open melding heeft.
CREATE OR REPLACE FUNCTION public.recept_likes_telling(p_recipe uuid)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  IF NOT public.is_openbaar_recept(p_recipe) THEN RETURN NULL; END IF;
  IF EXISTS (
    SELECT 1 FROM public.content_meldingen m
     WHERE m.soort = 'recept' AND m.doel_id = p_recipe AND m.status = 'open'
  ) THEN RETURN NULL; END IF;
  SELECT count(*) INTO n FROM public.recept_likes l WHERE l.recipe_id = p_recipe;
  IF n = 0 THEN RETURN '0'; END IF;
  IF n < 5 THEN RETURN 'minder dan 5'; END IF;
  RETURN n::text;
END; $$;
REVOKE ALL ON FUNCTION public.recept_likes_telling(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recept_likes_telling(uuid) TO authenticated, service_role;

COMMIT;
