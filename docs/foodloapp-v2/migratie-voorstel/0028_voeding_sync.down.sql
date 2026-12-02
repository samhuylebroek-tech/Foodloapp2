-- Terugdraaien van 0028: triggers weg (de app zet bijgewerkt_op dan weer zelf, zoals vóór 0028)
-- en maaltijd_veilig_voor exact terug naar 0010 (leest alleen lid_voeding). Geen gegevens verloren.
BEGIN;
DROP TRIGGER IF EXISTS persoonlijke_voeding_bijgewerkt ON public.persoonlijke_voeding;
DROP TRIGGER IF EXISTS lid_voeding_bijgewerkt ON public.lid_voeding;
DROP FUNCTION IF EXISTS public.foodlo_zet_bijgewerkt_op();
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
  SELECT l.id,
    CASE
      WHEN v.lid_id IS NULL THEN true
      WHEN EXISTS (
        SELECT 1 FROM unnest(
          v.allergieen
          || CASE WHEN 'lactose' = ANY (v.intoleranties) THEN ARRAY['melk'] ELSE '{}'::text[] END
          || CASE WHEN 'gluten' = ANY (v.intoleranties) THEN ARRAY['gluten'] ELSE '{}'::text[] END
        ) AS c(code) WHERE public.foodlo_bevat(_teksten, c.code)) THEN false
      WHEN v.dieet IN ('vegetarisch', 'veganistisch', 'pescotarisch')
        AND public.foodlo_bevat(_teksten, 'vlees') THEN false
      WHEN v.dieet IN ('vegetarisch', 'veganistisch')
        AND (public.foodlo_bevat(_teksten, 'vis_dieet') OR public.foodlo_bevat(_teksten, 'schaaldieren')
          OR public.foodlo_bevat(_teksten, 'weekdieren')) THEN false
      WHEN v.dieet = 'veganistisch'
        AND (public.foodlo_bevat(_teksten, 'melk') OR public.foodlo_bevat(_teksten, 'eieren')
          OR public.foodlo_bevat(_teksten, 'dierlijk')) THEN false
      WHEN EXISTS (
        SELECT 1 FROM unnest(v.uitsluitingen) AS u(term), unnest(_teksten) AS t(n)
        WHERE char_length(public.foodlo_norm(u.term)) >= 3 AND t.n LIKE '%' || public.foodlo_norm(u.term) || '%'
      ) THEN false
      WHEN _ingr = 0 AND (cardinality(v.allergieen) > 0 OR cardinality(v.intoleranties) > 0) THEN NULL
      ELSE true
    END
  FROM public.huishouden_leden l
  LEFT JOIN public.lid_voeding v ON v.lid_id = l.id
  WHERE l.id = ANY (_leden)
    AND public.is_actief_gezinslid(l.group_id)
    AND (_eigenaar = auth.uid() OR EXISTS (
      SELECT 1 FROM public.group_members m
      WHERE m.group_id = l.group_id AND m.user_id = _eigenaar AND m.status = 'actief'));
END;
$$;

REVOKE ALL ON FUNCTION public.maaltijd_veilig_voor(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.maaltijd_veilig_voor(uuid, uuid[]) TO authenticated;
COMMIT;
