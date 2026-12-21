/**
 * M10-D (restpunt M10-B, DEEL 3F) — Test van voorstel 0034 ("Wie kookt?") op PGlite uit alle
 * migraties + 0002a + 0009 + 0010 + 0034.
 * A = eigenaar gezin GA, B = lid met planner_edit, C = lid dat het weekmenu alleen bekijkt
 * (planner_edit = false), X = buitenstaander met een eigen gezin GX.
 * Bewijst: alleen een lid van hetzelfde gezin kan kok zijn; wie de kok zet, moet de maaltijd mogen
 * plannen (gezinsrol); een kijker en een buitenstaander kunnen niets; lid weg = kok leeg, maaltijd
 * blijft; heen + terug + heen.
 *
 *   PGLITE_DIR=<map> node tests/rls/wie-kookt-0034.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");

const A = "a3400000-0000-4000-8000-00000000000a";
const B = "a3400000-0000-4000-8000-00000000000b";
const C = "a3400000-0000-4000-8000-00000000000c";
const X = "a3400000-0000-4000-8000-0000000000f0";
const GA = "b3400000-0000-4000-8000-0000000000a1";
const GX = "b3400000-0000-4000-8000-0000000000f1";
const LA = "c3400000-0000-4000-8000-000000000001"; // Marie (A)
const LB = "c3400000-0000-4000-8000-000000000002"; // Jan (B)
const LKIND = "c3400000-0000-4000-8000-000000000003"; // Lotte, zonder account
const LX = "c3400000-0000-4000-8000-0000000000f2"; // lid van een ander gezin
const R = "d3400000-0000-4000-8000-000000000001";
const RX = "d3400000-0000-4000-8000-000000000002";
const MPG = "e3400000-0000-4000-8000-000000000001"; // gezinsmaaltijd GA (van A)
const MPA = "e3400000-0000-4000-8000-000000000002"; // eigen maaltijd van A
const MPX = "e3400000-0000-4000-8000-000000000003"; // eigen maaltijd van X

const { db, fouten } = await bouwDatabank({
  extraNaMigraties: [
    lees("0002a_basislijn_recepten_fotos.up.sql"),
    lees("0009_persoonlijke_voeding.up.sql"),
    lees("0010_huishouden_leden.up.sql"),
    lees("0034_wie_kookt.up.sql"),
  ].join("\n"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}

await db.exec(`
  INSERT INTO auth.users (id, email) VALUES
    ('${A}','a@voorbeeld.test'),('${B}','b@voorbeeld.test'),('${C}','c@voorbeeld.test'),('${X}','x@voorbeeld.test');
  INSERT INTO public.groups (id, owner_id, naam) VALUES ('${GA}','${A}','Thuis'),('${GX}','${X}','Elders');
  INSERT INTO public.group_members (group_id, user_id, rol, status, planner_edit) VALUES
    ('${GA}','${B}','lid','actief',true), ('${GA}','${C}','lid','actief',false) ON CONFLICT DO NOTHING;
  INSERT INTO public.huishouden_leden (id, group_id, naam, user_id, beheerder_id) VALUES
    ('${LA}','${GA}','Marie','${A}','${A}'), ('${LB}','${GA}','Jan','${B}','${B}'),
    ('${LKIND}','${GA}','Lotte',NULL,'${A}'), ('${LX}','${GX}','Xavier','${X}','${X}');
  INSERT INTO public.recipes (id, user_id, title) VALUES ('${R}','${A}','Stoofvlees'),('${RX}','${X}','Soep');
  INSERT INTO public.meal_plan (id, user_id, recipe_id, plan_date, group_id) VALUES
    ('${MPG}','${A}','${R}', current_date, '${GA}'),
    ('${MPA}','${A}','${R}', current_date + 1, NULL),
    ('${MPX}','${X}','${RX}', current_date, NULL);
`);

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({ naam, gemeten, verwacht, ok: gemeten === verwacht });
const lukt = (p) =>
  p.then(
    (r) => (r?.affectedRows === 0 ? "geen rij" : "gelukt"),
    () => "geweigerd",
  );
const zet = (wie, plan, lid) =>
  lukt(
    als(db, wie, (t) =>
      t.query(
        `UPDATE public.meal_plan SET kok_lid_id = ${lid ? `'${lid}'` : "NULL"} WHERE id = '${plan}'`,
      ),
    ),
  );
/** Geweigerd door de trigger of geen rij door RLS: allebei "tegengehouden". */
const tegen = async (p) => ((await p) === "gelukt" ? "gelukt" : "tegengehouden");
const kok = async (plan) =>
  String(
    (await db.query(`SELECT kok_lid_id k FROM public.meal_plan WHERE id = '${plan}'`)).rows[0]?.k ??
      "leeg",
  );

