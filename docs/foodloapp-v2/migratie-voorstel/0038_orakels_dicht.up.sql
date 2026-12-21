-- VOORSTEL — NIET UITGEVOERD. M11 werkpunt 8: de "orakels" dicht (BUG-266).
--
-- Probleem: hulpfuncties voor RLS die een gebruikers-id als parameter nemen (in_groep,
-- groep_recht, is_admin …) zijn SECURITY DEFINER en staan in het schema public. PostgREST maakt
-- elke functie in public aanroepbaar als /rest/v1/rpc/<naam>. Wie twee uuid's kent, kan zo vragen
-- "zit A in gezin G?", "is A beheerder?", "delen A en B iets?" — over ANDERE mensen. De uuid's
-- zijn niet te raden, maar ze lekken wel (bv. als maker-id of in een gedeelde link). Daarnaast
-- vindt zoek_gebruiker elke gebruiker op 2 letters van de naam (lijst van leden opsommen) en
-- bevestigt het of een e-mailadres een account heeft, zonder rem.
--
-- Aanpak (zonder één policy te herschrijven):
--   1. De originele functies verhuizen naar een eigen schema `foodlo_intern`. Policies verwijzen
--      naar een functie via haar interne nummer (OID), niet via de naam: ze blijven dus exact
--      hetzelfde werken, met dezelfde rechten. `foodlo_intern` mag NOOIT in de lijst "Exposed
--      schemas" van de Supabase-API staan (standaard: alleen public en graphql_public).
--   2. In public komt per functie een dunne omhulling met dezelfde naam en parameters, SECURITY
--      INVOKER, die alleen antwoordt als (a) de vraag over jezelf gaat (een van de gebruikers-
--      parameters = auth.uid()), (b) je beheerder bent, of (c) de aanroeper geen app-gebruiker is
--      (service_role, of een SECURITY DEFINER-functie die de naam aanroept: daar is current_user de
--      eigenaar). Anders: onwaar (of NULL). Functies die de naam aanroepen (nodig_gezinslid,
--      bewaak_*, check_recipe_limit, gesponsord_tel) blijven dus werken zoals voorheen.
--   3. zoek_gebruiker: alleen nog op een VOLLEDIG e-mailadres of een exacte @naam (min. 3 tekens),
--      hoogstens 1 resultaat, en hoogstens 30 zoekopdrachten per uur per gebruiker (via de
--      gedeelde rem van voorstel 0037: dat voorstel moet eerst staan). Zoeken op een deel van de
--      naam kan niet meer: dat was precies de opsomming. De app toont dan "Niemand gevonden" met
--      de uitleg om het volledige e-mailadres of @naam te gebruiken, of de uitnodigingslink.
--      → Beslissing eigenaar (zie SECURITY-AUDIT-M11 §8): dit maakt zoeken op naam onmogelijk.
--
-- Rechten: omhullingen = zelfde als de originelen (niet PUBLIC/anon; authenticated en
-- service_role). `authenticated` krijgt USAGE op foodlo_intern (nodig omdat de omhulling als de
-- aanroeper draait); de functies daar houden hun bestaande EXECUTE (nodig voor de policies).
--
-- Vooraf op staging: de live definities ophalen (pg_get_functiondef) en vergelijken; ontbreekt
-- een van deze functies live, dan faalt dit voorstel als geheel (één transactie, niets half).
-- Terugdraaien: 0038_orakels_dicht.down.sql (omhullingen weg, originelen terug naar public,
-- zoek_gebruiker exact terug naar de tekst van 0032).
-- Test: tests/rls/orakels-0038.mjs (PGlite: lek vóór, dicht na, policies onveranderd, heen+terug+heen).
BEGIN;

CREATE SCHEMA IF NOT EXISTS foodlo_intern;
REVOKE ALL ON SCHEMA foodlo_intern FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA foodlo_intern TO authenticated, service_role;
COMMENT ON SCHEMA foodlo_intern IS
  'M11 (0038): RLS-hulpfuncties. NOOIT toevoegen aan de "Exposed schemas" van de Supabase-API.';

ALTER FUNCTION public.in_groep(uuid, uuid) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.samen_in_groep(uuid, uuid) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.groep_recht(uuid, uuid, text) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.has_share(uuid, uuid, text) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.is_actieve_gebruiker(uuid) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.is_admin(uuid) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.has_admin_role(uuid, public.admin_role) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.is_gezinslijst(uuid) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.campagne_is_concept(uuid) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.campagne_loopt(uuid) SET SCHEMA foodlo_intern;
ALTER FUNCTION public.campagne_partner(uuid) SET SCHEMA foodlo_intern;

