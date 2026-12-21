/**
 * M5 — Migratierepetitie (ALLEEN PGlite, nooit een echte databank).
 *
 * Bouwt een replica van het huidige schema (supabase/migrations + drizzle/migrations + basislijn
 * 0002a), zaait verzonnen klantgegevens in de bestaande tabellen en speelt per bundel na:
 *
 *   1. alle .up in volgorde (elk bestand apart, met tijd);
 *   2. controles: RLS aan op elke nieuwe tabel, elke nieuwe SECURITY DEFINER-functie met vaste
 *      search_path, anon krijgt geen schrijfrecht op een nieuwe tabel, bestaande rijen ongewijzigd;
 *   3. alle .down in omgekeerde volgorde → schema en gegevens EXACT gelijk aan de beginstand;
 *   4. opnieuw alle .up → schema exact gelijk aan na stap 1; gegevens nog steeds ongewijzigd;
 *   5. de RLS-tests die een `--met`-bestand kennen, draaien op de stand NA de repetitie
 *      (0002a + up + down + up), met de verwachte exitcode per bundel.
 *
 * Bundels:
 *   staging-go        0009, 0010, 0027                 (GO eigenaar 2 dec 2026, enkel staging)
 *   staging-aanbevolen 0009, 0010, 0026, 0027, 0028    (0026/0028: nog geen akkoord)
 *   volledig          0008 … laatste                   (alles wat sinds de marathon voorgesteld is)
 *   alle-voorstellen  0002, 0004, 0006, 0007, 0008 … laatste (ook de oudere voorstellen)
 *   volledige-reeks   0001, 0002, 0003, 0003b, 0004, 0006 … laatste (M10-E: alles in volgorde, incl. 0036; M11: 0037, 0038)
 *
 *   PGLITE_DIR=<map> node tests/rls/migratie-repetitie.mjs [--bundel staging-go] [--snel]
 * --snel slaat stap 5 over. Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const BESTANDEN = readdirSync(MAP);
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const bestand = (nr, soort) => {
  const b = BESTANDEN.find((x) => x.startsWith(`${nr}_`) && x.endsWith(`.${soort}.sql`));
  if (!b) throw new Error(`Voorstel ${nr} (${soort}) ontbreekt`);
  return b;
};
// 0036 legt de winkelkoppelingen tussen 0001 en 0029 en vereist 0001: alleen in de volledige reeks.
const VEREIST_0001 = new Set(["0036"]);
const vanaf0008 = BESTANDEN.map((b) => /^(\d{4})_.*\.up\.sql$/.exec(b)?.[1])
  .filter((n) => n && Number(n) >= 8 && !VEREIST_0001.has(n))
  .sort();
/** M10-E: elk voorstel, in volgorde (0001 … laatste, met 0003b), behalve de basislijn 0002a. */
const volledigeReeks = BESTANDEN.map((b) => /^(\d{4}[a-z]?)_.*\.up\.sql$/.exec(b)?.[1])
  .filter((n) => n && n !== "0002a")
  .sort();

/**
 * Bewuste resten na .down (gedocumenteerd in het .down-bestand zelf); al het andere moet exact
 * terug naar de beginstand. `schema` = regex op een regel van de vingerafdruk, `rij` = tabel waarin
 * na .down rijen mogen overblijven.
 */
const REST_0021 = {
  rij: "storage.buckets",
  reden: "0021.down laat de bucket community-fotos staan (bestanden worden nooit stil gewist)",
};
const REST_0022 = {
  schema: /^rel \| public \| admin_audit_log \|/,
  reden: "0022.down laat de ingetrokken schrijfrechten op het auditlog ingetrokken (veiliger)",
};
const REST_0001 = {
  rij: "storage.buckets",
  reden: "0001.down laat de bucket product-fotos staan (eerst leegmaken via de Storage-API)",
};
const REST_0002 = {
  schema: /^enum \| public\.admin_role \| finance$/,
  reden: "PostgreSQL kan een enumwaarde niet weghalen (0002.down)",
};

