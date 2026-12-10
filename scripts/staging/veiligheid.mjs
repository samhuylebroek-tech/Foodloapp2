/**
 * M7 — Veiligheidsregels voor de staging-automatisering (pure functies, zonder netwerk).
 * Zie scripts/staging/staging-migratie.mjs en docs/foodlo/MIGRATIE-RUNBOOK.md › "Met Claude uitvoeren".
 *
 * Nooit productie: een projectref is verplicht, gekende productierefs worden geweigerd, en de
 * projectnaam moet "staging" bevatten. Het token komt alleen uit de omgeving en wordt nooit getoond.
 */
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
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

// ---------------------------------------------------------------------------------------------
// M8 — Opbouwen van een LEEG staging-project (modus --opbouwen).
// ---------------------------------------------------------------------------------------------

/** De basislijn uit de voorstellen (alleen voor nieuwe omgevingen; productie heeft dit al). */
export const BASISLIJN =
  "docs/foodloapp-v2/migratie-voorstel/0002a_basislijn_recepten_fotos.up.sql";

/**
 * Alle bestanden voor een leeg project, in volgorde (paden relatief aan de repo):
 * aanvulling (rol) → supabase/migrations (op naam) → brug inspiratietabellen (BUG-011) →
 * drizzle/migrations (op naam) → basislijn 0002a → opslagbucket. Dezelfde volgorde als de
 * PGlite-replica in tests/rls/databank.mjs (supabase vóór drizzle; BUG-011: in productie onbekend).
 */
export function opbouwBestanden(repo) {
  const map = (m) =>
    readdirSync(path.join(repo, m))
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => `${m}/${f}`);
  return [
    "scripts/staging/basis/00-supabase-aanvulling.sql",
    ...map("supabase/migrations"),
    "scripts/staging/basis/10-inspiratie-tabellen.sql",
    ...map("drizzle/migrations"),
    BASISLIJN,
    "scripts/staging/basis/90-opslag-buckets.sql",
  ];
}

/** Namen van de tabellen in schema public die een SQL-tekst aanmaakt (CREATE TABLE). */
export function tabelNamen(sql) {
  const namen = new Set();
  const re =
    /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi;
  // Commentaar weg; een naam met een ander schema ervoor (auth.x, storage.x) past niet in `re`.
  for (const m of String(sql)
    .replace(/--[^\n]*/g, "")
    .matchAll(re))
    namen.add(m[1].toLowerCase());
  return namen;
}

/**
 * Hoeveel app-objecten staan er al in public? Een leeg Supabase-project heeft er 0. Functies van
 * extensies (bv. pgcrypto als die in public staat) tellen niet mee.
 */
export const LEEG_SQL = `SELECT
  (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','f')) AS tabellen,
  (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND NOT EXISTS (SELECT 1 FROM pg_depend d
      WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')) AS functies,
  (SELECT count(*)::int FROM storage.buckets WHERE id = 'recipe-photos') AS bucket`;

/** Weigering als het project niet leeg is (nooit overschrijven). */
export function controleerLeeg(rij) {
  if (!rij) return "Geweigerd: kon niet nagaan of het project leeg is.";
  const { tabellen = 0, functies = 0, bucket = 0 } = rij;
  if (tabellen > 0 || functies > 0 || bucket > 0)
    return `Geweigerd: dit project is niet leeg (public: ${tabellen} tabel(len), ${functies} functie(s); bucket recipe-photos: ${bucket}). --opbouwen werkt alleen op een nieuw, leeg staging-project en overschrijft nooit iets.`;
  return null;
}

