-- Klein schema (bovenop de Supabase-nabootsing) om de dumplezer te toetsen aan ECHTE pg_dump-opmaak.
CREATE TABLE public.recepten (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  titel text NOT NULL,
  porties integer DEFAULT 2 CHECK (porties > 0 AND porties < 100),
  tags text[] NOT NULL DEFAULT '{}',
  gemaakt timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recepten_user_idx ON public.recepten (user_id);
ALTER TABLE public.recepten ENABLE ROW LEVEL SECURITY;
CREATE POLICY "eigen recepten lezen" ON public.recepten FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY recepten_alles ON public.recepten
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE FUNCTION public.zoek_gebruiker(_term text) RETURNS TABLE(id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$ SELECT r.id FROM public.recepten r WHERE r.titel = _term $$;
CREATE FUNCTION public.raak_aan() RETURNS trigger LANGUAGE plpgsql AS $_$
BEGIN
  NEW.gemaakt := now();
  RETURN NEW;
END $_$;
CREATE TRIGGER recepten_raak_aan BEFORE UPDATE ON public.recepten
  FOR EACH ROW EXECUTE FUNCTION public.raak_aan();
CREATE TYPE public.soort AS ENUM ('ontbijt', 'diner');