/** Verwachte exitcode van de RLS-tests met `--met` op de stand na de repetitie. */
const BUNDELS = {
  "staging-go": {
    nummers: ["0009", "0010", "0027"],
    rls: {
      "rls-recepten.mjs": 0,
      "rls-gezin.mjs": 0,
      "rls-beheer.mjs": 1,
      "rls-gezin-privacy.mjs": 1,
    },
    rest: [],
  },
  "staging-aanbevolen": {
    nummers: ["0009", "0010", "0026", "0027", "0028"],
    rls: {
      "rls-recepten.mjs": 0,
      "rls-gezin.mjs": 0,
      "rls-beheer.mjs": 1,
      "rls-gezin-privacy.mjs": 1,
    },
    rest: [],
  },
  volledig: {
    nummers: vanaf0008,
    rls: {
      "rls-recepten.mjs": 0,
      "rls-gezin.mjs": 0,
      "rls-beheer.mjs": 1,
      "rls-gezin-privacy.mjs": 1,
    },
    rest: [REST_0021, REST_0022],
  },
  "alle-voorstellen": {
    nummers: ["0002", "0004", "0006", "0007", ...vanaf0008],
    rls: {
      "rls-recepten.mjs": 0,
      "rls-gezin.mjs": 0,
      "rls-beheer.mjs": 0,
      "rls-gezin-privacy.mjs": 0,
    },
    rest: [REST_0021, REST_0022, REST_0002],
  },
  // M10-E (DEEL 9): de volledige reeks 0001 … laatste (incl. 0003, 0003b en 0036) in volgorde,
  // alle downs omgekeerd, opnieuw up. Vroeger liep 0029.down hier vast op `stores` (C-09).
  "volledige-reeks": {
    nummers: volledigeReeks,
    rls: {
      "rls-recepten.mjs": 0,
      "rls-gezin.mjs": 0,
      "rls-beheer.mjs": 0,
      "rls-gezin-privacy.mjs": 0,
    },
    rest: [REST_0001, REST_0021, REST_0022, REST_0002],
  },
};
// rls-beheer = 1 en rls-gezin-privacy = 1 zonder 0002/0004: dat zijn bestaande, gekende lekken
// (BUG-097, BUG-119) die alleen 0002/0004 dichten. De bundel maakt ze niet erger of beter.

const args = process.argv.slice(2);
const SNEL = args.includes("--snel");
const gekozen = args.includes("--bundel")
  ? [args[args.indexOf("--bundel") + 1]]
  : Object.keys(BUNDELS);

// Verzonnen klantgegevens in BESTAANDE tabellen (die mogen nooit veranderen of verdwijnen).
const A = "a5000000-0000-4000-8000-00000000000a";
const B = "b5000000-0000-4000-8000-00000000000b";
const G = "e5000000-0000-4000-8000-000000000001";
const R1 = "aa500000-0000-4000-8000-000000000001";
const R2 = "aa500000-0000-4000-8000-000000000002";
const ZAAI = `
  INSERT INTO auth.users (id, email) VALUES ('${A}','a@voorbeeld.test'),('${B}','b@voorbeeld.test');
  INSERT INTO public.profiles (id, display_name) VALUES ('${A}','Anna'),('${B}','Bert')
    ON CONFLICT (id) DO UPDATE SET display_name = excluded.display_name;
  INSERT INTO public.groups (id, owner_id, naam) VALUES ('${G}','${A}','Thuis');
  INSERT INTO public.group_members (group_id, user_id, rol, status) VALUES ('${G}','${B}','lid','actief')
    ON CONFLICT DO NOTHING;
  INSERT INTO public.recipes (id, user_id, title) VALUES ('${R1}','${A}','Pasta met pesto'),
    ('${R2}','${B}','Pompoensoep');
  INSERT INTO public.recipe_ingredients (recipe_id, name) VALUES ('${R1}','spaghetti'),
    ('${R1}','pesto'),('${R2}','pompoen'),('${R2}','kokosmelk');
  INSERT INTO public.meal_plan (user_id, recipe_id, plan_date, meal_type, group_id, personen)
    VALUES ('${A}','${R1}','2026-12-07','diner','${G}',4),('${B}','${R2}','2026-12-08','diner',NULL,2);
  INSERT INTO public.pantry_items (user_id, naam) VALUES ('${A}','rijst'),('${B}','pasta');
  INSERT INTO public.shopping_items (user_id, name) VALUES ('${A}','melk'),('${B}','brood');
`;

