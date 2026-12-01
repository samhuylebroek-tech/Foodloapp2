-- Voorstel 0027 (A-036, M1): een gezinsprofiel zonder account koppelen aan een account, met
-- akkoord van dat account. Vereist 0010. Raakt RLS (nieuwe tabel + functies): eerst staging,
-- met back-up en uitdrukkelijk akkoord van de eigenaar.
--
-- Waarom: "Lotte (kind)" en "Lotte Peeters (account)" staan er twee keer. De regels van 0010
-- laten (terecht) niemand het account van een ander aan een profiel hangen. Daarom in twee stappen:
--   1. wie het profiel beheert, stelt de koppeling voor (stel_lid_koppeling_voor);
--   2. het account zelf aanvaardt (aanvaard_lid_koppeling) of weigert (weiger_lid_koppeling).
-- Bij aanvaarden wordt het account eigenaar van het profiel (user_id en beheerder = account), een
-- eventueel tweede profiel van dat account in hetzelfde gezin wordt weggehaald (de voeding van het
-- beheerde profiel blijft, de toestemming moet het account daarna zelf opnieuw geven: de app
-- vraagt dat bij "Mijn voorkeuren").
BEGIN;

CREATE TABLE public.lid_koppelingen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lid_id uuid NOT NULL REFERENCES public.huishouden_leden(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  voorgesteld_door uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'voorgesteld' CHECK (status IN ('voorgesteld', 'aanvaard', 'geweigerd')),
  created_at timestamptz NOT NULL DEFAULT now(),
  beslist_op timestamptz
);
CREATE UNIQUE INDEX lid_koppelingen_open ON public.lid_koppelingen (lid_id)
  WHERE status = 'voorgesteld';

ALTER TABLE public.lid_koppelingen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lid_koppelingen FROM anon;
GRANT SELECT ON public.lid_koppelingen TO authenticated;
-- Lezen: wie voorstelde en het account. Schrijven alleen via de functies hieronder.
CREATE POLICY lid_koppelingen_lezen ON public.lid_koppelingen
  FOR SELECT TO authenticated
  USING (voorgesteld_door = auth.uid() OR account_id = auth.uid());

CREATE OR REPLACE FUNCTION public.stel_lid_koppeling_voor(_lid uuid, _account uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l public.huishouden_leden;
  nieuw uuid;
BEGIN
  SELECT * INTO l FROM public.huishouden_leden WHERE id = _lid;
  IF l.id IS NULL OR l.user_id IS NOT NULL OR l.beheerder_id IS DISTINCT FROM auth.uid()
     OR NOT public.is_actief_gezinslid(l.group_id) THEN
    RAISE EXCEPTION 'geen recht' USING ERRCODE = '42501';
  END IF;
  -- Het account hoort bij hetzelfde gezin (lid of uitgenodigd).
  IF NOT EXISTS (
    SELECT 1 FROM public.group_members m
    WHERE m.group_id = l.group_id AND m.user_id = _account AND m.status IN ('actief', 'uitgenodigd')
  ) THEN
    RAISE EXCEPTION 'account niet in dit gezin' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.lid_koppelingen (lid_id, account_id, voorgesteld_door)
  VALUES (_lid, _account, auth.uid())
  RETURNING id INTO nieuw;
  RETURN nieuw;
END;
$$;

CREATE OR REPLACE FUNCTION public.aanvaard_lid_koppeling(_koppeling uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k public.lid_koppelingen;
  l public.huishouden_leden;
BEGIN
  SELECT * INTO k FROM public.lid_koppelingen WHERE id = _koppeling;
  IF k.id IS NULL OR k.account_id IS DISTINCT FROM auth.uid() OR k.status <> 'voorgesteld' THEN
    RAISE EXCEPTION 'geen recht' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO l FROM public.huishouden_leden WHERE id = k.lid_id;
  -- Pas koppelen als het account echt bij het gezin hoort.
  IF NOT public.is_actief_gezinslid(l.group_id) THEN
    RAISE EXCEPTION 'aanvaard eerst de uitnodiging van het gezin' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.huishouden_leden
   WHERE group_id = l.group_id AND user_id = auth.uid() AND id <> l.id;
  UPDATE public.huishouden_leden SET user_id = auth.uid(), beheerder_id = auth.uid()
   WHERE id = l.id;
  UPDATE public.lid_koppelingen SET status = 'aanvaard', beslist_op = now() WHERE id = k.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.weiger_lid_koppeling(_koppeling uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.lid_koppelingen SET status = 'geweigerd', beslist_op = now()
   WHERE id = _koppeling AND account_id = auth.uid() AND status = 'voorgesteld';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'geen recht' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.stel_lid_koppeling_voor(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.aanvaard_lid_koppeling(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.weiger_lid_koppeling(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stel_lid_koppeling_voor(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.aanvaard_lid_koppeling(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.weiger_lid_koppeling(uuid) TO authenticated;

COMMIT;
