/**
 * Test van voorstel 0027 (A-036): een gezinsprofiel zonder account koppelen aan een account, met
 * akkoord van dat account. PGlite uit alle migraties + 0002a + 0009 + 0010 + 0027.
 * A is eigenaar van gezin G en beheert kindprofiel K ("Lotte"). L is het account van Lotte
 * (eerst uitgenodigd, later actief). B is een actief gezinslid, X een buitenstaander.
 *
 *   PGLITE_DIR=<map> node tests/rls/lid-koppelen-0027.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const A = "a2700000-0000-4000-8000-00000000000a";
const B = "b2700000-0000-4000-8000-00000000000b";
const L = "d2700000-0000-4000-8000-00000000000d";
const X = "c2700000-0000-4000-8000-00000000000c";
const G = "e2700000-0000-4000-8000-000000000001";
const K = "f2700000-0000-4000-8000-0000000000c1"; // kindprofiel Lotte, beheerd door A
const LL = "f2700000-0000-4000-8000-0000000000c2"; // eigen profiel van L (dubbel)

const { db, fouten } = await bouwDatabank({
  extraNaMigraties:
    lees("0002a_basislijn_recepten_fotos.up.sql") +
    lees("0009_persoonlijke_voeding.up.sql") +
    lees("0010_huishouden_leden.up.sql") +
    lees("0027_lid_koppelen.up.sql"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${A}','a@voorbeeld.test'),('${B}','b@voorbeeld.test'),
    ('${L}','l@voorbeeld.test'),('${X}','x@voorbeeld.test');
  INSERT INTO public.profiles (id, display_name) VALUES ('${A}','Marie'),('${B}','Jan'),
    ('${L}','Lotte Peeters'),('${X}','X') ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.groups (id, owner_id, naam) VALUES ('${G}', '${A}', 'Thuis');
  INSERT INTO public.group_members (group_id, user_id, rol, status) VALUES
    ('${G}','${B}','lid','actief'), ('${G}','${L}','lid','uitgenodigd') ON CONFLICT DO NOTHING;
  INSERT INTO public.huishouden_leden (id, group_id, naam, user_id, rol, beheerder_id) VALUES
    ('${K}', '${G}', 'Lotte', NULL, 'kind', '${A}');
  INSERT INTO public.lid_voeding (lid_id, allergieen, toestemming_door, toestemming_soort, toestemming_op)
    VALUES ('${K}', '{noten}', '${A}', 'beheerder', now());
`);

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({ naam, gemeten, verwacht, ok: gemeten === verwacht });
const lukt = (p) =>
  p.then(
    () => "gelukt",
    () => "geweigerd",
  );
const doe = (wie, sql) => lukt(als(db, wie, (t) => t.query(sql)));
const een = async (wie, sql) => als(db, wie, async (t) => (await t.query(sql)).rows[0]);

// ---------- de regel van 0010 blijft: niemand hangt zelf een account aan een profiel ----------
check(
  "A zet het account van L niet zelf op het profiel (0010 blijft streng)",
  await een(
    A,
    `WITH u AS (UPDATE public.huishouden_leden SET user_id = '${L}' WHERE id = '${K}' RETURNING 1)
     SELECT count(*)::int n FROM u`,
  ).then(
    (r) => (r.n === 0 ? "geweigerd" : "gelukt"),
    () => "geweigerd",
  ),
  "geweigerd",
);

// ---------- voorstellen ----------
check(
  "B (beheert het profiel niet) kan geen koppeling voorstellen",
  await doe(B, `SELECT public.stel_lid_koppeling_voor('${K}', '${L}')`),
  "geweigerd",
);
check(
  "A kan niet koppelen aan een buitenstaander",
  await doe(A, `SELECT public.stel_lid_koppeling_voor('${K}', '${X}')`),
  "geweigerd",
);
const voorstel = await een(A, `SELECT public.stel_lid_koppeling_voor('${K}', '${L}') AS id`);
check("A stelt de koppeling voor aan L (uitgenodigd)", !!voorstel?.id, true);
check(
  "geen tweede open voorstel voor hetzelfde profiel",
  await doe(A, `SELECT public.stel_lid_koppeling_voor('${K}', '${L}')`),
  "geweigerd",
);
check(
  "L ziet het voorstel",
  (await een(L, `SELECT count(*)::int n FROM public.lid_koppelingen`)).n,
  1,
);
check(
  "X en B zien het voorstel niet",
  (await een(X, `SELECT count(*)::int n FROM public.lid_koppelingen`)).n +
    (await een(B, `SELECT count(*)::int n FROM public.lid_koppelingen`)).n,
  0,
);
check(
  "niemand schrijft rechtstreeks in de tabel",
  await doe(
    A,
    `INSERT INTO public.lid_koppelingen (lid_id, account_id, voorgesteld_door) VALUES ('${K}','${L}','${A}')`,
  ),
  "geweigerd",
);

// ---------- aanvaarden ----------
check(
  "A kan niet in de plaats van L aanvaarden",
  await doe(A, `SELECT public.aanvaard_lid_koppeling('${voorstel.id}')`),
  "geweigerd",
);
check(
  "L kan pas aanvaarden na de uitnodiging van het gezin",
  await doe(L, `SELECT public.aanvaard_lid_koppeling('${voorstel.id}')`),
  "geweigerd",
);
// L aanvaardt de uitnodiging (zoals in de app) en maakt haar eigen profiel aan (de dubbel).
await als(db, L, (t) => t.query(`SELECT public.accepteer_gezin('${G}')`));
await als(db, L, (t) =>
  t.query(`INSERT INTO public.huishouden_leden (id, group_id, naam, user_id, rol, beheerder_id) VALUES
    ('${LL}', '${G}', 'Lotte Peeters', '${L}', 'volwassene', '${L}')`),
);
check(
  "L aanvaardt",
  await doe(L, `SELECT public.aanvaard_lid_koppeling('${voorstel.id}')`),
  "gelukt",
);
const na = await een(
  L,
  `SELECT (SELECT count(*)::int FROM public.huishouden_leden WHERE group_id = '${G}' AND user_id = '${L}') AS eigen,
          (SELECT user_id::text FROM public.huishouden_leden WHERE id = '${K}') AS gekoppeld,
          (SELECT beheerder_id::text FROM public.huishouden_leden WHERE id = '${K}') AS beheerder,
          (SELECT count(*)::int FROM public.huishouden_leden WHERE id = '${LL}') AS dubbel,
          (SELECT status FROM public.lid_koppelingen WHERE id = '${voorstel.id}') AS status`,
);
check("daarna staat Lotte er één keer", na.eigen, 1);
check("het profiel hoort bij L", na.gekoppeld, L);
check("L beheert het nu zelf", na.beheerder, L);
check("het tweede profiel van L is weg", na.dubbel, 0);
check("voorstel aanvaard", na.status, "aanvaard");
check(
  "de allergie van het profiel blijft (veiligheid)",
  (await een(L, `SELECT allergieen::text a FROM public.lid_voeding WHERE lid_id = '${K}'`)).a,
  "{noten}",
);

// ---------- weigeren ----------
await db.exec(`
  INSERT INTO public.huishouden_leden (id, group_id, naam, user_id, rol, beheerder_id) VALUES
    ('f2700000-0000-4000-8000-0000000000c3', '${G}', 'Jan', NULL, 'volwassene', '${A}');
`);
const tweede = await een(
  A,
  `SELECT public.stel_lid_koppeling_voor('f2700000-0000-4000-8000-0000000000c3', '${B}') AS id`,
);
check(
  "B weigert; het profiel blijft zonder account",
  await doe(B, `SELECT public.weiger_lid_koppeling('${tweede.id}')`),
  "gelukt",
);
check(
  "weigeren tweemaal kan niet",
  await doe(B, `SELECT public.weiger_lid_koppeling('${tweede.id}')`),
  "geweigerd",
);

// ---------- terugdraaien ----------
await db.exec(lees("0027_lid_koppelen.down.sql"));
check(
  "terugdraaien: tabel en functies weg, profielen blijven",
  (
    await db.query(
      `SELECT (to_regclass('public.lid_koppelingen') IS NULL
         AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname IN ('stel_lid_koppeling_voor','aanvaard_lid_koppeling','weiger_lid_koppeling'))
         AND (SELECT count(*) FROM public.huishouden_leden WHERE group_id = '${G}') = 2)::text n`,
    )
  ).rows[0].n,
  "true",
);

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} zoals verwacht, ${mis} afwijking(en)`,
);
process.exit(mis ? 1 : 0);