/** Controles na het opbouwen (vóór de bundel 0009 → 0010 → 0027). */
export function basisControles(verwachteTabellen) {
  const lijst = [...verwachteTabellen].sort();
  const sqlLijst = lijst.map((t) => `'${t.replace(/'/g, "")}'`).join(",");
  return [
    {
      naam: `Alle ${lijst.length} tabellen uit de migraties bestaan`,
      sql: `SELECT t AS ontbreekt FROM unnest(ARRAY[${sqlLijst}]::text[]) t
        WHERE to_regclass('public.' || quote_ident(t)) IS NULL`,
      ok: (rijen) => rijen.length === 0,
    },
    {
      naam: "RLS staat aan op elke tabel in public",
      sql: `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity`,
      ok: (rijen) => rijen.length === 0,
    },
    {
      naam: "Kernfuncties bestaan (has_share, groep_recht, samen_in_groep, is_admin, handle_new_user)",
      sql: `SELECT DISTINCT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND proname IN ('has_share','groep_recht','samen_in_groep','is_admin','handle_new_user')`,
      ok: (rijen) => rijen.length === 5,
    },
    {
      naam: "Nieuw account krijgt een profiel (trigger op auth.users)",
      sql: `SELECT t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'auth' AND c.relname = 'users' AND NOT t.tgisinternal`,
      ok: (rijen) => rijen.length >= 1,
    },
    {
      naam: "Basislijn 0002a: recepten alleen via has_share; brede fotoleesregel weg",
      sql: `SELECT
        EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'recipes'
          AND policyname = 'recipes_select' AND qual LIKE '%has_share%') AS recepten,
        EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname = 'recipe_photos_read_zichtbaar') AS zichtbaar,
        NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname = 'recipe_photos_read') AS breed_weg`,
      ok: (rijen) => rijen.length === 1 && Object.values(rijen[0]).every((w) => w === true),
    },
    {
      naam: "Bucket recipe-photos bestaat en is privé",
      sql: `SELECT id, public FROM storage.buckets WHERE id = 'recipe-photos'`,
      ok: (rijen) => rijen.length === 1 && rijen[0].public === false,
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// M10-E — De volledige reeks voorstellen (0001 … laatste) als tweede bundel. Standaard droog;
// echt uitvoeren vraagt --uitvoeren én --bevestig <project-ref> (zelfde ref nog eens typen).
// ---------------------------------------------------------------------------------------------

export const BUNDELS = ["staging-go", "volledige-reeks"];

/**
 * Bestandsnamen (zonder .up.sql/.down.sql) van een bundel, in volgorde van uitvoeren.
 * volledige-reeks = elk voorstel in docs/foodloapp-v2/migratie-voorstel, op nummer (0003 vóór 0003b),
 * behalve de basislijn 0002a (die hoort bij het opbouwen van een leeg project).
 */
export function bundelBestanden(naam, repo) {
  if (naam === "staging-go") return [...BUNDEL_STAGING_GO];
  if (naam !== "volledige-reeks") throw new Error(`Onbekende bundel: ${naam}`);
  const map = path.join(repo, "docs/foodloapp-v2/migratie-voorstel");
  const namen = readdirSync(map)
    .map((f) => /^((\d{4}[a-z]?)_[a-z0-9_]+)\.up\.sql$/.exec(f))
    .filter((m) => m && m[2] !== "0002a")
    .map((m) => m[1])
    .sort();
  for (const n of namen)
    if (!existsSync(path.join(map, `${n}.down.sql`)))
      throw new Error(`Voorstel ${n} heeft geen .down.sql (geen terugdraaiplan)`);
  return namen;
}

/** Vereisten vóór de volledige reeks: basisschema aanwezig, geen enkel voorstel al uitgevoerd. */
export const VEREIST_VOLLEDIG_SQL = `SELECT
  to_regclass('public.groups') IS NOT NULL AS groups,
  to_regclass('public.meal_plan') IS NOT NULL AS meal_plan,
  to_regclass('public.recipes') IS NOT NULL AS recipes,
  to_regclass('public.shopping_items') IS NOT NULL AS shopping_items,
  to_regclass('public.loyalty_stores') IS NOT NULL AS loyalty_stores,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
    AND table_name = 'group_members' AND column_name = 'status') AS group_members_status,
  to_regclass('public.shopping_templates') IS NULL AND to_regclass('public.stores') IS NULL
    AND to_regclass('public.creators') IS NULL AND to_regclass('public.persoonlijke_voeding') IS NULL
    AND to_regclass('public.recept_likes') IS NULL AS nog_niet_uitgevoerd`;

/** Generieke controles na de volledige reeks (geen tabellen hard gecodeerd behalve de kern). */
export const CONTROLES_VOLLEDIG = [
  {
    naam: "RLS staat aan op elke tabel in public",
    sql: `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity`,
    ok: (rijen) => rijen.length === 0,
  },
  {
    naam: "Elke SECURITY DEFINER-functie in public heeft een vaste search_path",
    sql: `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prosecdef
        AND NOT coalesce(array_to_string(p.proconfig, ','), '') ~ 'search_path='`,
    ok: (rijen) => rijen.length === 0,
  },
  {
    naam: "Geen schrijf-policy voor anon/public op een tabel uit de voorstellen",
    sql: `SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public'
      AND tablename IN ('stores','shopping_templates','shopping_template_items','product_voorkeuren',
        'creators','persoonlijke_voeding','huishouden_leden','lid_voeding','partners','recept_likes',
        'prijs_waarnemingen','restjes','toestemmingen')
      AND ('anon' = ANY(roles) OR 'public' = ANY(roles)) AND cmd <> 'SELECT'`,
    ok: (rijen) => rijen.length === 0,
  },
  {
    naam: "stores komt alleen uit 0029 (gezin weg = winkel blijft; één updated_at-trigger)",
    sql: `SELECT
      (SELECT confdeltype FROM pg_constraint WHERE conrelid = 'public.stores'::regclass
        AND contype = 'f' AND conname LIKE '%group_id%') AS gezin_weg,
      (SELECT count(*)::int FROM pg_trigger WHERE tgrelid = 'public.stores'::regclass
        AND NOT tgisinternal) AS triggers`,
    ok: (rijen) => rijen.length === 1 && rijen[0].gezin_weg === "n" && rijen[0].triggers === 1,
  },
  {
    naam: "Gezinsfuncties van de app bestaan (zoek_gebruiker, nodig_gezinslid, accepteer_gezin)",
    sql: `SELECT DISTINCT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND proname IN ('zoek_gebruiker','nodig_gezinslid','accepteer_gezin')`,
    ok: (rijen) => rijen.length === 3,
  },
];

/**
 * Bewuste resten na de downs van de volledige reeks (staan in de .down-bestanden zelf uitgelegd).
 * Alles wat niet onder deze regels valt, moet exact terug naar de beginstand.
 */
export const BEWUSTE_RESTEN = {
  "staging-go": [],
  "volledige-reeks": [
    {
      regel: /^enum \| public\.admin_role \| finance$/,
      reden: "0002.down: PostgreSQL kan een enumwaarde niet weghalen",
    },
    {
      regel: /^rel \| public \| admin_audit_log \|/,
      reden: "0022.down laat de ingetrokken schrijfrechten op het auditlog ingetrokken (veiliger)",
    },
  ],
};

/** Projectnamen die op productie wijzen, ook als er "staging" in staat. */
export function controleerGeenProductieNaam(naam) {
  if (typeof naam === "string" && /(prod|productie|production|live)/i.test(naam))
    return `Geweigerd: de projectnaam lijkt op productie ("prod", "live" …). Gebruik een apart project met alleen "staging" in de naam.`;
  return null;
}

/**
 * Weigert een ref die in een databank- of Supabase-adres uit de omgeving staat (die adressen wijzen
 * naar de app zelf, dus naar productie). De waarden worden alleen vergeleken, nooit getoond.
 */
export function controleerGeenProductieUrl(ref, env) {
  const namen = [
    "SUPABASE_URL",
    "VITE_SUPABASE_URL",
    "SUPABASE_DB_URL",
    "DATABASE_URL",
    "SUPABASE_PROJECT_ID",
    "VITE_SUPABASE_PROJECT_ID",
  ];
  for (const n of namen) {
    const w = String(env?.[n] ?? "");
    if (ref && w.includes(ref))
      return `Geweigerd: deze ref staat in ${n} van je omgeving (het adres van de app zelf = productie).`;
  }
  return null;
}

/** De bevestiging: dezelfde ref nog eens, met --bevestig. */
export function controleerBevestiging(ref, bevestig) {
  if (bevestig !== ref)
    return `Geweigerd: de volledige reeks echt uitvoeren vraagt --bevestig <project-ref> (dezelfde ref nog eens). Zonder bevestiging gebeurt niets.`;
  return null;
}
