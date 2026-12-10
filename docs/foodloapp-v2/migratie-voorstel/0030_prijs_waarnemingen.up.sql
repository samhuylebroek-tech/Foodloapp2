-- VOORSTEL — NIET UITGEVOERD. M9-D (D-09, D-10, D-11): eigen prijzen op het account.
--
-- prijs_waarnemingen (één rij per prijs die jij zag of betaalde, bv. van je kasticket):
-- - product (zoals je het typte), een genormaliseerde sleutel, de winkel (naam), de prijs in cent,
--   de hoeveelheid + eenheid (voor de prijs per kg/l/stuk), de datum en de bron ('eigen' of
--   'ticket'). Nooit een winkelprijs die Foodlo zelf ophaalt: die komt pas met een echte
--   winkelkoppeling, met eigen afspraken.
-- - Prijzen zijn persoonlijk en NOOIT publiek: er is geen gedeelde prijsdatabank. Een prijs is
--   alleen zichtbaar voor jou en, als je hem met je gezin deelt (group_id), voor de eigenaar en de
--   actieve leden van dat gezin.
-- Rechten (RLS):
-- - lezen: eigen rijen + gedeelde rijen van een gezin waarvan je eigenaar of actief lid bent;
-- - maken, wijzigen, wissen: alleen je eigen rijen; delen met een gezin alleen als je er actief
--   lid (of eigenaar) van bent. Anoniem: niets.
-- - Account weg = eigen prijzen weg; gezin weg = prijzen blijven, alleen van jou.
-- - Bewaartermijn: prijzen ouder dan 2 jaar mogen opgeruimd worden (public.ruim_prijzen_op()).
--
-- budget_weken (voorstel 0014) krijgt een kolom `werkelijk`: wat je die week echt uitgaf (zelf
-- ingevuld), naast de schatting. De app bewaart dit tot dan op het toestel.
--
-- De app controleert eerst of de tabel bestaat en bewaart anders op het toestel
-- (src/lib/prijzen/eigen.ts, src/lib/prijzen/werkelijk.ts). Lokaal getest met
-- tests/rls/prijzen-0030.mjs (PGlite). Terugdraaien: 0030_prijs_waarnemingen.down.sql.

BEGIN;

CREATE TABLE public.prijs_waarnemingen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  product text NOT NULL CHECK (char_length(btrim(product)) BETWEEN 1 AND 120),
  sleutel text NOT NULL CHECK (char_length(sleutel) BETWEEN 1 AND 120),
  winkel text NOT NULL CHECK (char_length(btrim(winkel)) BETWEEN 1 AND 60),
  prijs_cent integer NOT NULL CHECK (prijs_cent BETWEEN 1 AND 100000),
  hoeveelheid numeric CHECK (hoeveelheid IS NULL OR (hoeveelheid > 0 AND hoeveelheid < 100000)),
  eenheid text NOT NULL DEFAULT '' CHECK (char_length(eenheid) <= 20),
  waargenomen_op date NOT NULL DEFAULT current_date
    CHECK (waargenomen_op <= current_date + 1 AND waargenomen_op > DATE '2020-01-01'),
  bron text NOT NULL DEFAULT 'eigen' CHECK (bron IN ('eigen', 'ticket')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX prijs_waarnemingen_user_idx
  ON public.prijs_waarnemingen (user_id, sleutel, waargenomen_op DESC);
CREATE INDEX prijs_waarnemingen_group_idx
  ON public.prijs_waarnemingen (group_id, sleutel) WHERE group_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.prijzen_gezin_lid(_group uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = _group AND g.owner_id = auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.group_members m
        WHERE m.group_id = _group AND m.user_id = auth.uid() AND m.status = 'actief'
      );
$$;
REVOKE ALL ON FUNCTION public.prijzen_gezin_lid(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prijzen_gezin_lid(uuid) TO authenticated;

ALTER TABLE public.prijs_waarnemingen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prijs_waarnemingen FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.prijs_waarnemingen TO authenticated;
GRANT ALL ON public.prijs_waarnemingen TO service_role;

CREATE POLICY prijzen_lezen ON public.prijs_waarnemingen FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
    OR (group_id IS NOT NULL AND public.prijzen_gezin_lid(group_id)));
CREATE POLICY prijzen_maken ON public.prijs_waarnemingen FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid())
    AND (group_id IS NULL OR public.prijzen_gezin_lid(group_id)));
CREATE POLICY prijzen_wijzigen ON public.prijs_waarnemingen FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid())
    AND (group_id IS NULL OR public.prijzen_gezin_lid(group_id)));
CREATE POLICY prijzen_wissen ON public.prijs_waarnemingen FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Bewaartermijn: prijzen ouder dan 2 jaar (voor een geplande taak, alleen de server).
CREATE OR REPLACE FUNCTION public.ruim_prijzen_op()
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH weg AS (
    DELETE FROM public.prijs_waarnemingen WHERE waargenomen_op < current_date - 730 RETURNING 1
  )
  SELECT count(*)::int FROM weg;
$$;
REVOKE ALL ON FUNCTION public.ruim_prijzen_op() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ruim_prijzen_op() TO service_role;

-- Wat je echt uitgaf, naast de schatting (alleen als 0014 er is).
DO $$
BEGIN
  IF to_regclass('public.budget_weken') IS NOT NULL THEN
    ALTER TABLE public.budget_weken ADD COLUMN IF NOT EXISTS werkelijk numeric(8,2)
      CHECK (werkelijk IS NULL OR (werkelijk >= 0 AND werkelijk <= 100000));
  END IF;
END $$;

COMMIT;
