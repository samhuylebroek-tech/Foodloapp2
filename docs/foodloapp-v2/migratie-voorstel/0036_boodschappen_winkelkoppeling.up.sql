-- VOORSTEL — NIET UITGEVOERD. M10-E (C-09): de winkelkoppelingen uit voorstel 0001, nu bovenop de
-- winkels-tabel van voorstel 0029.
--
-- Waarom apart: 0001 en 0029 maakten vroeger allebei `public.stores` aan. In volgorde uitgevoerd
-- gaf dat een mengvorm (gezin weg = winkels weg via 0001 i.p.v. "winkels blijven" uit 0029, twee
-- updated_at-triggers, geen standaard-eigenaar) en 0029.down liep vast op de verwijzingen van 0001.
-- Nu: 0029 is de enige eigenaar van `stores`; 0001 bevat alleen sjablonen, productvoorkeuren en
-- extra velden op een boodschap; dit voorstel legt de verbanden.
--
-- Vereist: 0001 (shopping_templates, product_voorkeuren) en 0029 (stores). Ontbreekt er één, dan
-- stopt dit voorstel zonder iets te veranderen.
-- Alles is additief: alleen nullable kolommen, ON DELETE SET NULL (winkel weg = boodschap blijft).
-- Geen nieuwe tabel, geen nieuwe beleidsregel: de bestaande RLS van elke tabel blijft gelden. Een
-- store_id kan naar een winkel wijzen; de RLS van stores bepaalt of je die winkel ook mag lezen
-- (een FK-controle zegt alleen bestaat/bestaat niet, zoals elke FK; geen inhoud).
-- Lokaal getest: tests/rls/migratie-repetitie.mjs --bundel volledige-reeks.
-- Terugdraaien: 0036_boodschappen_winkelkoppeling.down.sql.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.stores') IS NULL OR to_regprocedure('public.stores_vaste_velden()') IS NULL THEN
    RAISE EXCEPTION '0036 vereist voorstel 0029 (winkels) — eerst 0029 uitvoeren';
  END IF;
  IF to_regclass('public.shopping_templates') IS NULL OR to_regclass('public.product_voorkeuren') IS NULL THEN
    RAISE EXCEPTION '0036 vereist voorstel 0001 (sjablonen, productvoorkeuren) — eerst 0001 uitvoeren';
  END IF;
END $$;

-- Extra's op een winkel uit het oude 0001-ontwerp (beide optioneel).
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS kleur text CHECK (kleur IS NULL OR kleur ~ '^#[0-9a-fA-F]{6}$'),
  ADD COLUMN IF NOT EXISTS loyalty_store_slug text
    REFERENCES public.loyalty_stores(slug) ON DELETE SET NULL;

ALTER TABLE public.shopping_items
  ADD COLUMN IF NOT EXISTS store_id uuid REFERENCES public.stores(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS shopping_items_store_idx ON public.shopping_items (store_id)
  WHERE store_id IS NOT NULL;

ALTER TABLE public.shopping_history
  ADD COLUMN IF NOT EXISTS store_id uuid REFERENCES public.stores(id) ON DELETE SET NULL;

ALTER TABLE public.shopping_template_items
  ADD COLUMN IF NOT EXISTS store_id uuid REFERENCES public.stores(id) ON DELETE SET NULL;

ALTER TABLE public.product_voorkeuren
  ADD COLUMN IF NOT EXISTS store_id uuid REFERENCES public.stores(id) ON DELETE SET NULL;

COMMIT;
