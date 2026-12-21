-- VOORSTEL — NIET UITGEVOERD. M11 werkpunt 7: gedeelde rem (rate limiting) over alle
-- serverinstanties heen.
--
-- Waarom: de rem van de app (src/lib/kostrem.ts, `Venster`) telt in het geheugen van één
-- serverinstantie. Op Cloudflare draaien veel instanties: een aanvaller kan de grens zo
-- vermenigvuldigen. Met deze tabel + functie telt de server (src/lib/beveiliging/rem.ts,
-- `GedeeldVenster`) in de databank; ontbreekt dit voorstel, dan valt de app vanzelf terug op de
-- geheugenrem (geen gedragsverschil, geen fout).
--
-- Wat er komt:
--   - tabel public.rem_tellers (sleutel, venster_start, aantal): vast tijdvenster per sleutel.
--     De sleutel is "soort:HMAC-SHA-256(servergeheim, ...)": nooit een IP-adres of e-mailadres in
--     klare tekst, en zonder het geheim niet terug te rekenen.
--     RLS aan, GEEN enkele policy: anon en authenticated lezen of schrijven er niets.
--   - functie public.rem_neem(p_sleutel, p_max, p_venster_sec) → boolean: telt +1 en zegt of het
--     nog binnen de grens is. Atomair (INSERT … ON CONFLICT … RETURNING), dus ook bij gelijktijdige
--     verzoeken correct. SECURITY DEFINER met lege search_path. Alleen voor service_role.
--   - functie public.rem_opruimen() → integer: wist vensters ouder dan 2 dagen. Alleen
--     service_role (bv. vanuit de bestaande cron, of pg_cron als de eigenaar dat wil).
-- Grenzen in de functie zelf: sleutel 1–200 tekens, max 1–100000, venster 1 s – 7 dagen; anders
-- "nee" (veilige kant). Elke rij ≈ 100 bytes; vensters worden opgeruimd → kleine tabel.
--
-- Kosten: één INSERT/UPDATE per begrensde actie (AI, vertalen, link inlezen, uitnodigen),
-- geen extra dienst.
-- Terugdraaien: 0037_rem.down.sql (tabel + functies weg; de app valt terug op de geheugenrem).
-- Test: tests/rls/rem-0037.mjs (PGlite: rechten, telling, venster, gelijktijdig, heen+terug+heen).
BEGIN;

CREATE TABLE IF NOT EXISTS public.rem_tellers (
  sleutel text NOT NULL CHECK (length(sleutel) BETWEEN 1 AND 200),
  venster_start timestamptz NOT NULL,
  aantal integer NOT NULL DEFAULT 0 CHECK (aantal >= 0),
  PRIMARY KEY (sleutel, venster_start)
);
CREATE INDEX IF NOT EXISTS rem_tellers_venster_idx ON public.rem_tellers (venster_start);

ALTER TABLE public.rem_tellers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rem_tellers FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rem_tellers TO service_role;

CREATE OR REPLACE FUNCTION public.rem_neem(p_sleutel text, p_max integer, p_venster_sec integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start timestamptz;
  v_aantal integer;
BEGIN
  IF p_sleutel IS NULL OR length(p_sleutel) NOT BETWEEN 1 AND 200
     OR p_max IS NULL OR p_max NOT BETWEEN 1 AND 100000
     OR p_venster_sec IS NULL OR p_venster_sec NOT BETWEEN 1 AND 604800 THEN
    RETURN false;
  END IF;
  v_start := to_timestamp(floor(extract(epoch FROM pg_catalog.now()) / p_venster_sec) * p_venster_sec);
  INSERT INTO public.rem_tellers AS t (sleutel, venster_start, aantal)
  VALUES (p_sleutel, v_start, 1)
  ON CONFLICT (sleutel, venster_start) DO UPDATE SET aantal = t.aantal + 1
  RETURNING t.aantal INTO v_aantal;
  RETURN v_aantal <= p_max;
END;
$$;

CREATE OR REPLACE FUNCTION public.rem_opruimen()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH weg AS (
    DELETE FROM public.rem_tellers
    WHERE venster_start < pg_catalog.now() - interval '2 days'
    RETURNING 1
  )
  SELECT count(*)::integer FROM weg;
$$;

REVOKE ALL ON FUNCTION public.rem_neem(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rem_opruimen() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rem_neem(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.rem_opruimen() TO service_role;

COMMENT ON TABLE public.rem_tellers IS
  'M11: gedeelde rem (rate limiting). Sleutels zijn HMAC-gehasht; alleen de server (service_role).';

COMMIT;
