/**
 * M9-D — Test van voorstel 0029 (winkels op het account, gedeelde afdelingsvolgorde, BUG-087) en
 * 0030 (eigen prijzen, nooit publiek; budget_weken.werkelijk) op PGlite uit alle migraties.
 * Rollen: A eigenaar van het gezin, C actief lid met bewerkrecht, K actief lid zonder bewerkrecht
 * op boodschappen (kijker), D uitgenodigd (nog niet actief), B buitenstaander met een eigen gezin.
 *
 *   PGLITE_DIR=<map> node tests/rls/winkels-prijzen.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const A = "a9290000-0000-4000-8000-00000000000a";
const B = "b9290000-0000-4000-8000-00000000000b";
const C = "c9290000-0000-4000-8000-00000000000c";
const K = "e9290000-0000-4000-8000-00000000000e";
const D = "d9290000-0000-4000-8000-00000000000d";
const G = "f9290000-0000-4000-8000-0000000000f0";
const GB = "f9290000-0000-4000-8000-0000000000f1";
const W_EIGEN = "a9290000-0000-4000-8000-000000000001";
const W_GEZIN = "a9290000-0000-4000-8000-000000000002";
const P_EIGEN = "a9300000-0000-4000-8000-000000000001";
const P_GEZIN = "a9300000-0000-4000-8000-000000000002";

const { db, fouten } = await bouwDatabank({
  extraNaMigraties: [
    lees("0002a_basislijn_recepten_fotos.up.sql"),
    lees("0014_budget_weken.up.sql"),
    lees("0029_winkels.up.sql"),
    lees("0030_prijs_waarnemingen.up.sql"),
  ].join("\n"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${A}','a@voorbeeld.test'),('${B}','b@voorbeeld.test'),
    ('${C}','c@voorbeeld.test'),('${K}','k@voorbeeld.test'),('${D}','d@voorbeeld.test');
  INSERT INTO public.profiles (id, display_name) VALUES ('${A}','A'),('${B}','B'),('${C}','C'),('${K}','K'),('${D}','D')
    ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.groups (id, owner_id, naam) VALUES ('${G}', '${A}', 'Testgezin'), ('${GB}', '${B}', 'Ander gezin');
  INSERT INTO public.group_members (group_id, user_id, rol, status, shopping_edit) VALUES
    ('${G}','${C}','lid','actief', true), ('${G}','${K}','lid','actief', false),
    ('${G}','${D}','lid','uitgenodigd', true) ON CONFLICT DO NOTHING;
`);

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({ naam, gemeten, verwacht, ok: gemeten === verwacht });
const lukt = (p) =>
  p.then(
    () => "gelukt",
    () => "geweigerd",
  );
const tel = async (wie, sql) => als(db, wie, async (t) => (await t.query(sql)).rows[0].n);
const veranderd = async (wie, sql) =>
  als(db, wie, async (t) => (await t.query(sql)).affectedRows ?? 0);
const doe = (wie, sql) => lukt(als(db, wie, (t) => t.exec(sql)));
const n = async (sql) => String((await db.query(sql)).rows[0].n);

// ---------------- 0029: winkels ----------------
check(
  "A bewaart een eigen voorkeurswinkel met levering en minimum",
  await doe(
    A,
    `INSERT INTO public.stores (id, naam, keten, voorkeur, levering_cent, minimum_cent)
     VALUES ('${W_EIGEN}', 'Colruyt', 'colruyt', true, 495, 4000)`,
  ),
  "gelukt",
);
check(
  "A deelt een winkel met het gezin, met afdelingsvolgorde",
  await doe(
    A,
    `INSERT INTO public.stores (id, group_id, naam, keten, categorie_volgorde)
     VALUES ('${W_GEZIN}', '${G}', 'Delhaize', 'delhaize', ARRAY['groente','zuivel'])`,
  ),
  "gelukt",
);
check(
  "A maakt geen winkel op naam van C",
  await doe(A, `INSERT INTO public.stores (user_id, naam) VALUES ('${C}', 'X')`),
  "geweigerd",
);
check(
  "B zet geen winkel in het gezin van A",
  await doe(B, `INSERT INTO public.stores (group_id, naam) VALUES ('${G}', 'X')`),
  "geweigerd",
);
check(
  "kijker K zet geen winkel in het gezin",
  await doe(K, `INSERT INTO public.stores (group_id, naam) VALUES ('${G}', 'X')`),
  "geweigerd",
);
check(
  "uitgenodigd D zet geen winkel in het gezin",
  await doe(D, `INSERT INTO public.stores (group_id, naam) VALUES ('${G}', 'X')`),
  "geweigerd",
);
check(
  "ongeldige keten geweigerd",
  await doe(A, `INSERT INTO public.stores (naam, keten) VALUES ('X', 'Colruyt!')`),
  "geweigerd",
);
check(
  "negatieve levering geweigerd",
  await doe(A, `INSERT INTO public.stores (naam, levering_cent) VALUES ('X', -1)`),
  "geweigerd",
);
check("A ziet beide winkels", await tel(A, `SELECT count(*)::int n FROM public.stores`), 2);
check(
  "lid C ziet alleen de gedeelde winkel",
  await tel(C, `SELECT count(*)::int n FROM public.stores`),
  1,
);
check(
  "kijker K ziet de gedeelde winkel (zelfde volgorde in de winkel)",
  await tel(K, `SELECT count(*)::int n FROM public.stores`),
  1,
);
check("uitgenodigd D ziet niets", await tel(D, `SELECT count(*)::int n FROM public.stores`), 0);
check("ander gezin B ziet niets", await tel(B, `SELECT count(*)::int n FROM public.stores`), 0);
check(
  "C past de gedeelde afdelingsvolgorde aan (BUG-087)",
  await veranderd(
    C,
    `UPDATE public.stores SET categorie_volgorde = ARRAY['zuivel','groente'] WHERE id = '${W_GEZIN}'`,
  ),
  1,
);
check(
  "A ziet de volgorde van C",
  await tel(A, `SELECT categorie_volgorde[1] n FROM public.stores WHERE id = '${W_GEZIN}'`),
  "zuivel",
);
check(
  "kijker K wijzigt de volgorde niet",
  await veranderd(
    K,
    `UPDATE public.stores SET categorie_volgorde = ARRAY['brood'] WHERE id = '${W_GEZIN}'`,
  ),
  0,
);
check(
  "C wijzigt A's eigen winkel niet",
  await veranderd(C, `UPDATE public.stores SET naam = 'X' WHERE id = '${W_EIGEN}'`),
  0,
);
check(
  "C haalt de winkel niet uit het gezin",
  await doe(C, `UPDATE public.stores SET group_id = NULL WHERE id = '${W_GEZIN}'`),
  "geweigerd",
);
check(
  "C neemt de winkel niet over",
  await doe(C, `UPDATE public.stores SET user_id = '${C}' WHERE id = '${W_GEZIN}'`),
  "geweigerd",
);
check(
  "C wist de gedeelde winkel niet",
  await veranderd(C, `DELETE FROM public.stores WHERE id = '${W_GEZIN}'`),
  0,
);
check("B wijzigt niets", await veranderd(B, `UPDATE public.stores SET naam = 'X'`), 0);
check("anoniem leest niets", await doe(null, `SELECT * FROM public.stores`), "geweigerd");

// ---------------- 0030: eigen prijzen ----------------
check(
  "A bewaart een eigen prijs (privé)",
  await doe(
    A,
    `INSERT INTO public.prijs_waarnemingen (id, product, sleutel, winkel, prijs_cent, hoeveelheid, eenheid)
     VALUES ('${P_EIGEN}', 'halfvolle melk', 'melk', 'Colruyt', 109, 1, 'l')`,
  ),
  "gelukt",
);
check(
  "A deelt een prijs met het gezin",
  await doe(
    A,
    `INSERT INTO public.prijs_waarnemingen (id, group_id, product, sleutel, winkel, prijs_cent)
     VALUES ('${P_GEZIN}', '${G}', 'brood', 'brood', 'Delhaize', 289)`,
  ),
  "gelukt",
);
check(
  "kijker K mag een eigen prijs met het gezin delen (lezen + eigen rij)",
  await doe(
    K,
    `INSERT INTO public.prijs_waarnemingen (group_id, product, sleutel, winkel, prijs_cent)
     VALUES ('${G}', 'kaas', 'kaas', 'Aldi', 350)`,
  ),
  "gelukt",
);
check(
  "B deelt geen prijs met het gezin van A",
  await doe(
    B,
    `INSERT INTO public.prijs_waarnemingen (group_id, product, sleutel, winkel, prijs_cent)
     VALUES ('${G}', 'x', 'x', 'Aldi', 100)`,
  ),
  "geweigerd",
);
check(
  "D (uitgenodigd) deelt geen prijs met het gezin",
  await doe(
    D,
    `INSERT INTO public.prijs_waarnemingen (group_id, product, sleutel, winkel, prijs_cent)
     VALUES ('${G}', 'x', 'x', 'Aldi', 100)`,
  ),
  "geweigerd",
);
check(
  "A schrijft geen prijs op naam van C",
  await doe(
    A,
    `INSERT INTO public.prijs_waarnemingen (user_id, product, sleutel, winkel, prijs_cent)
     VALUES ('${C}', 'x', 'x', 'Aldi', 100)`,
  ),
  "geweigerd",
);
check(
  "prijs 0 geweigerd",
  await doe(
    A,
    `INSERT INTO public.prijs_waarnemingen (product, sleutel, winkel, prijs_cent) VALUES ('x','x','Aldi',0)`,
  ),
  "geweigerd",
);
check(
  "datum in de toekomst geweigerd",
  await doe(
    A,
    `INSERT INTO public.prijs_waarnemingen (product, sleutel, winkel, prijs_cent, waargenomen_op)
     VALUES ('x','x','Aldi',100, current_date + 30)`,
  ),
  "geweigerd",
);
check(
  "onbekende bron geweigerd (Foodlo haalt zelf geen winkelprijzen op)",
  await doe(
    A,
    `INSERT INTO public.prijs_waarnemingen (product, sleutel, winkel, prijs_cent, bron) VALUES ('x','x','Aldi',100,'winkel')`,
  ),
  "geweigerd",
);
check(
  "A leest de eigen en de gedeelde prijzen",
  await tel(A, `SELECT count(*)::int n FROM public.prijs_waarnemingen`),
  3,
);
check(
  "lid C leest alleen de gedeelde prijzen",
  await tel(C, `SELECT count(*)::int n FROM public.prijs_waarnemingen`),
  2,
);
check(
  "uitgenodigd D leest niets",
  await tel(D, `SELECT count(*)::int n FROM public.prijs_waarnemingen`),
  0,
);
check(
  "ander gezin B leest niets",
  await tel(B, `SELECT count(*)::int n FROM public.prijs_waarnemingen`),
  0,
);
check(
  "anoniem leest niets",
  await doe(null, `SELECT * FROM public.prijs_waarnemingen`),
  "geweigerd",
);
check(
  "C wijzigt A's gedeelde prijs niet",
  await veranderd(C, `UPDATE public.prijs_waarnemingen SET prijs_cent = 1 WHERE id = '${P_GEZIN}'`),
  0,
);
check(
  "C wist A's gedeelde prijs niet",
  await veranderd(C, `DELETE FROM public.prijs_waarnemingen WHERE id = '${P_GEZIN}'`),
  0,
);
check(
  "A verbetert de eigen prijs",
  await veranderd(
    A,
    `UPDATE public.prijs_waarnemingen SET prijs_cent = 115 WHERE id = '${P_EIGEN}'`,
  ),
  1,
);
check(
  "A draagt de prijs niet over aan C",
  await doe(A, `UPDATE public.prijs_waarnemingen SET user_id = '${C}' WHERE id = '${P_EIGEN}'`),
  "geweigerd",
);
check(
  "gewone gebruiker ruimt niet op",
  await doe(A, `SELECT public.ruim_prijzen_op()`),
  "geweigerd",
);
check(
  "opruimen (server): prijs ouder dan 2 jaar weg, recente blijft",
  (await db.exec(
    `INSERT INTO public.prijs_waarnemingen (user_id, product, sleutel, winkel, prijs_cent, waargenomen_op)
     VALUES ('${A}','oud','oud','Aldi',100, current_date - 800)`,
  ),
  await n(`SELECT public.ruim_prijzen_op() n`)),
  "1",
);
check(
  "budget_weken.werkelijk: A vult in wat ze echt uitgaf",
  await doe(
    A,
    `INSERT INTO public.budget_weken (week, geschat, werkelijk) VALUES (date_trunc('week', current_date)::date, 80, 92.40)`,
  ),
  "gelukt",
);
check(
  "budget_weken.werkelijk negatief geweigerd",
  await doe(A, `UPDATE public.budget_weken SET werkelijk = -1`),
  "geweigerd",
);

// ---------------- lidmaatschap, gezin en account weg ----------------
check(
  "C is geen lid meer: ziet geen gedeelde winkels of prijzen meer",
  (await db.exec(`DELETE FROM public.group_members WHERE user_id = '${C}'`),
  (await tel(C, `SELECT count(*)::int n FROM public.stores`)) +
    (await tel(C, `SELECT count(*)::int n FROM public.prijs_waarnemingen`))),
  0,
);
check(
  "gezin weg = winkel en prijs blijven, zonder gezin",
  (await db.exec(
    `DELETE FROM public.shopping_lists WHERE group_id = '${G}'; DELETE FROM public.groups WHERE id = '${G}'`,
  ),
  await n(
    `SELECT (SELECT count(*) FROM public.stores WHERE id = '${W_GEZIN}' AND group_id IS NULL)
          + (SELECT count(*) FROM public.prijs_waarnemingen WHERE id = '${P_GEZIN}' AND group_id IS NULL) n`,
  )),
  "2",
);
check(
  "account weg = eigen winkels en prijzen weg",
  (await db.exec(`DELETE FROM auth.users WHERE id = '${A}'`),
  await n(
    `SELECT (SELECT count(*) FROM public.stores WHERE user_id = '${A}')
          + (SELECT count(*) FROM public.prijs_waarnemingen WHERE user_id = '${A}') n`,
  )),
  "0",
);

// ---------------- terugdraaien ----------------
await db.exec(lees("0030_prijs_waarnemingen.down.sql"));
await db.exec(lees("0029_winkels.down.sql"));
check(
  "terugdraaien: tabellen weg",
  await n(
    `SELECT (to_regclass('public.stores') IS NULL AND to_regclass('public.prijs_waarnemingen') IS NULL)::text n`,
  ),
  "true",
);
check(
  "terugdraaien: budget_weken blijft, zonder kolom werkelijk",
  await n(
    `SELECT (to_regclass('public.budget_weken') IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns WHERE table_name = 'budget_weken' AND column_name = 'werkelijk'))::text n`,
  ),
  "true",
);
check(
  "opnieuw heen: 0029 en 0030 lopen weer zonder fout",
  await lukt(db.exec(lees("0029_winkels.up.sql") + "\n" + lees("0030_prijs_waarnemingen.up.sql"))),
  "gelukt",
);

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(`\n${mis} afwijking(en) van ${resultaten.length} controles`);
process.exit(mis ? 1 : 0);
