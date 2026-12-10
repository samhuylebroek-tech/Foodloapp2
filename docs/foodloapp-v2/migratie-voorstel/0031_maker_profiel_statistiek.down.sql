-- Terugdraaien van 0031. Sociale links, foto's/omslagen in maker-fotos en de weergavetotalen
-- gaan verloren; maker_statistiek() wordt weer exact de versie van 0008 (exacte totalen, zonder
-- weergaven en gekookt). De app valt vanzelf terug op het profiel zonder foto's en links.
BEGIN;
DROP FUNCTION IF EXISTS public.tel_receptweergave(uuid);
DROP TABLE IF EXISTS public.maker_weergaven;
DROP POLICY IF EXISTS maker_fotos_schrijven ON storage.objects;
DROP POLICY IF EXISTS maker_fotos_wissen ON storage.objects;
DROP POLICY IF EXISTS maker_fotos_lezen ON storage.objects;
-- De bestanden zelf: eerst via de Storage-API wissen (zie MIGRATIE-RUNBOOK); daarna de bucket.
DELETE FROM storage.buckets WHERE id = 'maker-fotos'
  AND NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'maker-fotos');
DROP TRIGGER IF EXISTS creators_fotos_bewaak ON public.creators;
DROP FUNCTION IF EXISTS public.bewaak_maker_fotos();
ALTER TABLE public.creators DROP CONSTRAINT IF EXISTS creators_foto_pad;
ALTER TABLE public.creators DROP COLUMN IF EXISTS social_links;
DROP FUNCTION IF EXISTS public.geldige_sociale_links(jsonb);

-- De versie uit 0008, ongewijzigd:
CREATE OR REPLACE FUNCTION public.maker_statistiek(p_creator uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE eigenaar uuid;
BEGIN
  SELECT user_id INTO eigenaar FROM public.creators WHERE id = p_creator;
  IF eigenaar IS NULL OR eigenaar IS DISTINCT FROM auth.uid() THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'volgers', (SELECT count(*) FROM public.follows WHERE creator_id = p_creator),
    'bewaard',
      (SELECT count(*) FROM public.favorites f JOIN public.recipe_publicaties p ON p.recipe_id = f.recipe_id
        WHERE p.creator_id = p_creator AND f.user_id <> eigenaar)
      + (SELECT count(*) FROM public.collection_recipes cr
           JOIN public.collections c ON c.id = cr.collection_id
           JOIN public.recipe_publicaties p ON p.recipe_id = cr.recipe_id
          WHERE p.creator_id = p_creator AND c.user_id <> eigenaar),
    'gepland',
      (SELECT count(*) FROM public.meal_plan m JOIN public.recipe_publicaties p ON p.recipe_id = m.recipe_id
        WHERE p.creator_id = p_creator AND m.user_id <> eigenaar)
  );
END; $$;
REVOKE ALL ON FUNCTION public.maker_statistiek(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.maker_statistiek(uuid) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.klein_aantal(bigint);
COMMIT;
