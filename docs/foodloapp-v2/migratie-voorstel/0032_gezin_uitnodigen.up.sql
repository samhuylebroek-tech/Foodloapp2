-- VOORSTEL — NIET UITGEVOERD. M10-A punt 6: de drie gezinsuitnodigingsfuncties reproduceerbaar.
--
-- Waarom: de app roept drie databankfuncties aan (src/routes/gezin.tsx, src/routes/vrienden.index.tsx,
-- src/lib/gezin.functions.ts). Hun definities staan NIET in supabase/migrations, wel in de
-- Lovable-geschiedenis drizzle/migrations (zoek_gebruiker: 0007 → 0011 → 0012, rechten 0014;
-- nodig_gezinslid en accepteer_gezin: 0024, rechten 0027). Of de productie exact die tekst draait,
-- is ONBEKEND (BUG-011: de echte volgorde van de migraties in productie is niet gekend).
-- → VÓÓR STAGING: de live definities ophalen (pg_get_functiondef) en vergelijken met drizzle én
--   met dit bestand. Wijkt de live tekst af, dan eerst dit voorstel bijwerken.
--
-- Wat de app verwacht (contract, ongewijzigd door dit voorstel):
--   zoek_gebruiker(_term text) → TABLE(id uuid, display_name text, handle text), max. 10 rijen,
--     nooit jezelf, pas vanaf 2 tekens; zoekt op naam, @naam of exact e-mailadres.
--   nodig_gezinslid(_group uuid, _user uuid) → uuid (het gezin), alleen voor de beheerder (M11); maakt een rij in group_members
--     met rol 'lid' en status 'uitgenodigd'. Bij een dubbele uitnodiging MOET de foutmelding
--     "al uitgenodigd" bevatten (gezin.functions.ts zet die om naar "bestaat"); elke andere fout
--     wordt "De uitnodiging lukte niet.".
--   accepteer_gezin(_group uuid) → uuid; zet de EIGEN rij van 'uitgenodigd' naar 'actief'.
--   Weigeren gebeurt in de app met een gewone DELETE op de eigen rij (geen functie).
--
-- Wat dit voorstel strenger maakt (zonder het contract te breken):
--   1. search_path = '' (leeg) en elke naam volledig gekwalificeerd: geen enkele kans op een
--      schaduwobject in pg_temp of in een ander schema (drizzle: search_path = public).
--   2. NULL-invoer wordt expliciet geweigerd (drizzle: stil "niet gevonden" of een vage fout).
--   3. nodig_gezinslid: een gelijktijdige dubbele uitnodiging (twee tikken) geeft de nette melding
--      "al uitgenodigd of al lid" in plaats van een ruwe unique-fout (die de app als "mislukt" toont).
--   4. nodig_gezinslid: hoogstens 20 openstaande uitnodigingen per gezin (spam/misbruik);
--      melding "te veel openstaande uitnodigingen" (de app toont "De uitnodiging lukte niet.").
--   5. zoek_gebruiker: een zoekterm langer dan 100 tekens geeft niets terug (geen dure scan).
--   6. Rechten exact zoals nu: niet voor PUBLIC en anon; zoek_gebruiker voor authenticated en
--      service_role, de andere twee voor authenticated. Alle drie SECURITY DEFINER.
-- Wat dit voorstel NIET verandert (open vragen voor de eigenaar, zie FUNCTIEMATRIX-M10 §6):
--   (M11: de vraag "wie mag uitnodigen" is beslist door de eigenaar op 21 dec 2026: ENKEL de
--    beheerder van het gezin. nodig_gezinslid weigert nu elk ander lid met de melding "alleen de
--    beheerder van het gezin kan uitnodigen"; de app toont niet-beheerders geen uitnodigknop.)
--   - zoek_gebruiker vindt elke gebruiker op 2 letters van de naam en bevestigt of een exact
--     e-mailadres een account heeft. Strenger maken (bv. 3 tekens, of alleen @naam) = beslissing.
--
-- Terugdraaien: 0032_gezin_uitnodigen.down.sql zet de drizzle-tekst letterlijk terug.
-- Test: tests/rls/gezin-uitnodigen-0032.mjs (PGlite, heen + terug + heen).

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

CREATE OR REPLACE FUNCTION public.nodig_gezinslid(_group uuid, _user uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _ik uuid := auth.uid();
  _open integer;
BEGIN
  IF _ik IS NULL THEN RAISE EXCEPTION 'niet aangemeld' USING ERRCODE = '42501'; END IF;
  IF _group IS NULL OR _user IS NULL THEN
    RAISE EXCEPTION 'ongeldige uitnodiging' USING ERRCODE = '22004';
  END IF;
  IF NOT public.in_groep(_ik, _group) THEN
    RAISE EXCEPTION 'geen lid van dit gezin' USING ERRCODE = '42501';
  END IF;
  -- M11 (beslissing eigenaar 21 dec 2026): ENKEL de beheerder van het gezin nodigt uit
  -- (de eigenaar in groups.owner_id, of een actief lid met de rol eigenaar/beheerder).
  IF NOT (
    EXISTS (SELECT 1 FROM public.groups g WHERE g.id = _group AND g.owner_id = _ik)
    OR EXISTS (
      SELECT 1 FROM public.group_members m
       WHERE m.group_id = _group AND m.user_id = _ik AND m.status = 'actief'
         AND m.rol IN ('eigenaar', 'beheerder')
    )
  ) THEN
    RAISE EXCEPTION 'alleen de beheerder van het gezin kan uitnodigen' USING ERRCODE = '42501';
  END IF;
  IF _user = _ik THEN RAISE EXCEPTION 'dat ben je zelf'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user) THEN
    RAISE EXCEPTION 'gebruiker niet gevonden';
  END IF;
  -- Eén uitnodiging tegelijk per gezin: twee gelijktijdige tikken tellen niet dubbel mee.
  PERFORM 1 FROM public.groups g WHERE g.id = _group FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = _group AND m.user_id = _user) THEN
    RAISE EXCEPTION 'al uitgenodigd of al lid';
  END IF;
  SELECT count(*) INTO _open FROM public.group_members m
   WHERE m.group_id = _group AND m.status = 'uitgenodigd';
  IF _open >= 20 THEN RAISE EXCEPTION 'te veel openstaande uitnodigingen'; END IF;
  BEGIN
    INSERT INTO public.group_members (group_id, user_id, rol, status)
    VALUES (_group, _user, 'lid', 'uitgenodigd');
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'al uitgenodigd of al lid';
  END;
  RETURN _group;
END; $$;

CREATE OR REPLACE FUNCTION public.accepteer_gezin(_group uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _ik uuid := auth.uid();
BEGIN
  IF _ik IS NULL THEN RAISE EXCEPTION 'niet aangemeld' USING ERRCODE = '42501'; END IF;
  IF _group IS NULL THEN RAISE EXCEPTION 'uitnodiging niet gevonden'; END IF;
  UPDATE public.group_members
     SET status = 'actief'
   WHERE group_id = _group AND user_id = _ik AND status = 'uitgenodigd';
  IF NOT FOUND THEN RAISE EXCEPTION 'uitnodiging niet gevonden'; END IF;
  RETURN _group;
END; $$;

-- Rechten: exact dezelfde stand als na drizzle 0012/0014/0027 (CREATE OR REPLACE bewaart ze,
-- dit herhaalt ze zodat het voorstel ook op een project zonder die geschiedenis klopt).
REVOKE ALL ON FUNCTION public.zoek_gebruiker(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zoek_gebruiker(text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.nodig_gezinslid(uuid, uuid) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.nodig_gezinslid(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.accepteer_gezin(uuid) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.accepteer_gezin(uuid) TO authenticated;
