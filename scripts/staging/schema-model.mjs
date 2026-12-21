/**
 * M10-E — Schemamodel voor het vergelijken van een live schema (pg_dump --schema-only, door de
 * eigenaar aangeleverd) met het schema dat de repo verwacht (opgebouwd op PGlite).
 *
 * Pure functies, zonder netwerk en zonder databankverbinding naar buiten:
 * - `leesDump(tekst)`       pg_dump-tekst → model (ook `supabase db dump`, met aanhalingstekens);
 * - `modelUitCatalogus(db)` PGlite (of een andere lokale PostgreSQL) → model;
 * - `dumpUitCatalogus(db)`  PGlite → tekst in pg_dump-stijl (voor de tests: "PGlite-dumps");
 * - `vergelijk(verwacht, live)` → lijst verschillen, elk met soort, sleutel en ernst.
 *
 * Het model bevat per schema (standaard public + storage): tabellen met kolommen, RLS aan/uit,
 * constraints, indexen, policies, functies (argumenten, SECURITY DEFINER, search_path, vingerafdruk
 * van de body), triggers en enums. Functiebodies worden nooit getoond, alleen een korte md5.
 */
import { createHash } from "node:crypto";

export const STANDAARD_SCHEMAS = ["public", "storage"];

/** Functies die de app rechtstreeks aanroept en waarvan de live definitie onzeker is (M10-A). */
export const KRITIEKE_FUNCTIES = ["zoek_gebruiker", "nodig_gezinslid", "accepteer_gezin"];

const md5 = (s) => createHash("md5").update(s).digest("hex").slice(0, 12);

/** Aanhalingstekens rond namen weg, witruimte samen, buitenste haakjes weg (pg_dump-varianten). */
export function normaliseer(expr) {
  let s = String(expr ?? "")
    .replace(/"/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // Overbodige buitenste haakjes, zolang ze het hele stuk omsluiten.
  for (;;) {
    if (!(s.startsWith("(") && s.endsWith(")"))) break;
    let diepte = 0;
    let omsluit = true;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "(") diepte++;
      else if (s[i] === ")") diepte--;
      if (diepte === 0 && i < s.length - 1) {
        omsluit = false;
        break;
      }
    }
    if (!omsluit) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}

const naam = (s) => String(s).replace(/"/g, "").trim();
/** "public.x" of "x" → { schema, naam }. */
function splitsNaam(volledig, standaard = "public") {
  const delen = naam(volledig).split(".");
  return delen.length > 1
    ? { schema: delen[0], naam: delen.slice(1).join(".") }
    : { schema: standaard, naam: delen[0] };
}
/** Argumentenlijst zonder DEFAULT-waarden en zonder namen van IN-argumenten weg te gooien. */
export function normaliseerArgumenten(args) {
  return splitsTopNiveau(String(args ?? ""), ",")
    .map((a) => a.replace(/\s+DEFAULT\s+[\s\S]*$/i, "").replace(/\s*=\s*[\s\S]*$/, ""))
    .map((a) => normaliseer(a))
    .filter(Boolean)
    .join(", ");
}
/** search_path-waarde → "public" / "" / "public,pg_temp". */
export function normaliseerZoekpad(w) {
  if (w == null) return null;
  return String(w).replace(/["'\s]/g, "");
}

function splitsTopNiveau(s, teken) {
  const uit = [];
  let diepte = 0;
  let inTekst = false;
  let huidig = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    // '' binnen een tekst zet de vlag twee keer om: netto ongewijzigd.
    if (c === "'") inTekst = !inTekst;
    if (!inTekst) {
      if (c === "(" || c === "[") diepte++;
      else if (c === ")" || c === "]") diepte--;
      else if (c === teken && diepte === 0) {
        uit.push(huidig);
        huidig = "";
        continue;
      }
    }
    huidig += c;
  }
  if (huidig.trim()) uit.push(huidig);
  return uit;
}

export function leegModel() {
  return {
    tabellen: {},
    policies: {},
    functies: {},
    triggers: {},
    indexen: {},
    constraints: {},
    enums: {},
    waarschuwingen: [],
  };
}

function tabel(model, schema, t) {
  const k = `${schema}.${t}`;
  return (model.tabellen[k] ??= { kolommen: {}, rls: false });
}

// ---------------------------------------------------------------------------------------------
// pg_dump-tekst lezen
// ---------------------------------------------------------------------------------------------

/** Splitst SQL in instructies op `;`, met respect voor '…', "…", $tag$…$tag$ en commentaar. */
export function splitsInstructies(sql) {
  const uit = [];
  let huidig = "";
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    if (c === "-" && sql[i + 1] === "-") {
      const eind = sql.indexOf("\n", i);
      i = eind < 0 ? n : eind + 1;
      huidig += "\n";
      continue;
    }
    if (c === "/" && sql[i + 1] === "*") {
      const eind = sql.indexOf("*/", i + 2);
      i = eind < 0 ? n : eind + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n) {
        if (sql[j] === c && sql[j + 1] === c) j += 2;
        else if (sql[j] === c) break;
        else j++;
      }
      huidig += sql.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === "$") {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 64));
      if (m) {
        const tag = m[0];
        const eind = sql.indexOf(tag, i + tag.length);
        const stop = eind < 0 ? n : eind + tag.length;
        huidig += sql.slice(i, stop);
        i = stop;
        continue;
      }
    }
    if (c === ";") {
      if (huidig.trim()) uit.push(huidig.trim());
      huidig = "";
      i++;
      continue;
    }
    huidig += c;
    i++;
  }
  if (huidig.trim()) uit.push(huidig.trim());
  return uit;
}

