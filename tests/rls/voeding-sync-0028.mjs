/**
 * Test van voorstel 0028 (M2, A-035): allergieën op al je toestellen, ook in de servercheck.
 * PGlite uit alle migraties + 0002a + 0009 + 0010 + 0026 + 0028.
 * A is eigenaar van gezin G en plant. J is actief gezinslid met account en een eigen profiel (LJ),
 * met zijn notenallergie ALLEEN in zijn eigen persoonlijke_voeding (0009). X is buitenstaander.
 *
 *   PGLITE_DIR=<map> node tests/rls/voeding-sync-0028.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const A = "a2800000-0000-4000-8000-00000000000a";
const J = "b2800000-0000-4000-8000-00000000000b";
const X = "c2800000-0000-4000-8000-00000000000c";
const G = "e2800000-0000-4000-8000-000000000001";
const LJ = "f2800000-0000-4000-8000-0000000000a1"; // profiel van Jan (met account)
const LK = "f2800000-0000-4000-8000-0000000000a2"; // kind zonder account, beheerd door A
const PESTO = "d2800000-0000-4000-8000-000000000001";
const STOOF = "d2800000-0000-4000-8000-000000000002";
const SOEP = "d2800000-0000-4000-8000-000000000003";

const { db, fouten } = await bouwDatabank({
  extraNaMigraties:
    lees("0002a_basislijn_recepten_fotos.up.sql") +
    lees("0009_persoonlijke_voeding.up.sql") +
    lees("0010_huishouden_leden.up.sql") +
    lees("0026_allergeen_woorden_samengesteld.up.sql"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${A}','a@voorbeeld.test'),('${J}','j@voorbeeld.test'),
    ('${X}','x@voorbeeld.test');
  INSERT INTO public.profiles (id, display_name) VALUES ('${A}','Marie'),('${J}','Jan'),('${X}','X')
    ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.groups (id, owner_id, naam) VALUES ('${G}', '${A}', 'Thuis');
  INSERT INTO public.group_members (group_id, user_id, rol, status) VALUES
    ('${G}','${J}','lid','actief') ON CONFLICT DO NOTHING;
  INSERT INTO public.huishouden_leden (id, group_id, naam, user_id, rol, beheerder_id) VALUES
    ('${LJ}', '${G}', 'Jan', '${J}', 'volwassene', '${J}'),
    ('${LK}', '${G}', 'Mila', NULL, 'kind', '${A}');
  INSERT INTO public.recipes (id, user_id, title) VALUES
    ('${PESTO}','${A}','Pasta met pesto'), ('${STOOF}','${A}','Stoofvlees'), ('${SOEP}','${A}','Pompoensoep');
  INSERT INTO public.recipe_ingredients (recipe_id, name) VALUES
    ('${PESTO}','spaghetti'),('${PESTO}','pesto'),
    ('${STOOF}','rundvlees'),('${STOOF}','uien'),
    ('${SOEP}','pompoen'),('${SOEP}','ui');
`);
// Jan zet zijn allergie en dieet op zijn eigen account (zoals de app na toestemming).
await als(db, J, (t) =>
  t.query(`INSERT INTO public.persoonlijke_voeding (allergieen, dieet, toestemming_op)
    VALUES ('{noten}', 'vegetarisch', now())`),
);

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({ naam, gemeten, verwacht, ok: gemeten === verwacht });
const veilig = async (wie, recept) =>
  als(db, wie, async (t) => {
    const r = await t.query(
      `SELECT lid_id, veilig FROM public.maaltijd_veilig_voor('${recept}', ARRAY['${LJ}','${LK}']::uuid[]) ORDER BY lid_id`,
    );
    return r.rows.map((x) => `${x.lid_id.slice(-2)}=${x.veilig}`).join(",");
  });
const een = async (wie, sql) => als(db, wie, async (t) => (await t.query(sql)).rows[0]);

// ---------- vóór 0028: het gat ----------
check(
  "vóór 0028: server zegt pesto 'veilig' voor Jan (gat)",
  await veilig(A, PESTO),
  "a1=true,a2=true",
);

await db.exec(lees("0028_voeding_sync.up.sql"));

// ---------- na 0028: dezelfde bron ----------
check(
  "na 0028: pesto past niet voor Jan (noten op zijn account)",
  await veilig(A, PESTO),
  "a1=false,a2=true",
);
check(
  "na 0028: stoofvlees past niet voor Jan (vegetarisch)",
  await veilig(A, STOOF),
  "a1=false,a2=true",
);
check("soep past voor iedereen (geen vals alarm)", await veilig(A, SOEP), "a1=true,a2=true");
const vorm = (
  await db.query(
    `SELECT pg_get_function_result('public.maaltijd_veilig_voor(uuid, uuid[])'::regprocedure) r`,
  )
).rows[0].r;
check(
  "antwoord blijft alleen lid + waar/onwaar (nooit welke allergie)",
  vorm,
  "TABLE(lid_id uuid, veilig boolean)",
);
check(
  "Marie kan Jans persoonlijke_voeding nog steeds niet lezen",
  (await een(A, `SELECT count(*)::int n FROM public.persoonlijke_voeding`)).n,
  0,
);
check(
  "Jan leest zijn eigen rij",
  (await een(J, `SELECT count(*)::int n FROM public.persoonlijke_voeding`)).n,
  1,
);
check(
  "buitenstaander krijgt geen oordeel",
  await als(
    db,
    X,
    async (t) =>
      (
        await t.query(
          `SELECT count(*)::int n FROM public.maaltijd_veilig_voor('${PESTO}', ARRAY['${LJ}']::uuid[])`,
        )
      ).rows[0].n,
  ),
  0,
);

// ---------- serverklok voor bijgewerkt_op ----------
const t1 = (await een(J, `SELECT bijgewerkt_op::text b FROM public.persoonlijke_voeding`)).b;
await als(db, J, (t) =>
  t.query(`UPDATE public.persoonlijke_voeding SET allergieen = '{noten,sesam}',
    bijgewerkt_op = '2000-01-01T00:00:00Z'`),
);
const t2 = (await een(J, `SELECT bijgewerkt_op::text b FROM public.persoonlijke_voeding`)).b;
check("toestelklok wordt genegeerd (geen jaar 2000)", t2.startsWith("2000"), false);
check("elke wijziging krijgt een nieuwe versie", t1 !== t2, true);
await als(db, A, (t) =>
  t.query(`INSERT INTO public.lid_voeding (lid_id, allergieen, toestemming_door, toestemming_soort, toestemming_op, bijgewerkt_op)
    VALUES ('${LK}', '{vis}', '${A}', 'beheerder', now(), '2000-01-01')`),
);
check(
  "ook lid_voeding krijgt de serverklok",
  (
    await een(A, `SELECT bijgewerkt_op::text b FROM public.lid_voeding WHERE lid_id = '${LK}'`)
  ).b.startsWith("2000"),
  false,
);

// ---------- verwijderen dekt alles ----------
await als(db, J, (t) => t.query(`DELETE FROM public.persoonlijke_voeding`));
check(
  "Jan trekt toestemming in → pesto weer 'veilig' voor Jan",
  await veilig(A, PESTO),
  "a1=true,a2=true",
);

// ---------- terugdraaien ----------
await als(db, J, (t) =>
  t.query(
    `INSERT INTO public.persoonlijke_voeding (allergieen, toestemming_op) VALUES ('{noten}', now())`,
  ),
);
await db.exec(lees("0028_voeding_sync.down.sql"));
check(
  "terugdraaien: triggers en hulpfunctie weg",
  (
    await db.query(
      `SELECT (NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname IN ('persoonlijke_voeding_bijgewerkt','lid_voeding_bijgewerkt'))
        AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'foodlo_zet_bijgewerkt_op'))::text n`,
    )
  ).rows[0].n,
  "true",
);
check(
  "terugdraaien: servercheck weer zoals 0010 (gat terug)",
  await veilig(A, PESTO),
  "a1=true,a2=true",
);
check(
  "terugdraaien: gegevens blijven",
  (await een(J, `SELECT count(*)::int n FROM public.persoonlijke_voeding`)).n,
  1,
);

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} zoals verwacht, ${mis} afwijking(en)`,
);
process.exit(mis ? 1 : 0);