/** Volledige beschrijving van het schema (public + storage), als gesorteerde regels. */
async function vingerafdruk(db) {
  const q = async (sql) =>
    (await db.query(sql, [], { rowMode: "array" })).rows.map((r) => r.join(" | "));
  const S = `('public','storage')`;
  const delen = [
    ...(await q(`SELECT 'rel', n.nspname, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity,
        coalesce((SELECT string_agg(x::text, ',' ORDER BY x::text) FROM unnest(c.relacl) x), '')
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ${S} AND c.relkind IN ('r','v','m','S','p','i')`)),
    ...(await q(`SELECT 'kol', n.nspname, c.relname, a.attname, format_type(a.atttypid, a.atttypmod),
        a.attnotnull, coalesce(pg_get_expr(d.adbin, d.adrelid), ''), coalesce((SELECT string_agg(x::text, ',' ORDER BY x::text) FROM unnest(a.attacl) x), '')
      FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE n.nspname IN ${S} AND c.relkind IN ('r','v','p') AND a.attnum > 0 AND NOT a.attisdropped`)),
    ...(await q(`SELECT 'con', n.nspname, c.relname, k.conname, pg_get_constraintdef(k.oid)
      FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ${S}`)),
    ...(await q(
      `SELECT 'idx', schemaname, tablename, indexdef FROM pg_indexes WHERE schemaname IN ${S}`,
    )),
    ...(await q(`SELECT 'pol', schemaname, tablename, policyname, permissive, array_to_string(roles, ','), cmd,
        coalesce(qual, ''), coalesce(with_check, '') FROM pg_policies WHERE schemaname IN ${S}`)),
    ...(await q(`SELECT 'fn', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), p.prosecdef,
        coalesce(array_to_string(p.proconfig, ','), ''), md5(p.prosrc), coalesce((SELECT string_agg(x::text, ',' ORDER BY x::text) FROM unnest(p.proacl) x), '')
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname IN ${S}`)),
    ...(await q(`SELECT 'trg', n.nspname, c.relname, t.tgname, pg_get_triggerdef(t.oid)
      FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ${S} AND NOT t.tgisinternal`)),
    ...(await q(`SELECT 'enum', n.nspname || '.' || t.typname, e.enumlabel
      FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname IN ${S}`)),
    ...(await q(`SELECT 'typ', n.nspname, t.typname, t.typtype FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname IN ${S} AND t.typtype IN ('e','d','c') AND t.typrelid = 0`)),
  ];
  return delen.sort();
}

/** Per bestaande tabel: de md5 van elke rij, beperkt tot de kolommen van de beginstand. */
async function gegevens(db, kolommenPerTabel) {
  const uit = {};
  for (const [tabel, kolommen] of Object.entries(kolommenPerTabel)) {
    const lijst = kolommen.map((k) => `"${k}"`).join(", ");
    const r = await db.query(`SELECT md5(x::text) AS h FROM (SELECT ${lijst} FROM ${tabel}) x`);
    uit[tabel] = r.rows.map((x) => x.h).sort();
  }
  return uit;
}

/** Vergelijkt klantgegevens: `weg` = rijen die verdwenen of veranderden, `erbij` = nieuwe rijen. */
function vergelijkGegevens(voor, na) {
  const weg = [];
  const erbij = [];
  for (const t of Object.keys(voor)) {
    const telling = new Map();
    for (const h of voor[t]) telling.set(h, (telling.get(h) ?? 0) + 1);
    for (const h of na[t] ?? []) {
      if (telling.get(h)) telling.set(h, telling.get(h) - 1);
      else if (!erbij.includes(t)) erbij.push(t);
    }
    if ([...telling.values()].some((n) => n > 0)) weg.push(t);
  }
  return { weg, erbij };
}

async function kolommenVanBestaandeTabellen(db) {
  const r = await db.query(`SELECT n.nspname || '.' || c.relname AS t, a.attname AS k
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public','auth','storage') AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
    ORDER BY 1, a.attnum`);
  const uit = {};
  for (const { t, k } of r.rows) (uit[t] ??= []).push(k);
  return uit;
}

const verschil = (voor, na) => {
  const v = new Set(voor);
  const n = new Set(na);
  return {
    weg: voor.filter((x) => !n.has(x)),
    erbij: na.filter((x) => !v.has(x)),
  };
};

const MAP_TMP = mkdtempSync(path.join(tmpdir(), "repetitie-"));
let afwijkingen = 0;
const meld = (ok, tekst) => {
  if (!ok) afwijkingen++;
  console.log(`${ok ? "OK  " : "FOUT"}  ${tekst}`);
};