const ID = String.raw`(?:"(?:[^"]|"")+"|[A-Za-z_][A-Za-z0-9_$]*)`;
const QN = String.raw`${ID}(?:\.${ID})?`;

/** Leest een pg_dump --schema-only (of `supabase db dump`) in. Onbekende instructies tellen niet mee. */
export function leesDump(tekst, schemas = STANDAARD_SCHEMAS) {
  const model = leegModel();
  const binnen = (s) => schemas.includes(s);
  let gegevensregels = 0;
  for (const ruw of splitsInstructies(String(tekst))) {
    const st = ruw.replace(/^\s+/, "");
    let m;
    if (/^(COPY|INSERT\s+INTO)\s/i.test(st)) {
      gegevensregels++;
      continue;
    }
    // CREATE TABLE
    if (
      (m = new RegExp(
        String.raw`^CREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(${QN})\s*\(([\s\S]*)\)\s*(?:INHERITS[\s\S]*|PARTITION[\s\S]*)?$`,
        "i",
      ).exec(st))
    ) {
      const { schema, naam: t } = splitsNaam(m[1]);
      if (!binnen(schema)) continue;
      const tb = tabel(model, schema, t);
      for (const deel of splitsTopNiveau(m[2], ",")) {
        const regel = deel.trim();
        if (!regel) continue;
        const c = /^CONSTRAINT\s+(\S+)\s+([\s\S]+)$/i.exec(regel);
        if (c) {
          model.constraints[`${schema}.${t}.${naam(c[1])}`] = normaliseer(c[2]);
          continue;
        }
        if (/^(PRIMARY|UNIQUE|CHECK|FOREIGN|EXCLUDE)\b/i.test(regel)) continue;
        const k = new RegExp(String.raw`^(${ID})\s+([\s\S]+)$`).exec(regel);
        if (!k) continue;
        tb.kolommen[naam(k[1])] = leesKolom(k[2]);
      }
      continue;
    }
    // ALTER TABLE … ENABLE ROW LEVEL SECURITY / ADD CONSTRAINT
    if (
      (m = new RegExp(String.raw`^ALTER\s+TABLE\s+(?:ONLY\s+)?(${QN})\s+([\s\S]+)$`, "i").exec(st))
    ) {
      const { schema, naam: t } = splitsNaam(m[1]);
      if (!binnen(schema)) continue;
      const rest = m[2].trim();
      if (/^ENABLE\s+ROW\s+LEVEL\s+SECURITY$/i.test(rest)) tabel(model, schema, t).rls = true;
      else if (/^DISABLE\s+ROW\s+LEVEL\s+SECURITY$/i.test(rest))
        tabel(model, schema, t).rls = false;
      const c = /^ADD\s+CONSTRAINT\s+(\S+)\s+([\s\S]+)$/i.exec(rest);
      if (c) model.constraints[`${schema}.${t}.${naam(c[1])}`] = normaliseer(c[2]);
      const d = /^ALTER\s+COLUMN\s+(\S+)\s+SET\s+DEFAULT\s+([\s\S]+)$/i.exec(rest);
      if (d && model.tabellen[`${schema}.${t}`]?.kolommen[naam(d[1])])
        model.tabellen[`${schema}.${t}`].kolommen[naam(d[1])].standaard = normaliseer(d[2]);
      continue;
    }
    // CREATE POLICY
    if (
      (m = new RegExp(String.raw`^CREATE\s+POLICY\s+(${ID})\s+ON\s+(${QN})\s*([\s\S]*)$`, "i").exec(
        st,
      ))
    ) {
      const { schema, naam: t } = splitsNaam(m[2]);
      if (!binnen(schema)) continue;
      model.policies[`${schema}.${t}.${naam(m[1])}`] = leesPolicy(m[3]);
      continue;
    }
    // CREATE FUNCTION
    if (
      (m = new RegExp(
        String.raw`^CREATE\s+(?:OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE)\s+(${QN})\s*\(`,
        "i",
      ).exec(st))
    ) {
      const { schema, naam: f } = splitsNaam(m[2]);
      if (!binnen(schema)) continue;
      const begin = m[0].length;
      let diepte = 1;
      let j = begin;
      while (j < st.length && diepte > 0) {
        if (st[j] === "(") diepte++;
        else if (st[j] === ")") diepte--;
        j++;
      }
      const args = normaliseerArgumenten(st.slice(begin, j - 1));
      const rest = st.slice(j);
      const body = /\bAS\s+(\$[A-Za-z0-9_]*\$)([\s\S]*?)\1/i.exec(rest);
      const atomic = /\bBEGIN\s+ATOMIC\b[\s\S]*$/i.exec(rest);
      const kop = (body ? rest.slice(0, body.index) : rest).trim();
      const zp =
        /\bSET\s+search_path\s+(?:TO|=)\s+([^\n]+?)(?=\s+(?:AS|LANGUAGE|SECURITY|SET|IMMUTABLE|STABLE|VOLATILE|STRICT|LEAKPROOF|PARALLEL|COST|ROWS|BEGIN)\b|\s*$)/i.exec(
          kop,
        );
      model.functies[`${schema}.${f}(${args})`] = {
        definer: /\bSECURITY\s+DEFINER\b/i.test(kop),
        zoekpad: zp ? normaliseerZoekpad(zp[1]) : null,
        body: md5(normaliseerBody(body ? body[2] : atomic ? atomic[0] : "")),
      };
      continue;
    }
    // CREATE TRIGGER
    if (
      (m = new RegExp(
        String.raw`^CREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\s+(${ID})\s+([\s\S]+?)\s+ON\s+(${QN})\s+([\s\S]+)$`,
        "i",
      ).exec(st))
    ) {
      const { schema, naam: t } = splitsNaam(m[3]);
      if (!binnen(schema)) continue;
      model.triggers[`${schema}.${t}.${naam(m[1])}`] = normaliseer(
        `${m[2]} ON ${schema}.${t} ${m[4]}`,
      ).replace(/EXECUTE PROCEDURE/i, "EXECUTE FUNCTION");
      continue;
    }
    // CREATE INDEX
    if (
      (m = new RegExp(
        String.raw`^CREATE\s+(UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(${ID})\s+ON\s+(?:ONLY\s+)?(${QN})\s+([\s\S]+)$`,
        "i",
      ).exec(st))
    ) {
      const { schema, naam: t } = splitsNaam(m[3]);
      if (!binnen(schema)) continue;
      model.indexen[`${schema}.${t}.${naam(m[2])}`] = normaliseer(
        `${m[1] ? "UNIQUE " : ""}${m[4]}`,
      );
      continue;
    }
    // CREATE TYPE … AS ENUM
    if (
      (m = new RegExp(String.raw`^CREATE\s+TYPE\s+(${QN})\s+AS\s+ENUM\s*\(([\s\S]*)\)$`, "i").exec(
        st,
      ))
    ) {
      const { schema, naam: t } = splitsNaam(m[1]);
      if (!binnen(schema)) continue;
      model.enums[`${schema}.${t}`] = [...m[2].matchAll(/'((?:[^']|'')*)'/g)].map((x) => x[1]);
      continue;
    }
    // ALTER TYPE … ADD VALUE (losse toevoeging in een dump of migratie)
    if (
      (m = new RegExp(
        String.raw`^ALTER\s+TYPE\s+(${QN})\s+ADD\s+VALUE\s+(?:IF\s+NOT\s+EXISTS\s+)?'((?:[^']|'')*)'`,
        "i",
      ).exec(st))
    ) {
      const { schema, naam: t } = splitsNaam(m[1]);
      if (binnen(schema) && model.enums[`${schema}.${t}`]) model.enums[`${schema}.${t}`].push(m[2]);
    }
  }
  if (gegevensregels)
    model.waarschuwingen.push(
      `De dump bevat ${gegevensregels} instructie(s) met gegevens (COPY/INSERT); die zijn genegeerd. Maak de dump met --schema-only.`,
    );
  return model;
}

