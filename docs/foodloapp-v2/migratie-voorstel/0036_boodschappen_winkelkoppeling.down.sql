-- Terugdraaien van 0036. De keuze "welke winkel" per boodschap, sjabloonregel, productvoorkeur en in
-- de geschiedenis gaat verloren, net als kleur en klantenkaartwinkel van een winkel. De winkels zelf
-- (0029) en de sjablonen/voorkeuren (0001) blijven. Draai dit vóór 0029.down en 0001.down.
BEGIN;
ALTER TABLE IF EXISTS public.product_voorkeuren DROP COLUMN IF EXISTS store_id;
ALTER TABLE IF EXISTS public.shopping_template_items DROP COLUMN IF EXISTS store_id;
ALTER TABLE public.shopping_history DROP COLUMN IF EXISTS store_id;
DROP INDEX IF EXISTS public.shopping_items_store_idx;
ALTER TABLE public.shopping_items DROP COLUMN IF EXISTS store_id;
ALTER TABLE IF EXISTS public.stores
  DROP COLUMN IF EXISTS loyalty_store_slug,
  DROP COLUMN IF EXISTS kleur;
COMMIT;