for (const naam of gekozen) {
  const bundel = BUNDELS[naam];
  if (!bundel) {
    console.error(`Onbekende bundel: ${naam}`);
    process.exit(2);
  }
  const ups = bundel.nummers.map((n) => bestand(n, "up"));
  const downs = [...bundel.nummers].reverse().map((n) => bestand(n, "down"));
  console.log(`\n=== Bundel ${naam}: ${bundel.nummers.join(", ")} ===`);

  const { db, fouten } = await bouwDatabank({
    extraNaMigraties: lees("0002a_basislijn_recepten_fotos.up.sql"),
  });
  if (fouten.length) {
    console.error(fouten);
    process.exit(2);
  }
  await db.exec(ZAAI);
  const kolommen = await kolommenVanBestaandeTabellen(db);
  const S0 = await vingerafdruk(db);
  const D0 = await gegevens(db, kolommen);
  const tabellenVoor = new Set(
    (
      await db.query(
        `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r'`,
      )
    ).rows.map((r) => r.relname),
  );
  const functiesVoor = new Set(
    (
      await db.query(
        `SELECT p.oid::regprocedure::text AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'`,
      )
    ).rows.map((r) => r.f),
  );

  const voerUit = async (lijst, fase) => {
    for (const b of lijst) {
      const t = Date.now();
      try {
        await db.exec(lees(b));
        console.log(`      ${fase} ${b} (${Date.now() - t} ms)`);
      } catch (e) {
        meld(false, `${fase} ${b}: ${String(e?.message ?? e).split("\n")[0]}`);
        return false;
      }
    }
    return true;
  };

  // 1. Heen
  if (!(await voerUit(ups, "up  "))) continue;
  const S1 = await vingerafdruk(db);

  // 2. Controles na de eerste up
  const nieuweTabellen = (
    await db.query(
      `SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r'`,
    )
  ).rows.filter((r) => !tabellenVoor.has(r.relname));
  const zonderRls = nieuweTabellen.filter((r) => !r.relrowsecurity).map((r) => r.relname);
  meld(
    zonderRls.length === 0,
    `RLS aan op alle ${nieuweTabellen.length} nieuwe tabellen${zonderRls.length ? `: ZONDER ${zonderRls.join(", ")}` : ""}`,
  );
  const definer = (
    await db.query(
      `SELECT p.oid::regprocedure::text AS f, coalesce(array_to_string(p.proconfig, ','), '') AS cfg
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prosecdef`,
    )
  ).rows.filter((r) => !functiesVoor.has(r.f));
  const zonderPad = definer.filter((r) => !/search_path=/.test(r.cfg)).map((r) => r.f);
  meld(
    zonderPad.length === 0,
    `${definer.length} nieuwe SECURITY DEFINER-functies met vaste search_path${zonderPad.length ? `: ZONDER ${zonderPad.join(", ")}` : ""}`,
  );
  const anonSchrijft = [];
  for (const { relname } of nieuweTabellen) {
    const r = await db.query(
      `SELECT has_table_privilege('anon', 'public.' || quote_ident($1), 'INSERT,UPDATE,DELETE') AS w`,
      [relname],
    );
    if (r.rows[0].w) anonSchrijft.push(relname);
  }
  // Ter informatie: anon met tabelrecht is pas een lek zonder passende policy; RLS staat overal aan.
  console.log(
    `      info: tabelrecht voor anon op nieuwe tabellen: ${anonSchrijft.length ? anonSchrijft.join(", ") : "geen"} (RLS bepaalt de rijen)`,
  );
  const anonPolicies = (
    await db.query(
      `SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public'
       AND ('anon' = ANY(roles) OR 'public' = ANY(roles)) AND cmd <> 'SELECT'`,
    )
  ).rows.filter((r) => !tabellenVoor.has(r.tablename));
  meld(
    anonPolicies.length === 0,
    `geen schrijf-policy voor anon/public op nieuwe tabellen${anonPolicies.length ? `: ${anonPolicies.map((r) => `${r.tablename}.${r.policyname}`).join(", ")}` : ""}`,
  );
  const D1 = await gegevens(db, kolommen);
  const g1 = vergelijkGegevens(D0, D1);
  meld(
    g1.weg.length === 0,
    `geen enkele bestaande rij veranderd of weg na up (${Object.keys(D0).length} tabellen)${g1.weg.length ? `: ${g1.weg.join(", ")}` : ""}`,
  );
  if (g1.erbij.length)
    console.log(`      info: nieuwe instellingsrijen door de bundel in ${g1.erbij.join(", ")}`);

  // 3. Terug
  if (!(await voerUit(downs, "down"))) continue;
  const S2 = await vingerafdruk(db);
  const v2 = verschil(S0, S2);
  const isRest = (regel) => bundel.rest.some((r) => r.schema?.test(regel));
  const onverklaard = [...v2.weg, ...v2.erbij].filter((r) => !isRest(r));
  const verklaard = bundel.rest.filter(
    (r) => r.schema && [...v2.weg, ...v2.erbij].some((x) => r.schema.test(x)),
  );
  meld(
    onverklaard.length === 0,
    `na down: schema gelijk aan de beginstand (${S0.length} regels)${
      onverklaard.length
        ? `\n        weg: ${v2.weg
            .filter((r) => !isRest(r))
            .slice(0, 8)
            .join("\n             ")}\n        erbij: ${v2.erbij
            .filter((r) => !isRest(r))
            .slice(0, 8)
            .join("\n               ")}`
        : ""
    }`,
  );
  for (const r of verklaard) console.log(`      bewuste rest: ${r.reden}`);
  const D2 = await gegevens(db, kolommen);
  const g2 = vergelijkGegevens(D0, D2);
  const restRijen = g2.erbij.filter((t) => !bundel.rest.some((r) => r.rij === t));
  meld(
    g2.weg.length === 0 && restRijen.length === 0,
    `na down: klantgegevens exact gelijk${g2.weg.length || restRijen.length ? `: ${[...g2.weg, ...restRijen].join(", ")}` : ""}`,
  );
  for (const r of bundel.rest.filter((x) => x.rij && g2.erbij.includes(x.rij)))
    console.log(`      bewuste rest: ${r.reden}`);

  // 4. Opnieuw heen
  if (!(await voerUit(ups, "up  "))) continue;
  const S3 = await vingerafdruk(db);
  const v3 = verschil(S1, S3);
  meld(
    v3.weg.length === 0 && v3.erbij.length === 0,
    `opnieuw up: schema gelijk aan de eerste up (${S1.length} regels)${
      v3.weg.length || v3.erbij.length
        ? `\n        weg: ${v3.weg.slice(0, 8).join("\n             ")}\n        erbij: ${v3.erbij.slice(0, 8).join("\n               ")}`
        : ""
    }`,
  );
  const D3 = await gegevens(db, kolommen);
  const g3 = vergelijkGegevens(D0, D3);
  const erbij3 = [...new Set(g3.erbij)].sort().join(", ");
  const erbij1 = [...new Set(g1.erbij)].sort().join(", ");
  meld(
    g3.weg.length === 0 && erbij3 === erbij1,
    `opnieuw up: bestaande rijen ongewijzigd, nieuwe rijen in dezelfde tabellen als de eerste keer${g3.weg.length ? `: weg ${g3.weg.join(", ")}` : ""}${erbij3 !== erbij1 ? `: erbij ${erbij3} ≠ ${erbij1}` : ""}`,
  );
  await db.close();

  // 5. RLS-tests op de stand na de repetitie
  if (SNEL) continue;
  const metBestand = path.join(MAP_TMP, `${naam}.sql`);
  writeFileSync(
    metBestand,
    ["0002a_basislijn_recepten_fotos.up.sql", ...ups, ...downs, ...ups].map(lees).join("\n"),
  );
  for (const [script, verwacht] of Object.entries(bundel.rls)) {
    const r = spawnSync(process.execPath, [path.join(HIER, script), "--met", metBestand], {
      encoding: "utf8",
      env: process.env,
    });
    meld(r.status === verwacht, `${script} na repetitie: exit ${r.status} (verwacht ${verwacht})`);
    if (r.status !== verwacht) console.log((r.stdout + r.stderr).split("\n").slice(-20).join("\n"));
  }
}

console.log(
  `\n${afwijkingen === 0 ? "Repetitie geslaagd" : `${afwijkingen} afwijking(en)`} — ${gekozen.join(", ")} (PGlite, geen echte databank)`,
);
process.exit(afwijkingen ? 1 : 0);