function leesKolom(rest) {
  let r = rest.trim();
  const nietLeeg = /\bNOT\s+NULL\b/i.test(r);
  r = r.replace(/\s+NOT\s+NULL\b/gi, "").replace(/\s+NULL\s*$/i, "");
  let standaard = "";
  let gegenereerd = "";
  const g = /\s+GENERATED\s+ALWAYS\s+AS\s+([\s\S]+?)\s+STORED\b/i.exec(r);
  if (g) {
    gegenereerd = normaliseer(g[1]);
    r = r.slice(0, g.index) + r.slice(g.index + g[0].length);
  }
  r = r.replace(/\s+GENERATED\s+(ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY[\s\S]*$/i, "");
  const d = /\s+DEFAULT\s+([\s\S]+)$/i.exec(r);
  if (d) {
    standaard = normaliseer(d[1]);
    r = r.slice(0, d.index);
  }
  r = r.replace(/\s+COLLATE\s+\S+/i, "");
  return {
    type: normaliseer(r).toLowerCase(),
    nietLeeg,
    standaard: gegenereerd ? `GENERATED ${gegenereerd}` : standaard,
  };
}

function leesPolicy(rest) {
  const r = rest.trim();
  const permissief = !/^AS\s+RESTRICTIVE\b/i.test(r);
  const cmd = /\bFOR\s+(ALL|SELECT|INSERT|UPDATE|DELETE)\b/i.exec(r)?.[1]?.toUpperCase() ?? "ALL";
  const rollen = /\bTO\s+([\s\S]+?)(?=\s+USING\b|\s+WITH\s+CHECK\b|$)/i.exec(r)?.[1] ?? "public";
  const using = haakjesNa(r, /\bUSING\s*\(/i);
  const check = haakjesNa(r, /\bWITH\s+CHECK\s*\(/i);
  return {
    permissief,
    cmd,
    rollen: rollen
      .split(",")
      .map((x) => naam(x).toLowerCase())
      .sort()
      .join(","),
    using: using == null ? "" : normaliseer(using),
    check: check == null ? "" : normaliseer(check),
  };
}

function haakjesNa(s, re) {
  const m = re.exec(s);
  if (!m) return null;
  let diepte = 1;
  let j = m.index + m[0].length;
  const begin = j;
  let inTekst = false;
  while (j < s.length && diepte > 0) {
    const c = s[j];
    if (c === "'") inTekst = !inTekst;
    else if (!inTekst) {
      if (c === "(") diepte++;
      else if (c === ")") diepte--;
    }
    j++;
  }
  return s.slice(begin, j - 1);
}

/** Body vergelijken zonder verschil in witruimte aan begin/eind of in regeleindes. */
export function normaliseerBody(b) {
  return String(b ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .trim();
}

// ---------------------------------------------------------------------------------------------
// Uit de catalogus (PGlite of een lokale PostgreSQL)
// ---------------------------------------------------------------------------------------------

const lijst = (schemas) => schemas.map((s) => `'${s.replace(/'/g, "")}'`).join(",");

async function rijen(db, sql) {
  return (await db.query(sql)).rows;
}

/**
 * Ruwe catalogusgegevens; gedeeld door het model en de dump-weergave. Met een lege search_path,
 * net als pg_dump: typen, functies en tabellen in uitdrukkingen staan dan met hun schema erbij.
 */
async function catalogus(db, schemas) {
  const oud = (await db.query("SELECT current_setting('search_path') AS p")).rows[0].p;
  await db.query("SELECT set_config('search_path', '', false)");
  try {
    return await catalogusRuw(db, schemas);
  } finally {
    await db.query("SELECT set_config('search_path', $1, false)", [oud]);
  }
}
async function catalogusRuw(db, schemas) {
  const S = lijst(schemas);
  return {
    kolommen: await rijen(
      db,
      `SELECT n.nspname AS s, c.relname AS t, c.relrowsecurity AS rls, a.attname AS k,
        format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS nn,
        coalesce(pg_get_expr(d.adbin, d.adrelid), '') AS def, a.attgenerated::text AS gen, a.attnum AS nr
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
      LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
      WHERE n.nspname IN (${S}) AND c.relkind IN ('r','p') ORDER BY 1, 2, a.attnum`,
    ),
    constraints: await rijen(
      db,
      `SELECT n.nspname AS s, c.relname AS t, k.conname AS naam, pg_get_constraintdef(k.oid) AS def
      FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN (${S}) AND c.relkind IN ('r','p') AND k.contype <> 'n' ORDER BY 1, 2, 3`,
    ),
    indexen: await rijen(
      db,
      `SELECT i.schemaname AS s, i.tablename AS t, i.indexname AS naam, i.indexdef AS def
      FROM pg_indexes i WHERE i.schemaname IN (${S})
        AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname = i.indexname
          AND k.connamespace = (SELECT oid FROM pg_namespace WHERE nspname = i.schemaname))
      ORDER BY 1, 2, 3`,
    ),
    policies: await rijen(
      db,
      `SELECT schemaname AS s, tablename AS t, policyname AS naam, permissive AS perm,
        array_to_string(roles, ',') AS rollen, cmd, coalesce(qual, '') AS q, coalesce(with_check, '') AS wc
      FROM pg_policies WHERE schemaname IN (${S}) ORDER BY 1, 2, 3`,
    ),
    functies: await rijen(
      db,
      `SELECT n.nspname AS s, p.proname AS naam, pg_get_function_arguments(p.oid) AS args,
        pg_get_function_identity_arguments(p.oid) AS idargs, pg_get_function_result(p.oid) AS res,
        p.prosecdef AS definer, coalesce(array_to_string(p.proconfig, '|'), '') AS cfg, p.prosrc AS body,
        l.lanname AS taal, p.prokind::text AS soort, p.provolatile::text AS vol
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_language l ON l.oid = p.prolang
      WHERE n.nspname IN (${S}) AND p.prokind IN ('f','p')
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
          AND d.objid = p.oid AND d.deptype = 'e')
      ORDER BY 1, 2, 4`,
    ),
    triggers: await rijen(
      db,
      `SELECT n.nspname AS s, c.relname AS t, t.tgname AS naam, pg_get_triggerdef(t.oid) AS def
      FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN (${S}) AND NOT t.tgisinternal ORDER BY 1, 2, 3`,
    ),
    enums: await rijen(
      db,
      `SELECT n.nspname AS s, t.typname AS naam, e.enumlabel AS w, e.enumsortorder AS v
      FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname IN (${S}) ORDER BY 1, 2, 4`,
    ),
  };
}

const zoekpadUitCfg = (cfg) => {
  const m = /(?:^|\|)search_path=([^|]*)/.exec(cfg);
  return m ? normaliseerZoekpad(m[1]) : null;
};

/** Model rechtstreeks uit de catalogus. */
export async function modelUitCatalogus(db, schemas = STANDAARD_SCHEMAS) {
  const k = await catalogus(db, schemas);
  const model = leegModel();
  for (const r of k.kolommen) {
    const tb = tabel(model, r.s, r.t);
    tb.rls = r.rls === true;
    if (r.k)
      tb.kolommen[r.k] = {
        type: normaliseer(r.type).toLowerCase(),
        nietLeeg: r.nn === true,
        standaard: r.gen === "s" ? `GENERATED ${normaliseer(r.def)}` : normaliseer(r.def),
      };
  }
  for (const r of k.constraints) model.constraints[`${r.s}.${r.t}.${r.naam}`] = normaliseer(r.def);
  for (const r of k.indexen)
    model.indexen[`${r.s}.${r.t}.${r.naam}`] = normaliseer(
      r.def.replace(/^CREATE\s+(UNIQUE\s+)?INDEX\s+\S+\s+ON\s+(?:ONLY\s+)?\S+\s+/i, (_, u) =>
        u ? "UNIQUE " : "",
      ),
    );
  for (const r of k.policies)
    model.policies[`${r.s}.${r.t}.${r.naam}`] = {
      permissief: String(r.perm).toUpperCase() === "PERMISSIVE",
      cmd: String(r.cmd).toUpperCase(),
      rollen: String(r.rollen)
        .split(",")
        .map((x) => naam(x).toLowerCase())
        .sort()
        .join(","),
      using: normaliseer(r.q),
      check: normaliseer(r.wc),
    };
  for (const r of k.functies)
    model.functies[`${r.s}.${r.naam}(${normaliseerArgumenten(r.args)})`] = {
      definer: r.definer === true,
      zoekpad: zoekpadUitCfg(r.cfg),
      body: md5(normaliseerBody(r.body)),
    };
  for (const r of k.triggers) {
    const def = r.def.replace(/^CREATE\s+(?:CONSTRAINT\s+)?TRIGGER\s+\S+\s+/i, "");
    model.triggers[`${r.s}.${r.t}.${r.naam}`] = normaliseer(def).replace(
      /EXECUTE PROCEDURE/i,
      "EXECUTE FUNCTION",
    );
  }
  for (const r of k.enums) (model.enums[`${r.s}.${r.naam}`] ??= []).push(r.w);
  return model;
}

const q = (id) => (/^[a-z_][a-z0-9_$]*$/.test(id) ? id : `"${id.replace(/"/g, '""')}"`);

/**
 * Tekst in pg_dump-stijl uit de catalogus (voor de tests en om een verwachte dump te bewaren).
 * Met `aanhalen: true` zoals `supabase db dump` (--quote-all-identifiers).
 */
export async function dumpUitCatalogus(db, { schemas = STANDAARD_SCHEMAS, aanhalen = false } = {}) {
  const k = await catalogus(db, schemas);
  const Q = aanhalen ? (id) => `"${String(id).replace(/"/g, '""')}"` : q;
  const uit = [
    "--",
    "-- PostgreSQL database dump (nagebootst uit de catalogus, M10-E)",
    "--",
    "SET statement_timeout = 0;",
    "SET client_encoding = 'UTF8';",
    "SELECT pg_catalog.set_config('search_path', '', false);",
    "",
  ];
  const enums = new Map();
  for (const r of k.enums)
    (
      enums.get(`${r.s}.${r.naam}`) ?? enums.set(`${r.s}.${r.naam}`, []).get(`${r.s}.${r.naam}`)
    ).push(r.w);
  for (const [t, w] of enums) {
    const [s, n] = t.split(".");
    uit.push(
      `CREATE TYPE ${Q(s)}.${Q(n)} AS ENUM (\n${w.map((x) => `    '${x.replace(/'/g, "''")}'`).join(",\n")}\n);`,
      "",
    );
  }
  for (const f of k.functies) {
    const cfg = f.cfg
      ? f.cfg
          .split("|")
          .map((c) => {
            const [sleutel, ...w] = c.split("=");
            const waarde = w.join("=");
            const delen =
              waarde === '""'
                ? ["''"]
                : waarde.split(",").map((x) => `'${x.trim().replace(/^"|"$/g, "")}'`);
            return `    SET ${sleutel} TO ${delen.join(", ")}`;
          })
          .join("\n") + "\n"
      : "";
    const vol = { i: "IMMUTABLE", s: "STABLE", v: "" }[f.vol] ?? "";
    uit.push(
      `CREATE FUNCTION ${Q(f.s)}.${Q(f.naam)}(${f.args}) RETURNS ${f.res}\n    LANGUAGE ${f.taal}${vol ? ` ${vol}` : ""}${f.definer ? " SECURITY DEFINER" : ""}\n${cfg}    AS $_$${f.body}$_$;`,
      "",
    );
  }
  const perTabel = new Map();
  for (const r of k.kolommen) {
    const sleutel = `${r.s}.${r.t}`;
    if (!perTabel.has(sleutel)) perTabel.set(sleutel, { s: r.s, t: r.t, rls: r.rls, kol: [] });
    if (r.k) perTabel.get(sleutel).kol.push(r);
  }
  const checks = k.constraints.filter((c) => /^CHECK\b/i.test(c.def));
  for (const { s, t, kol } of perTabel.values()) {
    const regels = kol.map((c) => {
      const gen = c.gen === "s" ? ` GENERATED ALWAYS AS (${c.def}) STORED` : "";
      const def = c.gen !== "s" && c.def ? ` DEFAULT ${c.def}` : "";
      return `    ${Q(c.k)} ${c.type}${def}${gen}${c.nn ? " NOT NULL" : ""}`;
    });
    for (const c of checks.filter((x) => x.s === s && x.t === t))
      regels.push(`    CONSTRAINT ${Q(c.naam)} ${c.def}`);
    uit.push(`CREATE TABLE ${Q(s)}.${Q(t)} (\n${regels.join(",\n")}\n);`, "");
  }
  for (const c of k.constraints.filter((x) => !/^CHECK\b/i.test(x.def)))
    uit.push(`ALTER TABLE ONLY ${Q(c.s)}.${Q(c.t)}\n    ADD CONSTRAINT ${Q(c.naam)} ${c.def};`, "");
  for (const i of k.indexen) uit.push(`${i.def};`, "");
  for (const t of k.triggers) uit.push(`${t.def};`, "");
  for (const { s, t, rls } of perTabel.values())
    if (rls) uit.push(`ALTER TABLE ${Q(s)}.${Q(t)} ENABLE ROW LEVEL SECURITY;`, "");
  for (const p of k.policies) {
    const rollen = String(p.rollen)
      .split(",")
      .map((x) => (x === "public" ? "PUBLIC" : Q(x)))
      .join(",");
    uit.push(
      `CREATE POLICY ${Q(p.naam)} ON ${Q(p.s)}.${Q(p.t)}${p.perm === "RESTRICTIVE" ? " AS RESTRICTIVE" : ""} FOR ${p.cmd} TO ${rollen}${p.q ? ` USING (${p.q})` : ""}${p.wc ? ` WITH CHECK (${p.wc})` : ""};`,
      "",
    );
  }
  uit.push("--", "-- PostgreSQL database dump complete", "--", "");
  return uit.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Vergelijken
// ---------------------------------------------------------------------------------------------

/**
 * Verschillen tussen verwacht (repo) en live (dump). Elk verschil: { soort, sleutel, wat, ernst }.
 * ernst: "kritiek" (rechten/RLS/kritieke functie/ontbrekende tabel), "hoog", "info".
 */
export function vergelijk(verwacht, live) {
  const uit = [];
  // Van het schema storage (beheerd door Supabase) tellen alleen RLS en policies: tabellen,
  // functies en indexen van Supabase zelf verschillen per versie en zijn niet van de app.
  const voeg = (soort, sleutel, wat, ernst) => {
    if (
      sleutel.startsWith("storage.") &&
      soort !== "policy" &&
      !(soort === "rls" && sleutel === "storage.objects")
    )
      return;
    uit.push({ soort, sleutel, wat, ernst });
  };
  const isKritiekeFunctie = (s) => KRITIEKE_FUNCTIES.some((f) => s.includes(`.${f}(`));

  for (const t of new Set([...Object.keys(verwacht.tabellen), ...Object.keys(live.tabellen)])) {
    const v = verwacht.tabellen[t];
    const l = live.tabellen[t];
    if (!l) {
      voeg("tabel", t, "ontbreekt live", "kritiek");
      continue;
    }
    if (!v) {
      voeg("tabel", t, "extra live (niet in de repo)", "hoog");
      continue;
    }
    if (v.rls !== l.rls)
      voeg(
        "rls",
        t,
        `RLS verwacht ${v.rls ? "aan" : "uit"}, live ${l.rls ? "aan" : "uit"}`,
        "kritiek",
      );
    for (const k of new Set([...Object.keys(v.kolommen), ...Object.keys(l.kolommen)])) {
      const a = v.kolommen[k];
      const b = l.kolommen[k];
      if (!b) voeg("kolom", `${t}.${k}`, "ontbreekt live", "hoog");
      else if (!a) voeg("kolom", `${t}.${k}`, "extra live", "info");
      else {
        if (a.type !== b.type)
          voeg("kolom", `${t}.${k}`, `type ${a.type} ≠ live ${b.type}`, "hoog");
        if (a.nietLeeg !== b.nietLeeg)
          voeg("kolom", `${t}.${k}`, `NOT NULL ${a.nietLeeg} ≠ live ${b.nietLeeg}`, "hoog");
        if (a.standaard !== b.standaard)
          voeg("kolom", `${t}.${k}`, `standaard "${a.standaard}" ≠ live "${b.standaard}"`, "info");
      }
    }
  }
  const vergelijkMap = (
    soort,
    a,
    b,
    ernstOntbreekt,
    ernstExtra,
    ernstAnders,
    gelijk = (x, y) => x === y,
    toon = () => "",
  ) => {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in b))
        voeg(
          soort,
          k,
          "ontbreekt live",
          typeof ernstOntbreekt === "function" ? ernstOntbreekt(k) : ernstOntbreekt,
        );
      else if (!(k in a))
        voeg(
          soort,
          k,
          "extra live (niet in de repo)",
          typeof ernstExtra === "function" ? ernstExtra(k) : ernstExtra,
        );
      else if (!gelijk(a[k], b[k]))
        voeg(
          soort,
          k,
          `anders dan de repo${toon(a[k], b[k])}`,
          typeof ernstAnders === "function" ? ernstAnders(k) : ernstAnders,
        );
    }
  };
  vergelijkMap(
    "policy",
    verwacht.policies,
    live.policies,
    "kritiek",
    "kritiek",
    "kritiek",
    (x, y) => JSON.stringify(x) === JSON.stringify(y),
    (x, y) =>
      ["permissief", "cmd", "rollen", "using", "check"]
        .filter((v) => x[v] !== y[v])
        .map((v) => ` (${v})`)
        .join(""),
  );
  vergelijkMap(
    "functie",
    verwacht.functies,
    live.functies,
    (k) => (isKritiekeFunctie(k) ? "kritiek" : "hoog"),
    (k) => (live.functies[k]?.definer ? "kritiek" : "hoog"),
    (k) =>
      isKritiekeFunctie(k) || verwacht.functies[k].definer || live.functies[k].definer
        ? "kritiek"
        : "hoog",
    (x, y) => x.definer === y.definer && x.zoekpad === y.zoekpad && x.body === y.body,
    (x, y) =>
      [
        x.definer !== y.definer ? ` (SECURITY DEFINER ${x.definer} ≠ live ${y.definer})` : "",
        x.zoekpad !== y.zoekpad ? ` (search_path "${x.zoekpad}" ≠ live "${y.zoekpad}")` : "",
        x.body !== y.body ? ` (body ${x.body} ≠ live ${y.body})` : "",
      ].join(""),
  );
  vergelijkMap("trigger", verwacht.triggers, live.triggers, "hoog", "hoog", "hoog");
  vergelijkMap("index", verwacht.indexen, live.indexen, "info", "info", "info");
  vergelijkMap("constraint", verwacht.constraints, live.constraints, "hoog", "info", "hoog");
  vergelijkMap(
    "enum",
    verwacht.enums,
    live.enums,
    "hoog",
    "info",
    "hoog",
    (x, y) => x.join() === y.join(),
    (x, y) => ` (${x.join("/")} ≠ live ${y.join("/")})`,
  );
  // Een kritieke functie die live ontbreekt of andere argumenten heeft, staat hierboven al als
  // "ontbreekt live" (kritiek) en/of "extra live".
  const orde = { kritiek: 0, hoog: 1, info: 2 };
  return uit.sort(
    (a, b) =>
      orde[a.ernst] - orde[b.ernst] ||
      a.soort.localeCompare(b.soort) ||
      a.sleutel.localeCompare(b.sleutel),
  );
}

/** Korte telling per onderdeel (voor het rapport). */
export function telling(model) {
  return {
    tabellen: Object.keys(model.tabellen).length,
    kolommen: Object.values(model.tabellen).reduce((n, t) => n + Object.keys(t.kolommen).length, 0),
    policies: Object.keys(model.policies).length,
    functies: Object.keys(model.functies).length,
    triggers: Object.keys(model.triggers).length,
    indexen: Object.keys(model.indexen).length,
    constraints: Object.keys(model.constraints).length,
    enums: Object.keys(model.enums).length,
  };
}
