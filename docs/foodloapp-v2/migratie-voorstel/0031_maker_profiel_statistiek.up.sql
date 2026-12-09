-- VOORSTEL — NIET UITGEVOERD. M9 E-01: makerprofiel volledig (foto, omslag, sociale links) en
-- statistieken voor de maker zelf (weergaven, bewaard, gekookt, ingepland, volgers).
-- Bouwt op 0008 (creators, publicaties, follows). 0015 (kookmomenten) is optioneel: ontbreekt
-- die tabel, dan geeft de statistiek voor "gekookt" niets (null) in plaats van een verzonnen cijfer.
-- Regels:
-- - sociale links: hoogstens 5, elk een https-adres van hoogstens 200 tekens, zonder
--   gebruikersnaam/wachtwoord in de link; de app controleert hetzelfde (src/lib/makers-links.ts)
--   en toont ze met rel="noopener nofollow";
-- - foto's: eigen bucket maker-fotos; schrijven alleen in je eigen map, lezen voor wie is
--   aangemeld (een makerpagina is zichtbaar voor aangemelde gebruikers, zoals in 0008);
-- - weergaven: alleen dagtotalen per recept, GEEN gebruikerskolom; tellen kan alleen via
--   tel_receptweergave() voor een openbaar, goedgekeurd recept en nooit door de maker zelf;
-- - maker_statistiek(): alleen voor de maker zelf, alleen totalen; elk aantal onder 5 komt terug
--   als de tekst 'minder dan 5' (nooit het exacte kleine getal: niemand is zo te herkennen).
-- De app controleert eerst of maker_weergaven bestaat (src/lib/module-beschikbaar.ts) en toont
-- anders het profiel en de cijfers zoals vóór dit voorstel. Lokaal getest met
-- tests/rls/maker-statistiek-0031.mjs (PGlite). Terugdraaien: 0031_maker_profiel_statistiek.down.sql.

BEGIN;