-- Mag de aanroeper antwoorden krijgen over deze gebruiker(s)?
CREATE FUNCTION foodlo_intern.orakel_mag(_ids uuid[])
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT current_user::text NOT IN ('anon', 'authenticated')
    OR (auth.uid() IS NOT NULL AND auth.uid() = ANY (_ids))
    OR (auth.uid() IS NOT NULL AND foodlo_intern.is_admin(auth.uid()));
$$;
REVOKE ALL ON FUNCTION foodlo_intern.orakel_mag(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION foodlo_intern.orakel_mag(uuid[]) TO authenticated, service_role;

CREATE FUNCTION public.in_groep(_user uuid, _group uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[_user])
    THEN foodlo_intern.in_groep(_user, _group) ELSE false END;
$$;
CREATE FUNCTION public.samen_in_groep(_a uuid, _b uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[_a, _b])
    THEN foodlo_intern.samen_in_groep(_a, _b) ELSE false END;
$$;
CREATE FUNCTION public.groep_recht(_owner uuid, _viewer uuid, _perm text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[_owner, _viewer])
    THEN foodlo_intern.groep_recht(_owner, _viewer, _perm) ELSE false END;
$$;
CREATE FUNCTION public.has_share(_owner uuid, _viewer uuid, _perm text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[_owner, _viewer])
    THEN foodlo_intern.has_share(_owner, _viewer, _perm) ELSE false END;
$$;
CREATE FUNCTION public.is_actieve_gebruiker(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[_user])
    THEN foodlo_intern.is_actieve_gebruiker(_user) ELSE false END;
$$;
CREATE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[_user_id])
    THEN foodlo_intern.is_admin(_user_id) ELSE false END;
$$;
CREATE FUNCTION public.has_admin_role(_user_id uuid, _role public.admin_role)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[_user_id])
    THEN foodlo_intern.has_admin_role(_user_id, _role) ELSE false END;
$$;
-- Zonder gebruikers-parameter: alleen server, interne functies en beheerders.
CREATE FUNCTION public.is_gezinslijst(_list uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[]::uuid[])
    THEN foodlo_intern.is_gezinslijst(_list) ELSE false END;
$$;
CREATE FUNCTION public.campagne_is_concept(_campagne uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[]::uuid[])
    THEN foodlo_intern.campagne_is_concept(_campagne) ELSE false END;
$$;
CREATE FUNCTION public.campagne_loopt(_campagne uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[]::uuid[])
    THEN foodlo_intern.campagne_loopt(_campagne) ELSE false END;
$$;
CREATE FUNCTION public.campagne_partner(_campagne uuid)
RETURNS uuid LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN foodlo_intern.orakel_mag(ARRAY[]::uuid[])
    THEN foodlo_intern.campagne_partner(_campagne) ELSE NULL END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.in_groep(uuid,uuid)', 'public.samen_in_groep(uuid,uuid)',
    'public.groep_recht(uuid,uuid,text)', 'public.has_share(uuid,uuid,text)',
    'public.is_actieve_gebruiker(uuid)', 'public.is_admin(uuid)',
    'public.has_admin_role(uuid,public.admin_role)', 'public.is_gezinslijst(uuid)',
    'public.campagne_is_concept(uuid)', 'public.campagne_loopt(uuid)',
    'public.campagne_partner(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;

-- zoek_gebruiker: volledig e-mailadres of exacte @naam, max. 1 resultaat, max. 30 per uur.
CREATE OR REPLACE FUNCTION public.zoek_gebruiker(_term text)
RETURNS TABLE(id uuid, display_name text, handle text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _ik uuid := auth.uid();
  _t text := lower(trim(coalesce(_term, '')));
BEGIN
  IF _ik IS NULL OR length(_t) < 3 OR length(_t) > 254 THEN RETURN; END IF;
  -- Alleen een volledig e-mailadres of een @naam; al de rest = niets (geen opsomming).
  IF NOT (_t ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' OR _t ~ '^@[a-z0-9._-]{3,}$') THEN
    RETURN;
  END IF;
  IF NOT public.rem_neem(
    'zoek_gebruiker:' || encode(sha256(convert_to(_ik::text, 'UTF8')), 'hex'), 30, 3600
  ) THEN
    RETURN;
  END IF;
  RETURN QUERY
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
    END,
    p.handle
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.id <> _ik
    AND (
      (left(_t, 1) = '@' AND p.handle IS NOT NULL AND lower(p.handle) = substr(_t, 2))
      OR (left(_t, 1) <> '@' AND lower(u.email) = _t)
    )
  LIMIT 1;
END;
$$;
REVOKE ALL ON FUNCTION public.zoek_gebruiker(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zoek_gebruiker(text) TO authenticated, service_role;

COMMIT;
