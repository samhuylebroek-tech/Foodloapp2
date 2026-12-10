/**
 * M9 scenario 8 — privacygrenzen in één script, op PGlite met ALLE migratievoorstellen samen
 * (0002a … 0025, 0029 … 0031): wie leest wat niet mag?
 *
 * Rollen:
 * - A eigenaar van gezin GA, A2 actief lid van GA (bewerkrecht), B eigenaar van een ander gezin GB;
 * - P eigenaar van partner PA (merk/producent), M maker (creator CM) met een openbaar recept.
 * Gegevens van A: privérecept, allergieën (persoonlijke_voeding), gezinslid met allergie
 * (lid_voeding, niet gedeeld), eigen boodschappenlijst, eigen winkel (0029), eigen prijs (0030),
 * volgt M en bewaarde/plande het recept van M.
 *
 *   PGLITE_DIR=<map> node tests/rls/acceptatie-08.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const VOORSTELLEN = [
  "0002a_basislijn_recepten_fotos",
  "0002_rollen_en_rls",
  "0004_profielinstellingen_prive",
  "0006_aanbeveling_feedback",
  "0007_voorraad_houdbaarheid",
  "0008_creators_community",
  "0009_persoonlijke_voeding",
  "0010_huishouden_leden",
  "0011_partners",
  "0012_premium_betalingen",
  "0013_planprofiel",
  "0014_budget_weken",
  "0015_kookmomenten",
  "0016_suggestie_instellingen",
  "0017_samenwerking",
  "0018_gezinslijst_kijker",
  "0019_restjes",
  "0020_voorraad_plek",
  "0021_makers_abonnement_community",
  "0022_bcc_testmodus",
  "0023_premium_beheer",
  "0024_ai_gebruik_mandjes",
  "0025_privacy_toestemmingen_rechten",
  "0029_winkels",
  "0030_prijs_waarnemingen",
  "0031_maker_profiel_statistiek",
];

const A = "a8080000-0000-4000-8000-00000000000a";
const A2 = "a8080000-0000-4000-8000-0000000000a2";
const B = "a8080000-0000-4000-8000-00000000000b";
const P = "a8080000-0000-4000-8000-00000000000c";
const M = "a8080000-0000-4000-8000-00000000000d";
const GA = "b8080000-0000-4000-8000-0000000000a0";
const GB = "b8080000-0000-4000-8000-0000000000b0";
const PA = "c8080000-0000-4000-8000-000000000001";
const CA = "c8080000-0000-4000-8000-000000000002";
const CM = "d8080000-0000-4000-8000-000000000001";
const PRIVE = "e8080000-0000-4000-8000-000000000001";
const OPEN = "e8080000-0000-4000-8000-000000000002";
const LIJST = "f8080000-0000-4000-8000-000000000001";
const LID = "f8080000-0000-4000-8000-000000000002";

const { db, fouten } = await bouwDatabank({
  extraNaMigraties: VOORSTELLEN.map((n) => lees(`${n}.up.sql`)).join("\n"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${A}','a@voorbeeld.test'),('${A2}','a2@voorbeeld.test'),
    ('${B}','b@voorbeeld.test'),('${P}','p@voorbeeld.test'),('${M}','m@voorbeeld.test');
  INSERT INTO public.profiles (id, display_name) VALUES ('${A}','A'),('${A2}','A2'),('${B}','B'),('${P}','P'),('${M}','M')
    ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.groups (id, owner_id, naam) VALUES ('${GA}','${A}','Gezin A'),('${GB}','${B}','Gezin B');
  INSERT INTO public.group_members (group_id, user_id, rol, status, shopping_edit) VALUES
    ('${GA}','${A2}','lid','actief', true) ON CONFLICT DO NOTHING;

  -- A: privérecept, allergieën, gezinslid met allergie, eigen lijst, winkel en prijs.
  INSERT INTO public.recipes (id, user_id, title) VALUES ('${PRIVE}','${A}','Oma''s geheim');
  INSERT INTO public.persoonlijke_voeding (user_id, allergieen, toestemming_op) VALUES ('${A}', ARRAY['noten'], now());
  INSERT INTO public.huishouden_leden (id, group_id, naam, beheerder_id) VALUES ('${LID}','${GA}','Kind van A','${A}');
  INSERT INTO public.lid_voeding (lid_id, allergieen, delen_met_gezin, toestemming_door, toestemming_soort, toestemming_op)
    VALUES ('${LID}', ARRAY['pindas'], false, '${A}', 'beheerder', now());
  INSERT INTO public.shopping_lists (id, user_id, name) VALUES ('${LIJST}','${A}','Mijn lijst');
  INSERT INTO public.shopping_items (user_id, list_id, name) VALUES ('${A}','${LIJST}','pindakaas');
  INSERT INTO public.stores (user_id, naam) VALUES ('${A}','Mijn buurtwinkel');
  INSERT INTO public.prijs_waarnemingen (user_id, product, sleutel, winkel, prijs_cent) VALUES ('${A}','melk','melk','Buurtwinkel', 129);

  -- M: maker met een openbaar recept; A volgt, bewaart, plant en bekijkt het.
  INSERT INTO public.recipes (id, user_id, title) VALUES ('${OPEN}','${M}','Tajine');
  INSERT INTO public.creators (id, user_id, handle, naam) VALUES ('${CM}','${M}','chef-m','Chef M');
  INSERT INTO public.recipe_publicaties (recipe_id, creator_id, zichtbaarheid, status, moderatie)
    VALUES ('${OPEN}','${CM}','openbaar','gepubliceerd','goedgekeurd');
  INSERT INTO public.follows (follower_id, creator_id) VALUES ('${A}','${CM}');
  INSERT INTO public.favorites (user_id, recipe_id) VALUES ('${A}','${OPEN}');
  INSERT INTO public.meal_plan (user_id, recipe_id, plan_date) VALUES ('${A}','${OPEN}', current_date);

  -- P: partner met een lopende campagne die het recept van M sponsort.
  INSERT INTO public.partners (id, naam, soort, verificatie_status) VALUES ('${PA}','Hoeve P','producent','geverifieerd');
  INSERT INTO public.partner_leden (partner_id, user_id, rol) VALUES ('${PA}','${P}','eigenaar');
  INSERT INTO public.campagnes (id, partner_id, naam, status, start, einde)
    VALUES ('${CA}','${PA}','Herfst','actief', current_date - 1, current_date + 10);
  INSERT INTO public.gesponsorde_items (campagne_id, soort, recipe_id) VALUES ('${CA}','recept','${OPEN}');
  INSERT INTO public.gesponsord_statistiek (campagne_id, dag, vertoningen, klikken) VALUES ('${CA}', current_date, 50, 2);
`);
await als(db, A, (t) => t.query(`SELECT public.tel_receptweergave('${OPEN}')`));

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({ naam, gemeten, verwacht, ok: gemeten === verwacht });
const tel = async (wie, sql) =>
  als(db, wie, async (t) => (await t.query(sql)).rows[0].n).catch(() => "geweigerd");

const ANDEREN = { B, P, M };
const VAN_A = [
  ["het privérecept van A", `SELECT count(*)::int n FROM public.recipes WHERE id = '${PRIVE}'`],
  [
    "de allergieën van A",
    `SELECT count(*)::int n FROM public.persoonlijke_voeding WHERE user_id = '${A}'`,
  ],
  [
    "de allergie van A's kind (niet gedeeld)",
    `SELECT count(*)::int n FROM public.lid_voeding WHERE lid_id = '${LID}'`,
  ],
  [
    "de boodschappenlijst van A",
    `SELECT count(*)::int n FROM public.shopping_items WHERE list_id = '${LIJST}'`,
  ],
  ["de winkel van A (0029)", `SELECT count(*)::int n FROM public.stores WHERE user_id = '${A}'`],
  [
    "de prijs van A (0030)",
    `SELECT count(*)::int n FROM public.prijs_waarnemingen WHERE user_id = '${A}'`,
  ],
  ["wie A volgt", `SELECT count(*)::int n FROM public.follows WHERE follower_id = '${A}'`],
  ["wat A bewaarde", `SELECT count(*)::int n FROM public.favorites WHERE user_id = '${A}'`],
  ["wat A plande", `SELECT count(*)::int n FROM public.meal_plan WHERE user_id = '${A}'`],
];
for (const [wat, sql] of VAN_A) {
  check(`A ziet ${wat}`, await tel(A, sql), 1);
  for (const [naam, wie] of Object.entries(ANDEREN)) {
    const n = await tel(wie, sql);
    check(`${naam} leest ${wat} niet`, n === "geweigerd" ? 0 : n, 0);
  }
}
// Gezinslid A2: het gezinskookboek is gedeeld zoals bedoeld (deelrecht recipes_view, standaard
// aan en per lid uit te zetten: zie rls-gezin-privacy.mjs); allergieën en wat niet gedeeld is, niet.
check(
  "A2 (gezin) ziet het recept van A via het gedeelde gezinskookboek (zoals bedoeld)",
  await tel(A2, VAN_A[0][1]),
  1,
);
check("A2 (gezin) leest de allergieën van A niet", await tel(A2, VAN_A[1][1]), 0);
check(
  "A2 (gezin) leest de niet-gedeelde allergie van het kind niet",
  await tel(A2, VAN_A[2][1]),
  0,
);

// Maker: alleen totalen over zichzelf, nooit wie.
const stat = (wie) =>
  als(
    db,
    wie,
    async (t) => (await t.query(`SELECT public.maker_statistiek('${CM}')::text n`)).rows[0].n,
  );
const mStat = await stat(M);
check("M krijgt zijn statistiek", typeof mStat === "string" && mStat.includes("volgers"), true);
check("M's statistiek noemt niemand (geen id)", /[0-9a-f]{8}-[0-9a-f]{4}/.test(mStat), false);
check(
  "M's statistiek toont 1 volger als 'minder dan 5'",
  JSON.parse(mStat).volgers,
  "minder dan 5",
);
for (const [naam, wie] of Object.entries({ A, B, P }))
  check(`${naam} krijgt de statistiek van M niet`, await stat(wie), null);
check(
  "M leest de rij 'A volgt M' niet",
  await tel(M, `SELECT count(*)::int n FROM public.follows`),
  0,
);
check(
  "P leest geen weergaven van makers",
  await tel(P, `SELECT count(*)::int n FROM public.maker_weergaven`),
  0,
);
check(
  "M leest zijn eigen weergaven (dagtotaal, zonder gebruiker)",
  await tel(M, `SELECT sum(aantal)::int n FROM public.maker_weergaven`),
  1,
);

// Partner: alleen eigen campagne en dagtotalen, geen enkele consumentenkolom.
check(
  "P ziet de dagtotalen van de eigen campagne",
  await tel(P, `SELECT count(*)::int n FROM public.gesponsord_statistiek`),
  1,
);
check(
  "B (consument) ziet de partnerstatistiek niet",
  await tel(B, `SELECT count(*)::int n FROM public.gesponsord_statistiek`),
  0,
);
check(
  "partnerstatistiek heeft geen gebruikerskolom",
  (
    await db.query(
      `SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='public' AND table_name='gesponsord_statistiek' AND column_name ~ 'user|gebruiker|follower'`,
    )
  ).rows[0].n,
  0,
);
check(
  "P leest geen profielen van consumenten (alleen het eigen)",
  await tel(P, `SELECT count(*)::int n FROM public.profiles WHERE id IN ('${A}','${B}')`),
  0,
);
check(
  "P leest geen leden van een gezin",
  await tel(P, `SELECT count(*)::int n FROM public.group_members`),
  0,
);

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} zoals verwacht, ${mis} afwijking(en)`,
);
process.exit(mis ? 1 : 0);