// --- gezinsmaaltijd ---
check("A (eigenaar) kiest Lotte (lid zonder account) als kok", await zet(A, MPG, LKIND), "gelukt");
check("… en dat staat er", await kok(MPG), LKIND);
check("B (lid, mag plannen) kiest zichzelf", await zet(B, MPG, LB), "gelukt");
check("… en dat staat er", await kok(MPG), LB);
check("C (alleen bekijken) mag de kok niet wijzigen", await zet(C, MPG, LKIND), "geweigerd");
check("… kok ongewijzigd", await kok(MPG), LB);
check("C mag de kok ook niet wissen", await zet(C, MPG, null), "geweigerd");
check(
  "C ziet wel wie kookt (lezen volgt de bestaande regels)",
  String(
    (
      await als(db, C, (t) =>
        t.query(`SELECT kok_lid_id k FROM public.meal_plan WHERE id = '${MPG}'`),
      )
    ).rows[0]?.k,
  ),
  LB,
);
check("A kiest een lid van een ANDER gezin → geweigerd", await zet(A, MPG, LX), "geweigerd");
check("X (buitenstaander) wijzigt de gezinsmaaltijd → geen rij", await zet(X, MPG, LX), "geen rij");
check(
  "X probeert zijn eigen lid op de gezinsmaaltijd → geen rij",
  await zet(X, MPG, LA),
  "geen rij",
);
check("… kok nog steeds Jan", await kok(MPG), LB);
check(
  "onbestaand lid → geweigerd",
  await zet(A, MPG, "c3400000-0000-4000-8000-0000000000ff"),
  "geweigerd",
);
check("anoniem → tegengehouden", await tegen(zet(null, MPG, LA)), "tegengehouden");

// --- eigen maaltijd ---
check("A: eigen maaltijd, kok uit eigen gezin (Jan)", await zet(A, MPA, LB), "gelukt");
check("A: eigen maaltijd, kok uit een ander gezin → geweigerd", await zet(A, MPA, LX), "geweigerd");
check(
  "X: eigen maaltijd met Marie (gezin waar X geen lid is) → geweigerd",
  await zet(X, MPX, LA),
  "geweigerd",
);
check("X: eigen maaltijd met zijn eigen lid", await zet(X, MPX, LX), "gelukt");
check(
  "B (lid met planner_edit, deelt het weekmenu) mag de kok van A's eigen maaltijd kiezen",
  await zet(B, MPA, LA),
  "gelukt",
);
check(
  "C (alleen bekijken) wijzigt A's eigen maaltijd niet",
  await tegen(zet(C, MPA, LKIND)),
  "tegengehouden",
);
check("C wist de kok van A's eigen maaltijd niet", await tegen(zet(C, MPA, null)), "tegengehouden");
check("… kok van A's eigen maaltijd nog Marie", await kok(MPA), LA);

// --- ook bij het aanmaken (INSERT) ---
check(
  "A plant een gezinsmaaltijd met een vreemde kok → geweigerd",
  await lukt(
    als(db, A, (t) =>
      t.query(
        `INSERT INTO public.meal_plan (user_id, recipe_id, plan_date, group_id, kok_lid_id)
         VALUES ('${A}','${R}', current_date + 3, '${GA}', '${LX}')`,
      ),
    ),
  ),
  "geweigerd",
);
check(
  "verhuizen naar een ander gezin met de oude kok → geweigerd",
  await lukt(db.query(`UPDATE public.meal_plan SET group_id = '${GX}' WHERE id = '${MPG}'`)),
  "geweigerd",
);

// --- lid weg ---
await db.exec(`UPDATE public.meal_plan SET kok_lid_id = '${LKIND}' WHERE id = '${MPG}'`);
await db.exec(`DELETE FROM public.huishouden_leden WHERE id = '${LKIND}'`);
check("lid verwijderd → kok leeg", await kok(MPG), "leeg");
check(
  "… de maaltijd blijft",
  String((await db.query(`SELECT count(*)::int n FROM public.meal_plan`)).rows[0].n),
  "3",
);

// --- heen + terug + heen ---
check(
  "terugdraaien loopt foutloos",
  await lukt(db.exec(lees("0034_wie_kookt.down.sql"))),
  "gelukt",
);
check(
  "terug: kolom, trigger en functie weg; maaltijden blijven",
  String(
    (
      await db.query(
        `SELECT (NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = 'meal_plan' AND column_name = 'kok_lid_id')
          AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'bewaak_kok')
          AND (SELECT count(*) FROM public.meal_plan) = 3)::text n`,
      )
    ).rows[0].n,
  ),
  "true",
);
check("opnieuw heen loopt foutloos", await lukt(db.exec(lees("0034_wie_kookt.up.sql"))), "gelukt");
check("opnieuw heen: regel werkt weer", await zet(A, MPG, LX), "geweigerd");

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} zoals verwacht, ${mis} afwijking(en)`,
);
process.exit(mis ? 1 : 0);
