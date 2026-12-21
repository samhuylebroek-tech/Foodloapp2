-- VOORSTEL — NIET UITGEVOERD. M10-D (restpunt M10-B, DEEL 3F): "Wie kookt?" per geplande maaltijd.
-- Bouwt op 0010 (huishouden_leden, is_actief_gezinslid) en drizzle 0007/0024 (groups, group_members,
-- meal_plan.group_id, planner_edit).
-- Regels:
-- - één optionele kok per maaltijd: meal_plan.kok_lid_id → huishouden_leden(id); lid weg = kok leeg
--   (ON DELETE SET NULL), de maaltijd blijft;
-- - alleen een lid van HETZELFDE gezin: bij een gezinsmaaltijd (group_id) een lid van dat gezin; bij
--   een eigen maaltijd een lid van een gezin waar de eigenaar van de maaltijd actief lid of eigenaar is;
-- - de rechten volgen de gezinsrol: wie de kok kiest of wist, moet de maaltijd mogen wijzigen (de
--   bestaande RLS van meal_plan) én, als het niet zijn eigen maaltijd is, actief lid zijn met
--   planner_edit in dat gezin. Een lid dat het weekmenu alleen mag bekijken, kan de kok niet zetten;
--   een buitenstaander nooit;
-- - de kok is alleen een naam bij de maaltijd: geen invloed op allergie, dieet of voorstellen.
-- De app werkt zonder deze kolom: ze bewaart de keuze dan op het toestel (src/lib/wie-kookt.ts).
-- Lokaal getest met tests/rls/wie-kookt-0034.mjs (PGlite). Terugdraaien: 0034_wie_kookt.down.sql.

BEGIN;

ALTER TABLE public.meal_plan
  ADD COLUMN kok_lid_id uuid REFERENCES public.huishouden_leden(id) ON DELETE SET NULL;
CREATE INDEX meal_plan_kok_idx ON public.meal_plan (kok_lid_id) WHERE kok_lid_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.bewaak_kok()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  lid_groep uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.kok_lid_id IS NOT DISTINCT FROM OLD.kok_lid_id
     AND NEW.group_id IS NOT DISTINCT FROM OLD.group_id THEN
    RETURN NEW;
  END IF;
  IF NEW.kok_lid_id IS NULL THEN
    -- Niets gekozen bij het aanmaken, of de kok was al leeg: niets te controleren.
    IF TG_OP = 'INSERT' OR OLD.kok_lid_id IS NULL THEN RETURN NEW; END IF;
    -- Wissen: dezelfde rechten als kiezen, op het gezin van de vorige kok. Bestaat dat lid niet
    -- meer (ON DELETE SET NULL), dan is er niets meer te beschermen.
    SELECT l.group_id INTO lid_groep FROM public.huishouden_leden l WHERE l.id = OLD.kok_lid_id;
    IF lid_groep IS NULL THEN RETURN NEW; END IF;
  ELSE
    SELECT l.group_id INTO lid_groep FROM public.huishouden_leden l WHERE l.id = NEW.kok_lid_id;
    IF lid_groep IS NULL THEN
      RAISE EXCEPTION 'kok is geen gezinslid' USING ERRCODE = '23514';
    END IF;
    IF NEW.group_id IS NOT NULL THEN
      IF lid_groep <> NEW.group_id THEN
        RAISE EXCEPTION 'kok hoort niet bij dit gezin' USING ERRCODE = '23514';
      END IF;
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.group_members m
       WHERE m.group_id = lid_groep AND m.user_id = NEW.user_id AND m.status = 'actief'
    ) AND NOT EXISTS (
      SELECT 1 FROM public.groups g WHERE g.id = lid_groep AND g.owner_id = NEW.user_id
    ) THEN
      RAISE EXCEPTION 'kok hoort niet bij dit gezin' USING ERRCODE = '23514';
    END IF;
  END IF;
  -- Rechten volgen de gezinsrol. Server (service-sleutel, geen auth.uid()): controles hierboven volstaan.
  IF auth.uid() IS NULL OR NEW.user_id = auth.uid() THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.group_members m
     WHERE m.group_id = lid_groep AND m.user_id = auth.uid() AND m.status = 'actief'
       AND m.planner_edit
  ) AND NOT EXISTS (
    SELECT 1 FROM public.groups g WHERE g.id = lid_groep AND g.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'geen recht om de kok te kiezen' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.bewaak_kok() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER meal_plan_bewaak_kok
  BEFORE INSERT OR UPDATE OF kok_lid_id, group_id ON public.meal_plan
  FOR EACH ROW EXECUTE FUNCTION public.bewaak_kok();

COMMIT;
