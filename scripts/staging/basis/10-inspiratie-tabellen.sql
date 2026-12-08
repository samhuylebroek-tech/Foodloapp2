-- M8 — Brug tussen supabase/migrations en drizzle/migrations, alleen voor een LEEG staging-project.
-- BUG-011: inspiration_recipes en inspiration_ingredients hebben geen CREATE TABLE in de repository,
-- maar drizzle 0044–0047 verwijzen ernaar. Vorm uit src/integrations/supabase/types.ts (kolommen,
-- standaardwaarden en de twee vreemde sleutels), zoals tests/rls/supabase-nabootsing.sql.
-- RLS staat aan; de leesregels ("Actieve gebruikers lezen inspiratie…") komen uit drizzle 0046.
-- Geen schrijfregels: alleen de service role (server) vult deze tabellen.
BEGIN;
CREATE TABLE IF NOT EXISTS public.inspiration_recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bron_recipe_id uuid REFERENCES public.recipes(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT '',
  fingerprint text NOT NULL DEFAULT '',
  image_url text,
  instructions text[] NOT NULL DEFAULT '{}',
  tags text[] NOT NULL DEFAULT '{}',
  prep_minutes int NOT NULL DEFAULT 0,
  cook_minutes int NOT NULL DEFAULT 0,
  servings int NOT NULL DEFAULT 4,
  step_ingredients jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.inspiration_recipes ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.inspiration_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inspiration_id uuid NOT NULL REFERENCES public.inspiration_recipes(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  position int NOT NULL DEFAULT 0,
  quantity numeric,
  unit text NOT NULL DEFAULT ''
);
ALTER TABLE public.inspiration_ingredients ENABLE ROW LEVEL SECURITY;
COMMIT;
