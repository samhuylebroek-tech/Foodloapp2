-- VOORSTEL — NIET UITGEVOERD. M9-D (D-04, D-05, BUG-087): jouw winkels op het account.
--
-- Vervangt het `stores`-deel van voorstel 0001 (dat nooit is uitgevoerd: het verwijst naar een
-- functie public.in_groep die niet bestaat, en de app gebruikte de tabel nergens). Sjablonen en
-- productvoorkeuren uit 0001 blijven daar, apart.
-- CORRECTIE M10-A (BUG-265): public.in_groep(_user, _group) bestaat wél (drizzle/migrations 0007,
-- herzien in 0024 met status 'actief'), en 0001 loopt foutloos op PGlite bovenop de repo-migraties.
-- De echte reden om 0001 niet te gebruiken: de app sprak `stores` nooit aan, en 0001 en 0029 maken
-- allebei `stores` aan → voer NOOIT beide uit (0001 alleen nog voor sjablonen/productvoorkeuren,
-- na het `stores`-deel eruit te halen).
--
-- stores (één rij per winkel waar jij of je gezin winkelt):
-- - naam ("Colruyt Gent", "de bakker"), optioneel de keten (id uit src/lib/supermarkt/winkels.ts),
--   of dit je voorkeurswinkel is, leveringskosten en minimumbedrag (in cent, zelf ingevuld), en de
--   afdelingsvolgorde voor die winkel (categorie-id's), zodat het gezin dezelfde volgorde ziet.
-- - Geen prijzen (die staan in prijs_waarnemingen, voorstel 0030), geen klantenkaartnummers.
-- Rechten (RLS):
-- - lezen: je eigen winkels, en de gedeelde winkels (group_id) van een gezin waarvan je eigenaar
--   of ACTIEF lid bent (ook een kijker: dan winkel je in dezelfde volgorde);
-- - maken: alleen op eigen naam; met een gezin alleen als je daar boodschappen mag bewerken;
-- - wijzigen: de eigenaar van de rij, of een gezinslid met bewerkrecht op boodschappen
--   (shopping_edit); eigenaar en gezin van de rij kunnen daarbij niet veranderen (trigger);
--   een kijker wijzigt niets;
-- - wissen: alleen de eigenaar van de rij.
-- - Account weg = eigen winkels weg; gezin weg = gedeelde winkels blijven, alleen van de maker.
-- - Eén voorkeurswinkel per persoon bewaakt de app (geen unieke index: een upsert van meerdere
--   rijen zou dan halverwege botsen).
--
-- De app controleert eerst of de tabel bestaat (src/lib/module-beschikbaar.ts) en bewaart anders op
-- het toestel (src/lib/supermarkt/mijn-winkels.ts). Lokaal getest met tests/rls/winkels-0029.mjs.
-- Terugdraaien: 0029_winkels.down.sql.

BEGIN;

CREATE TABLE IF NOT EXISTS public.stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  naam text NOT NULL CHECK (char_length(btrim(naam)) BETWEEN 1 AND 60),
  categorie_volgorde text[] NOT NULL DEFAULT '{}' CHECK (cardinality(categorie_volgorde) <= 30),
  positie integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS keten text CHECK (keten IS NULL OR keten ~ '^[a-z0-9-]{1,30}$'),
  ADD COLUMN IF NOT EXISTS voorkeur boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS levering_cent integer
    CHECK (levering_cent IS NULL OR levering_cent BETWEEN 0 AND 10000),
  ADD COLUMN IF NOT EXISTS minimum_cent integer
    CHECK (minimum_cent IS NULL OR minimum_cent BETWEEN 0 AND 100000);
CREATE INDEX IF NOT EXISTS stores_user_idx ON public.stores (user_id);
CREATE INDEX IF NOT EXISTS stores_group_idx ON public.stores (group_id) WHERE group_id IS NOT NULL;

-- Gezin: eigenaar of actief lid (lezen), met bewerkrecht op boodschappen (schrijven).
CREATE OR REPLACE FUNCTION public.winkels_gezin_lezen(_group uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = _group AND g.owner_id = auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.group_members m
        WHERE m.group_id = _group AND m.user_id = auth.uid() AND m.status = 'actief'
      );
$$;
CREATE OR REPLACE FUNCTION public.winkels_gezin_bewerken(_group uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = _group AND g.owner_id = auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.group_members m
        WHERE m.group_id = _group AND m.user_id = auth.uid() AND m.status = 'actief'
          AND m.shopping_edit
      );
$$;
REVOKE ALL ON FUNCTION public.winkels_gezin_lezen(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.winkels_gezin_bewerken(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.winkels_gezin_lezen(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.winkels_gezin_bewerken(uuid) TO authenticated;

-- Eigenaar en gezin van een rij blijven vast; updated_at volgt de serverklok.
CREATE OR REPLACE FUNCTION public.stores_vaste_velden()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- ON DELETE SET NULL (gezin weg) loopt via een eigen trigger: dat mag.
  IF pg_trigger_depth() = 1 AND (NEW.user_id IS DISTINCT FROM OLD.user_id
     OR (NEW.group_id IS DISTINCT FROM OLD.group_id AND OLD.user_id <> auth.uid())) THEN
    RAISE EXCEPTION 'winkel: eigenaar of gezin kan niet veranderen' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS stores_vaste_velden ON public.stores;
CREATE TRIGGER stores_vaste_velden BEFORE UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.stores_vaste_velden();

ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stores FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stores TO authenticated;
GRANT ALL ON public.stores TO service_role;

-- De beleidsregels van 0001 (indien ooit uitgevoerd) maken plaats voor deze.
DROP POLICY IF EXISTS stores_eigen ON public.stores;
DROP POLICY IF EXISTS stores_gezin ON public.stores;

CREATE POLICY stores_lezen ON public.stores FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
    OR (group_id IS NOT NULL AND public.winkels_gezin_lezen(group_id)));
CREATE POLICY stores_maken ON public.stores FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid())
    AND (group_id IS NULL OR public.winkels_gezin_bewerken(group_id)));
CREATE POLICY stores_wijzigen ON public.stores FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())
    OR (group_id IS NOT NULL AND public.winkels_gezin_bewerken(group_id)))
  WITH CHECK ((group_id IS NULL AND user_id = (SELECT auth.uid()))
    OR (group_id IS NOT NULL AND public.winkels_gezin_bewerken(group_id)));
CREATE POLICY stores_wissen ON public.stores FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

COMMIT;
