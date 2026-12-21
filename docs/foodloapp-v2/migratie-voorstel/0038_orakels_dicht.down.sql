-- Terugdraaien van voorstel 0038 (orakels dicht). Alles komt exact terug zoals na 0037:
-- de omhullingen gaan weg, de originele functies verhuizen terug naar public (zelfde OID, dus de
-- policies merken niets), zoek_gebruiker krijgt letterlijk de tekst van 0032 terug.
-- Gevolg: de orakels (BUG-266) en het zoeken op een deel van de naam zijn er weer.
BEGIN;

-- Veiligheidsgordel: zonder 0038 zou de DROP hieronder de ECHTE functies in public raken.
DO $$
BEGIN
  IF to_regnamespace('foodlo_intern') IS NULL
    OR to_regprocedure('foodlo_intern.in_groep(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION '0038 staat niet (geen foodlo_intern): niets terug te draaien';
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.in_groep(uuid, uuid);
DROP FUNCTION IF EXISTS public.samen_in_groep(uuid, uuid);
DROP FUNCTION IF EXISTS public.groep_recht(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.has_share(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.is_actieve_gebruiker(uuid);
DROP FUNCTION IF EXISTS public.is_admin(uuid);
DROP FUNCTION IF EXISTS public.has_admin_role(uuid, public.admin_role);
DROP FUNCTION IF EXISTS public.is_gezinslijst(uuid);
DROP FUNCTION IF EXISTS public.campagne_is_concept(uuid);
DROP FUNCTION IF EXISTS public.campagne_loopt(uuid);
DROP FUNCTION IF EXISTS public.campagne_partner(uuid);
DROP FUNCTION IF EXISTS foodlo_intern.orakel_mag(uuid[]);
ALTER FUNCTION foodlo_intern.in_groep(uuid, uuid) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.samen_in_groep(uuid, uuid) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.groep_recht(uuid, uuid, text) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.has_share(uuid, uuid, text) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.is_actieve_gebruiker(uuid) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.is_admin(uuid) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.has_admin_role(uuid, public.admin_role) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.is_gezinslijst(uuid) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.campagne_is_concept(uuid) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.campagne_loopt(uuid) SET SCHEMA public;
ALTER FUNCTION foodlo_intern.campagne_partner(uuid) SET SCHEMA public;

-- zoek_gebruiker: exact de tekst van 0032 (SQL, STABLE; zelfde OID en rechten).
CREATE OR REPLACE FUNCTION public.zoek_gebruiker(_term text)
RETURNS TABLE(id uuid, display_name text, handle text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p.id,
    CASE
      WHEN lower(p.display_name) = lower(split_part(u.email, '@', 1))
        THEN COALESCE(
          NULLIF(trim(u.raw_user_meta_data->>'full_name'), ''),
          NULLIF(trim(u.raw_user_meta_data->>'name'), ''),
          p.display_name
        )
      ELSE p.display_name
    END AS display_name,
    p.handle
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE auth.uid() IS NOT NULL
    AND _term IS NOT NULL
    AND p.id <> auth.uid()
    AND length(trim(_term)) >= 2
    AND length(_term) <= 100
    AND (
      strpos(lower(p.display_name), lower(trim(_term))) > 0
      OR strpos(lower(COALESCE(u.raw_user_meta_data->>'full_name', '')), lower(trim(_term))) > 0
      OR strpos(lower(COALESCE(u.raw_user_meta_data->>'name', '')), lower(trim(_term))) > 0
      OR (
        p.handle IS NOT NULL
        AND strpos(lower(p.handle), lower(ltrim(trim(_term), '@'))) > 0
      )
      OR lower(u.email) = lower(trim(_term))
    )
  ORDER BY
    CASE
      WHEN lower(p.display_name) = lower(trim(_term)) THEN 0
      WHEN lower(COALESCE(u.raw_user_meta_data->>'full_name', '')) = lower(trim(_term)) THEN 0
      WHEN p.handle IS NOT NULL AND lower(p.handle) = lower(ltrim(trim(_term), '@')) THEN 1
      ELSE 2
    END,
    p.display_name
  LIMIT 10;
$$;
REVOKE ALL ON FUNCTION public.zoek_gebruiker(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zoek_gebruiker(text) TO authenticated, service_role;

REVOKE ALL ON SCHEMA foodlo_intern FROM authenticated, service_role;
DROP SCHEMA IF EXISTS foodlo_intern;

COMMIT;
