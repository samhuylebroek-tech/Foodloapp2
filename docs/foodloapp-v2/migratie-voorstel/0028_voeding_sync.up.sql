-- VOORSTEL 0028 — NIET UITGEVOERD. M2 (A-035): allergieën op al je toestellen, ook in de servercheck.
--
-- Vereist 0009 (persoonlijke_voeding) en 0010 (huishouden_leden, lid_voeding, maaltijd_veilig_voor);
-- 0026 (woordenlijst) en 0027 (koppelen) mogen ervoor of erna.
--
-- 1. bijgewerkt_op door de SERVER (klok van de databank, niet van het toestel). De app herkent
--    zo betrouwbaar dat een ander toestel intussen iets wijzigde (src/lib/gezondheid/voeding-sync.ts,
--    beslisBewaren): dan samenvoegen (allergieën = unie) en melden, nooit stil overschrijven.
-- 2. maaltijd_veilig_voor leest voor een gezinslid MET account ook diens eigen persoonlijke_voeding
--    (0009). Zonder dit gaf de server "veilig" voor Jan als Jan zijn notenallergie alleen op zijn
--    eigen account zette (een gat). Het antwoord blijft alleen waar/onwaar/NULL per lid: wie plant,
--    ziet nooit WELKE allergie of welk dieet ("past niet", niet waarom). persoonlijke_voeding zelf
--    blijft alleen leesbaar voor de eigenaar (RLS van 0009 ongewijzigd).
--
-- Raakt een SECURITY DEFINER-functie: akkoord van de eigenaar nodig (CLAUDE.md). Eerst op staging.
-- Getest met tests/rls/voeding-sync-0028.mjs (PGlite). Terugdraaien: 0028_voeding_sync.down.sql.

BEGIN;

-- ---------- 1. serverklok voor bijgewerkt_op ----------
CREATE OR REPLACE FUNCTION public.foodlo_zet_bijgewerkt_op()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.bijgewerkt_op := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER persoonlijke_voeding_bijgewerkt
  BEFORE INSERT OR UPDATE ON public.persoonlijke_voeding
  FOR EACH ROW EXECUTE FUNCTION public.foodlo_zet_bijgewerkt_op();
CREATE TRIGGER lid_voeding_bijgewerkt
  BEFORE INSERT OR UPDATE ON public.lid_voeding
  FOR EACH ROW EXECUTE FUNCTION public.foodlo_zet_bijgewerkt_op();

-- ---------- 2. servercheck leest dezelfde bron als de app ----------
CREATE OR REPLACE FUNCTION public.maaltijd_veilig_voor(_recipe uuid, _leden uuid[])
RETURNS TABLE (lid_id uuid, veilig boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _eigenaar uuid;
  _teksten text[];
  _ingr int;
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  SELECT r.user_id INTO _eigenaar FROM public.recipes r WHERE r.id = _recipe;
  IF _eigenaar IS NULL THEN RETURN; END IF;
  SELECT array_agg(public.foodlo_norm(i.name)), count(*) INTO _teksten, _ingr
    FROM public.recipe_ingredients i WHERE i.recipe_id = _recipe;
  _teksten := coalesce(_teksten, '{}') || ARRAY[public.foodlo_norm((SELECT title FROM public.recipes WHERE id = _recipe))];

  RETURN QUERY
  WITH samen AS (
    -- Per lid: lid_voeding (0010) en, voor een lid met account, ook zijn persoonlijke_voeding (0009).
    -- Allergieën, intoleranties en "liever niet" samen (unie); beide diëten tellen (strengste).
    SELECT l.id AS lid,
      (v.lid_id IS NOT NULL OR p.user_id IS NOT NULL) AS iets,
      coalesce(v.allergieen, '{}') || coalesce(p.allergieen, '{}') AS allergieen,
      coalesce(v.intoleranties, '{}') || coalesce(p.intoleranties, '{}') AS intoleranties,
      coalesce(v.uitsluitingen, '{}') || coalesce(p.uitsluitingen, '{}') AS uitsluitingen,
      ARRAY[v.dieet, p.dieet] AS dieten
    FROM public.huishouden_leden l
    LEFT JOIN public.lid_voeding v ON v.lid_id = l.id
    LEFT JOIN public.persoonlijke_voeding p ON l.user_id IS NOT NULL AND p.user_id = l.user_id
    WHERE l.id = ANY (_leden)
      AND public.is_actief_gezinslid(l.group_id)
      AND (_eigenaar = auth.uid() OR EXISTS (
        SELECT 1 FROM public.group_members m
        WHERE m.group_id = l.group_id AND m.user_id = _eigenaar AND m.status = 'actief'))
  )
  SELECT s.lid,
    CASE
      WHEN NOT s.iets THEN true
      WHEN EXISTS (
        SELECT 1 FROM unnest(
          s.allergieen
          || CASE WHEN 'lactose' = ANY (s.intoleranties) THEN ARRAY['melk'] ELSE '{}'::text[] END
          || CASE WHEN 'gluten' = ANY (s.intoleranties) THEN ARRAY['gluten'] ELSE '{}'::text[] END
        ) AS c(code) WHERE public.foodlo_bevat(_teksten, c.code)) THEN false
      WHEN s.dieten && ARRAY['vegetarisch', 'veganistisch', 'pescotarisch']
        AND public.foodlo_bevat(_teksten, 'vlees') THEN false
      WHEN s.dieten && ARRAY['vegetarisch', 'veganistisch']
        AND (public.foodlo_bevat(_teksten, 'vis_dieet') OR public.foodlo_bevat(_teksten, 'schaaldieren')
          OR public.foodlo_bevat(_teksten, 'weekdieren')) THEN false
      WHEN 'veganistisch' = ANY (s.dieten)
        AND (public.foodlo_bevat(_teksten, 'melk') OR public.foodlo_bevat(_teksten, 'eieren')
          OR public.foodlo_bevat(_teksten, 'dierlijk')) THEN false
      WHEN EXISTS (
        SELECT 1 FROM unnest(s.uitsluitingen) AS u(term), unnest(_teksten) AS t(n)
        WHERE char_length(public.foodlo_norm(u.term)) >= 3 AND t.n LIKE '%' || public.foodlo_norm(u.term) || '%'
      ) THEN false
      WHEN _ingr = 0 AND (cardinality(s.allergieen) > 0 OR cardinality(s.intoleranties) > 0) THEN NULL
      ELSE true
    END
  FROM samen s;
END;
$$;

REVOKE ALL ON FUNCTION public.maaltijd_veilig_voor(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.maaltijd_veilig_voor(uuid, uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.foodlo_zet_bijgewerkt_op() FROM PUBLIC, anon;

COMMIT;
