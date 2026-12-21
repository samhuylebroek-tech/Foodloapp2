-- TERUGDRAAIEN van voorstel 0032 (NIET UITGEVOERD): zet de drie functies letterlijk terug op de
-- tekst uit drizzle/migrations (zoek_gebruiker: 0012; nodig_gezinslid en accepteer_gezin: 0024),
-- inclusief search_path = public. De rechten veranderen niet (0032 herhaalde ze alleen).
-- Let op: dit is de stand van de REPO. Week de live definitie af (zie de kop van het .up-bestand),
-- dan hoort hier de live tekst te staan.

CREATE OR REPLACE FUNCTION public.zoek_gebruiker(_term text)
RETURNS TABLE(id uuid, display_name text, handle text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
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
    AND p.id <> auth.uid()
    AND length(trim(_term)) >= 2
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
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'niet aangemeld'; END IF;
  IF NOT public.in_groep(auth.uid(), _group) THEN RAISE EXCEPTION 'geen lid van dit gezin'; END IF;
  IF _user = auth.uid() THEN RAISE EXCEPTION 'dat ben je zelf'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user) THEN RAISE EXCEPTION 'gebruiker niet gevonden'; END IF;
  IF EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = _group AND m.user_id = _user) THEN
    RAISE EXCEPTION 'al uitgenodigd of al lid';
  END IF;
  INSERT INTO public.group_members (group_id, user_id, rol, status)
  VALUES (_group, _user, 'lid', 'uitgenodigd');
  RETURN _group;
END; $$;

CREATE OR REPLACE FUNCTION public.accepteer_gezin(_group uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'niet aangemeld'; END IF;
  UPDATE public.group_members
     SET status = 'actief'
   WHERE group_id = _group AND user_id = auth.uid() AND status = 'uitgenodigd';
  IF NOT FOUND THEN RAISE EXCEPTION 'uitnodiging niet gevonden'; END IF;
  RETURN _group;
END; $$;

REVOKE ALL ON FUNCTION public.zoek_gebruiker(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.zoek_gebruiker(text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.nodig_gezinslid(uuid, uuid) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.nodig_gezinslid(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.accepteer_gezin(uuid) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.accepteer_gezin(uuid) TO authenticated;
