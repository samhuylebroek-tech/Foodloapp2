/**
 * M8 — Test van `scripts/staging/staging-migratie.mjs --opbouwen` tegen een nep-Management API op
 * PGlite. Nooit een echte dienst: de nep-API luistert op 127.0.0.1 en voert de SQL uit op een
 * "leeg Supabase-project" (alleen rollen, auth, storage en extensieschema's; zie bouwLegeSupabase).
 *
 *   PGLITE_DIR=<map> node tests/staging/staging-opbouwen.mjs
 * Exitcode 0 = alle gevallen zoals verwacht.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank, bouwLegeSupabase, voorbewerk } from "../rls/databank.mjs";
import { startNepApi } from "../../scripts/staging/nep-management-api.mjs";
import {
  BUNDEL_STAGING_GO,
  VINGERAFDRUK_SQL,
  opbouwBestanden,
  schemaVerschil,
} from "../../scripts/staging/veiligheid.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HIER, "../..");
const SCRIPT = path.join(REPO, "scripts/staging/staging-migratie.mjs");
const TOKEN = "nep-token-opbouwen-lokaal-51c2e8";
const STAGING = "stagingopbouwenleegg"; // 20 letters
const ANDER = "anderprojectzonderst"; // 20 letters, naam zonder "staging"
const UIT = mkdtempSync(path.join(tmpdir(), "staging-opbouwen-"));
const AANTAL = opbouwBestanden(REPO).length;

function draai(args, env = {}) {
  return new Promise((klaar) => {
    const kind = spawn(process.execPath, [SCRIPT, ...args], {
      env: { PATH: process.env["PATH"] ?? "", ...env },
    });
    let uit = "";
    let fout = "";
    kind.stdout.on("data", (d) => (uit += d));
    kind.stderr.on("data", (d) => (fout += d));
    kind.on("close", (code) => klaar({ code, uit, fout }));
  });
}

let afwijkingen = 0;
const meld = (ok, tekst) => {
  if (!ok) afwijkingen++;
  console.log(`${ok ? "OK  " : "FOUT"}  ${tekst}`);
};
const geenToken = (...t) => t.every((x) => !String(x).includes(TOKEN));
const rapport = (naam) => path.join(UIT, naam);
const lees = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const env = { SUPABASE_ACCESS_TOKEN: TOKEN };
const afdruk = async (db) => (await db.query(VINGERAFDRUK_SQL)).rows.map((x) => x.r);

// ---- Leeg project + nep-API (die, zoals Supabase, pg_cron/pg_net kent) ----
const db = await bouwLegeSupabase();
const api = await startNepApi({
  db,
  projecten: { [STAGING]: "foodlo-staging", [ANDER]: "foodlo-productie" },
  token: TOKEN,
  voorbewerk,
});
const verzoeken = () => api.logboek.length;

// 1. Droog met --opbouwen: geen netwerk, plan met alle bestanden in volgorde.
{
  const n = verzoeken();
  const p = rapport("droog.md");
  const r = await draai(
    ["--project-ref", STAGING, "--opbouwen", "--rapport", p, "--api", api.url],
    env,
  );
  const t = lees(p);
  const iSup = t.indexOf("supabase/migrations/");
  const iBrug = t.indexOf("10-inspiratie-tabellen.sql");
  const iDri = t.indexOf("drizzle/migrations/");
  const i0002a = t.indexOf("0002a_basislijn");
  const iBucket = t.indexOf("90-opslag-buckets.sql");
  const i0009 = t.indexOf("0009_persoonlijke_voeding.up.sql");
  meld(
    r.code === 0 && verzoeken() === n && /droog/.test(t),
    `droog --opbouwen: exit 0, geen verzoek (${AANTAL} opbouwbestanden in het plan)`,
  );
  meld(
    iSup > 0 &&
      iSup < iBrug &&
      iBrug < iDri &&
      iDri < i0002a &&
      i0002a < iBucket &&
      iBucket < i0009,
    "plan in volgorde: supabase → brug inspiratie → drizzle → 0002a → bucket → 0009",
  );
  meld(geenToken(r.uit, r.fout, t), "droog: token nergens");
}

// 2. Naam zonder "staging": één GET, geen SQL.
{
  const n = verzoeken();
  const r = await draai(
    [
      "--project-ref",
      ANDER,
      "--opbouwen",
      "--uitvoeren",
      "--api",
      api.url,
      "--rapport",
      rapport("ander.md"),
    ],
    env,
  );
  const nieuw = api.logboek.slice(n);
  meld(
    r.code === 2 && nieuw.length === 1 && nieuw[0].methode === "GET",
    'opbouwen op project zonder "staging": exit 2, geen SQL',
  );
}

// 3. Leeg → opbouwen → basiscontroles → bundel heen/terug/heen.
const voorOpbouw = await afdruk(db);
{
  const n = verzoeken();
  const p = rapport("opbouwen.md");
  const t0 = Date.now();
  const r = await draai(
    ["--project-ref", STAGING, "--opbouwen", "--uitvoeren", "--api", api.url, "--rapport", p],
    env,
  );
  const t = lees(p);
  const sql = api.logboek.slice(n).filter((x) => x.methode === "POST");
  meld(
    r.code === 0 && /Resultaat: geslaagd/.test(t),
    `opbouwen: exit 0 (${Date.now() - t0} ms, ${sql.length} SQL-verzoeken)`,
  );
  if (r.code !== 0) console.log(r.uit.slice(-3000), r.fout);
  meld(
    (t.match(/✓ opbouw /g) ?? []).length === AANTAL,
    `alle ${AANTAL} opbouwbestanden uitgevoerd`,
  );
  meld((t.match(/✓ basis: /g) ?? []).length === 6, "6 basiscontroles geslaagd");
  meld(
    /Na down exact gelijk aan vóór .*weg 0, erbij 0/.test(t) &&
      /Tweede up exact gelijk aan de eerste/.test(t) &&
      (t.match(/✓ na (tweede )?up: /g) ?? []).length === 8,
    "daarna bundel 0009 → 0010 → 0027: heen, terug (exact), heen, 8 runbookcontroles",
  );
  meld(
    geenToken(r.uit, r.fout, t, JSON.stringify(api.logboek)),
    "token nergens in uitvoer, rapport of logboek",
  );
}

// 4. Wat er nu in de databank staat (rechtstreeks nagekeken, los van het script).
{
  const q = async (s) => (await db.query(s)).rows;
  const [tel] = await q(`SELECT
    (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p')) AS tabellen,
    (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity) AS zonder_rls,
    (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public') AS policies,
    (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'storage') AS opslagregels,
    (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public') AS functies`);
  meld(
    tel.tabellen >= 58 && tel.zonder_rls === 0,
    `tabellen: ${tel.tabellen} in public (52 basis + bundel), allemaal met RLS`,
  );
  meld(
    tel.policies > 100 && tel.opslagregels >= 5,
    `policies: ${tel.policies} in public, ${tel.opslagregels} op opslag`,
  );
  const fn = await q(`SELECT proname, prosecdef FROM pg_proc WHERE proname IN
    ('has_share','groep_recht','maaltijd_veilig_voor','aanvaard_lid_koppeling','is_actieve_gebruiker')`);
  meld(
    new Set(fn.map((x) => x.proname)).size === 5,
    `functies: ${tel.functies} in public, kernfuncties aanwezig`,
  );
  const [b] = await q(
    `SELECT public, file_size_limit FROM storage.buckets WHERE id = 'recipe-photos'`,
  );
  meld(b?.public === false, "bucket recipe-photos bestaat en is privé");
  const [fk] = await q(`SELECT count(*)::int AS n FROM pg_constraint
    WHERE conrelid = 'public.inspiration_recipes'::regclass AND contype = 'f'`);
  meld(fk.n === 1, "inspiration_recipes met vreemde sleutel naar recipes (brug BUG-011)");

  // Werkt het ook? Nieuw account → profiel (trigger); A ziet het recept van B niet (RLS).
  const A = "aaaaaaaa-0000-4000-8000-00000000000a";
  const B = "bbbbbbbb-0000-4000-8000-00000000000b";
  await db.query(
    `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    ($1, 'a@voorbeeld.test', '{"display_name":"Test A"}'), ($2, 'b@voorbeeld.test', '{"display_name":"Test B"}')`,
    [A, B],
  );
  const prof = await q(`SELECT id FROM public.profiles WHERE id IN ('${A}','${B}')`);
  meld(prof.length === 2, "nieuw account krijgt automatisch een profiel (handle_new_user)");
  let eigen = 0;
  let vreemd = -1;
  try {
    await als(db, B, (tx) =>
      tx.query(`INSERT INTO public.recipes (user_id, title) VALUES ($1, 'Geheim recept van B')`, [
        B,
      ]),
    );
    eigen = (await als(db, B, (tx) => tx.query(`SELECT id FROM public.recipes`))).rows.length;
    vreemd = (await als(db, A, (tx) => tx.query(`SELECT id FROM public.recipes`))).rows.length;
  } catch (e) {
    console.log(String(e?.message ?? e));
  }
  meld(eigen === 1 && vreemd === 0, "RLS: B ziet zijn eigen recept, A ziet het niet");
  let fotoB = -1;
  let fotoA = -1;
  try {
    await als(db, B, (tx) =>
      tx.query(
        `INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('recipe-photos', $1, $2)`,
        [`${B}/los.jpg`, B],
      ),
    );
    const lees = (wie) =>
      als(db, wie, (tx) =>
        tx.query(`SELECT id FROM storage.objects WHERE bucket_id = 'recipe-photos'`),
      );
    fotoB = (await lees(B)).rows.length;
    fotoA = (await lees(A)).rows.length;
  } catch (e) {
    console.log(String(e?.message ?? e));
  }
  meld(
    fotoB === 1 && fotoA === 0,
    "opslag: B uploadt in eigen map en ziet zijn foto, A ziet ze niet",
  );
  await db.exec(`DELETE FROM storage.objects`);
  await db.exec(`DELETE FROM public.recipes; DELETE FROM auth.users`);
}

// 5. Zelfde schema als de RLS-testreplica (+ bundel), op de bewuste verschillen na.
{
  const basis = readFileSync(
    path.join(REPO, "docs/foodloapp-v2/migratie-voorstel/0002a_basislijn_recepten_fotos.up.sql"),
    "utf8",
  );
  const { db: rep, fouten } = await bouwDatabank({ extraNaMigraties: basis });
  for (const b of BUNDEL_STAGING_GO)
    await rep.exec(
      readFileSync(path.join(REPO, "docs/foodloapp-v2/migratie-voorstel", `${b}.up.sql`), "utf8"),
    );
  const v = schemaVerschil(await afdruk(rep), await afdruk(db));
  const onverwacht = [...v.weg, ...v.erbij].filter(
    (x) => !/inspiration_(recipes|ingredients)/.test(x),
  );
  meld(
    fouten.length === 0 && onverwacht.length === 0,
    `schema gelijk aan de RLS-replica + bundel (alleen ${v.weg.length + v.erbij.length} bewuste verschillen bij inspiration_*: vreemde sleutels)`,
  );
  if (onverwacht.length) console.log(onverwacht.slice(0, 20));
  else console.log([...v.weg.map((x) => `- ${x}`), ...v.erbij.map((x) => `+ ${x}`)].join("\n"));
  await rep.close();
}

// 6. Nogmaals opbouwen: geweigerd na één leegcontrole, niets gewijzigd.
{
  const voor = await afdruk(db);
  const n = verzoeken();
  const p = rapport("nogmaals.md");
  const r = await draai(
    ["--project-ref", STAGING, "--opbouwen", "--uitvoeren", "--api", api.url, "--rapport", p],
    env,
  );
  const sql = api.logboek.slice(n).filter((x) => x.methode === "POST");
  const na = await afdruk(db);
  const v = schemaVerschil(voor, na);
  meld(
    r.code === 2 && /niet leeg/.test(r.fout) && sql.length === 1 && /geweigerd/.test(lees(p)),
    "nogmaals opbouwen: exit 2 na alleen de leegcontrole",
  );
  meld(
    v.weg.length === 0 && v.erbij.length === 0 && voor.length > voorOpbouw.length,
    "nogmaals opbouwen: schema onveranderd",
  );
}
await api.stop();
await db.close();

// 7. Alleen een bucket recipe-photos (geen tabellen): ook geweigerd.
{
  const db3 = await bouwLegeSupabase();
  await db3.exec(
    `INSERT INTO storage.buckets (id, name) VALUES ('recipe-photos', 'recipe-photos')`,
  );
  const api3 = await startNepApi({
    db: db3,
    projecten: { [STAGING]: "foodlo-staging" },
    token: TOKEN,
    voorbewerk,
  });
  const r = await draai(
    [
      "--project-ref",
      STAGING,
      "--opbouwen",
      "--uitvoeren",
      "--api",
      api3.url,
      "--rapport",
      rapport("bucket.md"),
    ],
    env,
  );
  meld(
    r.code === 2 && /bucket recipe-photos: 1/.test(r.fout),
    "bestaande bucket recipe-photos: geweigerd (exit 2)",
  );
  await api3.stop();
  await db3.close();
}

// 8. Een bestand faalt halverwege (nep-API zonder pg_cron, zoals een project zonder die extensie):
//    stoppen bij dat bestand, niets erna, exit 1, uitleg in het rapport.
{
  const db4 = await bouwLegeSupabase();
  const api4 = await startNepApi({
    db: db4,
    projecten: { [STAGING]: "foodlo-staging" },
    token: TOKEN,
  });
  const p = rapport("faalt.md");
  const r = await draai(
    ["--project-ref", STAGING, "--opbouwen", "--uitvoeren", "--api", api4.url, "--rapport", p],
    env,
  );
  const t = lees(p);
  const [nog] = (
    await db4.query(`SELECT to_regclass('public.recipe_photos') IS NULL AS na_0018_niet,
      to_regclass('public.persoonlijke_voeding') IS NULL AS bundel_niet`)
  ).rows;
  meld(
    r.code === 1 &&
      /✗ opbouw drizzle\/migrations\/0018_notifications_system\.sql/.test(t) &&
      /half opgebouwd/.test(t),
    "bestand faalt (pg_cron ontbreekt): exit 1 bij 0018, uitleg in het rapport",
  );
  meld(
    nog.na_0018_niet && nog.bundel_niet,
    "na de fout: geen latere bestanden en geen bundel uitgevoerd",
  );
  await api4.stop();
  await db4.close();
}

console.log(
  afwijkingen === 0 ? "\nAlle gevallen zoals verwacht." : `\n${afwijkingen} afwijking(en).`,
);
process.exit(afwijkingen === 0 ? 0 : 1);
