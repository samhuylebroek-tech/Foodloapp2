/**
 * M7 — Veiligheidsregels voor de staging-automatisering (pure functies, zonder netwerk).
 * Zie scripts/staging/staging-migratie.mjs en docs/foodlo/MIGRATIE-RUNBOOK.md › "Met Claude uitvoeren".
 *
 * Nooit productie: een projectref is verplicht, gekende productierefs worden geweigerd, en de
 * projectnaam moet "staging" bevatten. Het token komt alleen uit de omgeving en wordt nooit getoond.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

/** De door de eigenaar goedgekeurde bundel (GO 2 dec 2026, enkel staging), in volgorde. */
export const BUNDEL_STAGING_GO = [
  "0009_persoonlijke_voeding",
  "0010_huishouden_leden",
  "0027_lid_koppelen",
];

/** Het echte Management API-adres; daarnaast mag alleen een lokale nep-API (tests). */
export const ECHTE_API = "https://api.supabase.com";

/** Supabase-projectrefs zijn 20 kleine letters. */
export function controleerRef(ref) {
  if (!ref) return "Geef --project-ref <ref> mee (verplicht; er is geen standaardproject).";
  if (!/^[a-z]{20}$/.test(ref))
    return "Ongeldige projectref: verwacht 20 kleine letters (Supabase › Project Settings › General).";
  return null;
}

/**
 * Gekende productierefs uit de configuratie van de repository (nooit getoond, alleen vergeleken):
 * project_id in supabase/config.toml, *.supabase.co-adressen en *_PROJECT_ID/_PROJECT_REF in
 * .env.example en de Supabase-client.
 */
