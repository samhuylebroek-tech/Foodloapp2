/**
 * Voorstel 0026 (NIET uitgevoerd) — A-019: verborgen allergenen ook in maaltijd_veilig_voor.
 *
 * 1. Met 0009 + 0010: "groene pesto" telt niet als noten (het gat), hazelnoten wel.
 * 2. Met 0026: pesto, praliné, satésaus, hummus, worcestersaus en surimi worden herkend;
 *    geen vals alarm bij nootmuskaat, kokosmelk of tamarinde; het serveroordeel voor een kind met
 *    notenallergie (gegevens niet gedeeld) zegt nu "niet veilig" bij pasta pesto.
 * 3. Heen + terug: exact de stand van 0010 (de lijst van 0010 zelf blijft heel).
 *
 *   PGLITE_DIR=<map> node tests/rls/allergeen-woorden-0026.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const A = "a2600000-0000-4000-8000-00000000000a";
const B = "b2600000-0000-4000-8000-00000000000b";
const G = "e2600000-0000-4000-8000-000000000001";
const K = "f2600000-0000-4000-8000-0000000000c1"; // kind zonder account, beheerd door B
const PESTO = "aa260000-0000-4000-8000-000000000001";

const { db, fouten } = await bouwDatabank({
  extraNaMigraties:
    lees("0002a_basislijn_recepten_fotos.up.sql") +
    lees("0009_persoonlijke_voeding.up.sql") +
    lees("0010_huishouden_leden.up.sql"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${A}','a@voorbeeld.test'),('${B}','b@voorbeeld.test');
  INSERT INTO public.groups (id, owner_id, naam) VALUES ('${G}', '${A}', 'Thuis');
  INSERT INTO public.group_members (group_id, user_id, rol, status) VALUES
    ('${G}','${B}','lid','actief') ON CONFLICT DO NOTHING;
  INSERT INTO public.recipes (id, user_id, title) VALUES ('${PESTO}','${A}','Pasta van de week');
  INSERT INTO public.recipe_ingredients (recipe_id, name) VALUES
    ('${PESTO}','spaghetti'),('${PESTO}','groene pesto'),('${PESTO}','courgette');
  INSERT INTO public.huishouden_leden (id, group_id, naam, user_id, rol, beheerder_id)
    VALUES ('${K}','${G}','Kind',NULL,'kind','${B}');
  INSERT INTO public.lid_voeding (lid_id, allergieen, delen_met_gezin, toestemming_door, toestemming_soort, toestemming_op)
    VALUES ('${K}','{noten}',false,'${B}','beheerder',now());
`);

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({ naam, gemeten, verwacht, ok: gemeten === verwacht });
const bevat = async (tekst, code) =>
  (
    await db.query(`SELECT public.foodlo_bevat(ARRAY[public.foodlo_norm($1)], $2)::text b`, [
      tekst,
      code,
    ])
  ).rows[0].b;
const serverOordeel = async () =>
  als(db, A, async (t) => {
    const r = await t.query(
      `SELECT veilig FROM public.maaltijd_veilig_voor('${PESTO}', ARRAY['${K}']::uuid[])`,
    );
    return String(r.rows[0]?.veilig);
  });
const aantal = async () =>
  (await db.query(`SELECT count(*)::int n FROM public.allergeen_woorden`)).rows[0].n;

// ---------- 1. de stand van 0010 ----------
const voor = await aantal();
check(
  "0010: 'groene pesto' telt niet als noten (het gat)",
  await bevat("groene pesto", "noten"),
  "false",
);
check("0010: hazelnoten wel", await bevat("hazelnoten", "noten"), "true");
check("0010: serveroordeel kind (noten) bij pasta pesto", await serverOordeel(), "true");

// ---------- 2. met 0026 ----------
await db.exec(lees("0026_allergeen_woorden_samengesteld.up.sql"));
for (const [tekst, code] of [
  ["groene pesto", "noten"],
  ["praliné", "noten"],
  ["marsepein", "noten"],
  ["frangipane", "noten"],
  ["satésaus", "pindas"],
  ["kipsaté", "pindas"],
  ["hummus", "sesam"],
  ["worcestersaus", "vis"],
  ["surimi", "vis"],
  ["sojasaus", "gluten"],
  ["groene pesto", "melk"],
  ["groentebouillon", "selder"],
])
  check(`0026: '${tekst}' telt als ${code}`, await bevat(tekst, code), "true");
for (const [tekst, code] of [
  ["nootmuskaat", "noten"],
  ["kokosmelk", "melk"],
  ["tamarinde", "soja"],
  ["havermout", "sulfiet"],
  ["rijpe banaan", "gluten"],
])
  check(`0026: geen vals alarm bij '${tekst}' (${code})`, await bevat(tekst, code), "false");
check("0026: serveroordeel kind (noten) bij pasta pesto", await serverOordeel(), "false");
check(
  "0026: tweemaal uitvoeren kan (ON CONFLICT)",
  await db.exec(lees("0026_allergeen_woorden_samengesteld.up.sql")).then(
    () => "gelukt",
    () => "fout",
  ),
  "gelukt",
);

// ---------- 3. terug ----------
await db.exec(lees("0026_allergeen_woorden_samengesteld.down.sql"));
check("terug: zelfde aantal woorden als 0010", await aantal(), voor);
check("terug: hazelnoten nog altijd noten", await bevat("hazelnoten", "noten"), "true");
check(
  "terug: pesto weer niet herkend (stand van 0010)",
  await bevat("groene pesto", "noten"),
  "false",
);

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} zoals verwacht, ${mis} afwijking(en)`,
);
process.exit(mis ? 1 : 0);