-- ---------- profiel: sociale links ----------
CREATE OR REPLACE FUNCTION public.geldige_sociale_links(_links jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_typeof(_links) = 'array'
     AND jsonb_array_length(_links) <= 5
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(_links) e
        WHERE jsonb_typeof(e) <> 'object'
           OR jsonb_typeof(e->'url') <> 'string'
           OR char_length(e->>'url') > 200
           OR (e->>'url') !~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(/[^\s<>"]*)?$'
           OR (e ? 'platform' AND (jsonb_typeof(e->'platform') <> 'string'
                                   OR char_length(e->>'platform') > 30))
     );
$$;

ALTER TABLE public.creators
  ADD COLUMN social_links jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (public.geldige_sociale_links(social_links));

-- Foto en omslag: alleen een pad in je eigen map van maker-fotos (of leeg).
ALTER TABLE public.creators
  ADD CONSTRAINT creators_foto_pad CHECK (
    (avatar_url IS NULL OR avatar_url ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$')
    AND (omslag_url IS NULL OR omslag_url ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$')
  ) NOT VALID;
-- NOT VALID: bestaande rijen (als die een ander pad hebben) blijven geldig; nieuwe wijzigingen
-- moeten aan de regel voldoen.

CREATE OR REPLACE FUNCTION public.bewaak_maker_fotos()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin(auth.uid()) THEN RETURN NEW; END IF;
  IF NEW.avatar_url IS NOT NULL AND split_part(NEW.avatar_url, '/', 1) <> NEW.user_id::text THEN
    RAISE EXCEPTION 'foto niet in je eigen map' USING ERRCODE = '42501';
  END IF;
  IF NEW.omslag_url IS NOT NULL AND split_part(NEW.omslag_url, '/', 1) <> NEW.user_id::text THEN
    RAISE EXCEPTION 'omslag niet in je eigen map' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER creators_fotos_bewaak BEFORE INSERT OR UPDATE OF avatar_url, omslag_url
  ON public.creators FOR EACH ROW EXECUTE FUNCTION public.bewaak_maker_fotos();

-- ---------- opslag: maker-fotos ----------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('maker-fotos', 'maker-fotos', false, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
CREATE POLICY maker_fotos_schrijven ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'maker-fotos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY maker_fotos_wissen ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'maker-fotos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY maker_fotos_lezen ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'maker-fotos');

-- ---------- weergaven: alleen dagtotalen, geen gebruikerskolom ----------
CREATE TABLE public.maker_weergaven (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.creators(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  dag date NOT NULL DEFAULT current_date,
  aantal integer NOT NULL DEFAULT 0 CHECK (aantal >= 0),
  UNIQUE (creator_id, recipe_id, dag)
);
ALTER TABLE public.maker_weergaven ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.maker_weergaven FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.maker_weergaven TO authenticated;
GRANT ALL ON public.maker_weergaven TO service_role;
-- De maker leest alleen de dagtotalen van zijn eigen recepten. Schrijven kan alleen de functie.
CREATE POLICY maker_weergaven_eigen ON public.maker_weergaven FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.creators c
                  WHERE c.id = maker_weergaven.creator_id AND c.user_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.tel_receptweergave(p_recipe uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE maker uuid; eigenaar uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_openbaar_recept(p_recipe) THEN RETURN; END IF;
  SELECT p.creator_id, c.user_id INTO maker, eigenaar
    FROM public.recipe_publicaties p JOIN public.creators c ON c.id = p.creator_id
   WHERE p.recipe_id = p_recipe;
  IF maker IS NULL OR eigenaar = auth.uid() THEN RETURN; END IF;
  INSERT INTO public.maker_weergaven (creator_id, recipe_id, dag, aantal)
  VALUES (maker, p_recipe, current_date, 1)
  ON CONFLICT (creator_id, recipe_id, dag)
  DO UPDATE SET aantal = maker_weergaven.aantal + 1;
END; $$;
REVOKE ALL ON FUNCTION public.tel_receptweergave(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tel_receptweergave(uuid) TO authenticated, service_role;

-- ---------- statistiek: alleen de maker zelf, alleen totalen, kleine aantallen afgerond ----------
CREATE OR REPLACE FUNCTION public.klein_aantal(n bigint)
RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN n IS NULL THEN 'null'::jsonb
              WHEN n < 5 THEN to_jsonb('minder dan 5'::text)
              ELSE to_jsonb(n) END;
$$;

CREATE OR REPLACE FUNCTION public.maker_statistiek(p_creator uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE eigenaar uuid; gekookt bigint;
BEGIN
  SELECT user_id INTO eigenaar FROM public.creators WHERE id = p_creator;
  IF eigenaar IS NULL OR eigenaar IS DISTINCT FROM auth.uid() THEN RETURN NULL; END IF;
  IF to_regclass('public.kookmomenten') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.kookmomenten k
               JOIN public.recipe_publicaties p ON p.recipe_id = k.recipe_id
              WHERE p.creator_id = $1 AND k.user_id <> $2'
      INTO gekookt USING p_creator, eigenaar;
  END IF;
  RETURN jsonb_build_object(
    'volgers', public.klein_aantal((SELECT count(*) FROM public.follows WHERE creator_id = p_creator)),
    'weergaven', public.klein_aantal(
      (SELECT coalesce(sum(aantal), 0) FROM public.maker_weergaven WHERE creator_id = p_creator)),
    'bewaard', public.klein_aantal(
      (SELECT count(*) FROM public.favorites f JOIN public.recipe_publicaties p ON p.recipe_id = f.recipe_id
        WHERE p.creator_id = p_creator AND f.user_id <> eigenaar)
      + (SELECT count(*) FROM public.collection_recipes cr
           JOIN public.collections c ON c.id = cr.collection_id
           JOIN public.recipe_publicaties p ON p.recipe_id = cr.recipe_id
          WHERE p.creator_id = p_creator AND c.user_id <> eigenaar)),
    'gepland', public.klein_aantal(
      (SELECT count(*) FROM public.meal_plan m JOIN public.recipe_publicaties p ON p.recipe_id = m.recipe_id
        WHERE p.creator_id = p_creator AND m.user_id <> eigenaar)),
    'gekookt', public.klein_aantal(gekookt)
  );
END; $$;
REVOKE ALL ON FUNCTION public.maker_statistiek(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.maker_statistiek(uuid) TO authenticated, service_role;

COMMIT;