export function productieRefs(repo) {
  const bronnen = [
    "supabase/config.toml",
    ".env.example",
    "src/integrations/supabase/client.ts",
    "src/integrations/supabase/client.server.ts",
  ];
  const refs = new Set();
  for (const b of bronnen) {
    const p = path.join(repo, b);
    if (!existsSync(p)) continue;
    const tekst = readFileSync(p, "utf8");
    for (const m of tekst.matchAll(/project_id\s*=\s*["']([a-z]{20})["']/g)) refs.add(m[1]);
    for (const m of tekst.matchAll(/\b([a-z]{20})\.supabase\.co\b/g)) refs.add(m[1]);
    for (const m of tekst.matchAll(/PROJECT_(?:ID|REF)\s*=\s*["']?([a-z]{20})\b/g)) refs.add(m[1]);
  }
  return refs;
}

export function controleerNietProductie(ref, refs) {
  return refs.has(ref)
    ? "Geweigerd: dit is een gekend productieproject (uit de configuratie van de repository)."
    : null;
}

export function controleerProjectnaam(naam) {
  if (typeof naam !== "string" || !/staging/i.test(naam))
    return 'Geweigerd: de projectnaam bevat geen "staging". Alleen een apart staging-project mag.';
  return null;
}

/** Alleen de echte API of een lokale nep-API (127.0.0.1/localhost, voor de tests). */
export function controleerApi(url) {
  if (url === ECHTE_API) return null;
  try {
    const u = new URL(url);
    if (u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost"))
      return null;
  } catch {
    /* hieronder */
  }
  return `Geweigerd: --api mag alleen ${ECHTE_API} of een lokale nep-API (127.0.0.1) zijn.`;
}

/** Het rapport hoort niet in de repository (kan projectgegevens bevatten). */
export function controleerRapportPad(pad, repo) {
  const echt = (p) => {
    try {
      return realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  const doel = path.resolve(pad);
  const map = echt(path.dirname(doel));
  const r = echt(repo);
  if (map === r || map.startsWith(r + path.sep))
    return "Geweigerd: schrijf het rapport buiten de repository (bv. in /tmp).";
  return null;
}

/** Vervangt het token overal door ***; ook in foutmeldingen van de API. */
export function verberg(tekst, token) {
  const s = String(tekst ?? "");
  if (!token || token.length < 4) return s;
  return s.split(token).join("***");
}

/**
 * Vingerafdruk van het schema (public + storage) als gesorteerde tekstregels, in één SELECT die
 * zowel op Supabase als op PGlite werkt. Dezelfde onderdelen als tests/rls/migratie-repetitie.mjs.
 */
export const VINGERAFDRUK_SQL = `
WITH s AS (SELECT unnest(ARRAY['public','storage']) AS n)
SELECT r FROM (
  SELECT concat_ws(' | ', 'rel', n.nspname, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity,
    coalesce((SELECT string_agg(x::text, ',' ORDER BY x::text) FROM unnest(c.relacl) x), '')) AS r
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN (SELECT n FROM s) AND c.relkind IN ('r','v','m','S','p','i')
  UNION ALL
  SELECT concat_ws(' | ', 'kol', n.nspname, c.relname, a.attname, format_type(a.atttypid, a.atttypmod),
    a.attnotnull, coalesce(pg_get_expr(d.adbin, d.adrelid), ''),
    coalesce((SELECT string_agg(x::text, ',' ORDER BY x::text) FROM unnest(a.attacl) x), ''))
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
  WHERE n.nspname IN (SELECT n FROM s) AND c.relkind IN ('r','v','p') AND a.attnum > 0 AND NOT a.attisdropped
  UNION ALL
  SELECT concat_ws(' | ', 'con', n.nspname, c.relname, k.conname, pg_get_constraintdef(k.oid))
  FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN (SELECT n FROM s)
  UNION ALL
  SELECT concat_ws(' | ', 'idx', schemaname, tablename, indexdef) FROM pg_indexes
  WHERE schemaname IN (SELECT n FROM s)
  UNION ALL
  SELECT concat_ws(' | ', 'pol', schemaname, tablename, policyname, permissive, array_to_string(roles, ','),
    cmd, coalesce(qual, ''), coalesce(with_check, ''))
  FROM pg_policies WHERE schemaname IN (SELECT n FROM s)
  UNION ALL
  SELECT concat_ws(' | ', 'fn', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), p.prosecdef,
    coalesce(array_to_string(p.proconfig, ','), ''), md5(p.prosrc),
    coalesce((SELECT string_agg(x::text, ',' ORDER BY x::text) FROM unnest(p.proacl) x), ''))
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname IN (SELECT n FROM s)
  UNION ALL
  SELECT concat_ws(' | ', 'trg', n.nspname, c.relname, t.tgname, pg_get_triggerdef(t.oid))
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN (SELECT n FROM s) AND NOT t.tgisinternal
  UNION ALL
  SELECT concat_ws(' | ', 'enum', n.nspname || '.' || t.typname, e.enumlabel)
  FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace
  WHERE n.nspname IN (SELECT n FROM s)
) alles ORDER BY r`;

/** Wat weg is en wat erbij kwam, tussen twee vingerafdrukken. */
export function schemaVerschil(voor, na) {
  const v = new Set(voor);
  const n = new Set(na);
  return { weg: voor.filter((x) => !n.has(x)), erbij: na.filter((x) => !v.has(x)) };
}

/** Wat er vóór 0009/0010/0027 moet bestaan (runbook stap 0.3). */
export const VEREIST_SQL = `SELECT
  to_regclass('public.groups') IS NOT NULL AS groups,
  to_regclass('public.meal_plan') IS NOT NULL AS meal_plan,
  to_regclass('public.recipes') IS NOT NULL AS recipes,
  to_regclass('public.recipe_ingredients') IS NOT NULL AS recipe_ingredients,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
    AND table_name = 'group_members' AND column_name = 'status') AS group_members_status,
  to_regclass('public.persoonlijke_voeding') IS NULL AND to_regclass('public.huishouden_leden') IS NULL
    AND to_regclass('public.lid_koppelingen') IS NULL AS nog_niet_uitgevoerd`;

/** De controles uit het runbook (stap 4), elk met een verwachting op de rijen. */
export const RUNBOOK_CONTROLES = [
  {
    naam: "Nieuwe tabellen bestaan (geen NULL)",
    sql: `SELECT to_regclass('public.persoonlijke_voeding')::text AS a, to_regclass('public.huishouden_leden')::text AS b,
      to_regclass('public.lid_voeding')::text AS c, to_regclass('public.maaltijd_eters')::text AS d,
      to_regclass('public.lid_koppelingen')::text AS e`,
    ok: (rijen) => rijen.length === 1 && Object.values(rijen[0]).every((w) => w !== null),
  },
  {
    naam: "RLS staat aan op de vijf nieuwe tabellen",
    sql: `SELECT relname, relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND relname IN ('persoonlijke_voeding','huishouden_leden','lid_voeding','maaltijd_eters','lid_koppelingen')`,
    ok: (rijen) => rijen.length === 5 && rijen.every((r) => r.relrowsecurity === true),
  },
  {
    naam: "Servercheck en koppelfuncties zijn SECURITY DEFINER met vaste search_path",
    sql: `SELECT proname, prosecdef, coalesce(array_to_string(proconfig, ','), '') AS cfg FROM pg_proc
      WHERE proname IN ('maaltijd_veilig_voor','stel_lid_koppeling_voor','aanvaard_lid_koppeling')`,
    ok: (rijen) =>
      rijen.length >= 3 && rijen.every((r) => r.prosecdef === true && /search_path=/.test(r.cfg)),
  },
  {
    naam: "Geen schrijf-policy voor anon/public op de nieuwe tabellen",
    sql: `SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public'
      AND tablename IN ('persoonlijke_voeding','huishouden_leden','lid_voeding','maaltijd_eters','lid_koppelingen')
      AND ('anon' = ANY(roles) OR 'public' = ANY(roles)) AND cmd <> 'SELECT'`,
    ok: (rijen) => rijen.length === 0,
  },
];
