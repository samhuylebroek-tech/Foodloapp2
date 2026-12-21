/**
 * M10-D (DEEL 7) — negatieve sweep: een partner leest NOOIT een rij van een klant, in geen enkele
 * tabel. PGlite met alle migraties + alle voorstellen (0002a … 0035).
 *
 * Rollen: A klant (eigenaar gezin GA, met privérecept, allergieën, gezinslid met allergie, lijst,
 * weekmenu met kok, voorraad, winkel, prijs, like, volgt maker M); P eigenaar van een geverifieerde
 * partner met een lopende campagne die het openbare recept van M sponsort.
 *
 * Werkwijze (generiek, geen lijst die kan verouderen): voor ELKE tabel in public met een
 * uuid-kolom tellen we als beheerder (zonder RLS) de rijen die naar A verwijzen (A, GA, zijn
 * recepten, lijst, gezinslid, maaltijd …), en daarna hetzelfde als P. P moet overal 0 zien.
 * We melden ook hoeveel tabellen echt rijen van A hadden (dekking), zodat "0" niet leeg bewijst.
 *
 *   PGLITE_DIR=<map> node tests/rls/partner-sweep-m10d.mjs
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
  "0003_bewaartermijnen",
  "0003b_bewaartermijnen_inhoud",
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
  "0026_allergeen_woorden_samengesteld",
  "0027_lid_koppelen",
  "0028_voeding_sync",
  "0029_winkels",
  "0030_prijs_waarnemingen",
  "0031_maker_profiel_statistiek",
  "0032_gezin_uitnodigen",
  "0033_likes",
  "0034_wie_kookt",
  "0035_likes_populair",
];

const A = "a1d00000-0000-4000-8000-00000000000a";
const P = "a1d00000-0000-4000-8000-00000000000c";
const M = "a1d00000-0000-4000-8000-00000000000d";
const GA = "b1d00000-0000-4000-8000-0000000000a0";
const PA = "c1d00000-0000-4000-8000-000000000001";
const CA = "c1d00000-0000-4000-8000-000000000002";
const CM = "d1d00000-0000-4000-8000-000000000001";
const PRIVE = "e1d00000-0000-4000-8000-000000000001";
const OPEN = "e1d00000-0000-4000-8000-000000000002";
const LIJST = "f1d00000-0000-4000-8000-000000000001";
const LID = "f1d00000-0000-4000-8000-000000000002";
const PLAN = "f1d00000-0000-4000-8000-000000000003";
const VAN_A = [A, GA, PRIVE, LIJST, LID, PLAN];

const { db, fouten } = await bouwDatabank({
  extraNaMigraties: VOORSTELLEN.map((n) => lees(`${n}.up.sql`)).join("\n"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${A}','a@voorbeeld.test'),('${P}','p@voorbeeld.test'),('${M}','m@voorbeeld.test');
  INSERT INTO public.profiles (id, display_name) VALUES ('${A}','Klant A'),('${P}','Partner P'),('${M}','Maker M')
    ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.groups (id, owner_id, naam) VALUES ('${GA}','${A}','Gezin A');

  INSERT INTO public.recipes (id, user_id, title) VALUES ('${PRIVE}','${A}','Oma''s geheim');
  INSERT INTO public.recipe_ingredients (recipe_id, name) VALUES ('${PRIVE}','geheime saus');
  INSERT INTO public.persoonlijke_voeding (user_id, allergieen, toestemming_op) VALUES ('${A}', ARRAY['noten'], now());
  INSERT INTO public.huishouden_leden (id, group_id, naam, beheerder_id) VALUES ('${LID}','${GA}','Kind van A','${A}');
  INSERT INTO public.lid_voeding (lid_id, allergieen, delen_met_gezin, toestemming_door, toestemming_soort, toestemming_op)
    VALUES ('${LID}', ARRAY['pindas'], false, '${A}', 'beheerder', now());
  INSERT INTO public.shopping_lists (id, user_id, name) VALUES ('${LIJST}','${A}','Mijn lijst');
  INSERT INTO public.shopping_items (user_id, list_id, name) VALUES ('${A}','${LIJST}','pindakaas');
  INSERT INTO public.stores (user_id, naam) VALUES ('${A}','Mijn buurtwinkel');
  INSERT INTO public.prijs_waarnemingen (user_id, product, sleutel, winkel, prijs_cent) VALUES ('${A}','melk','melk','Buurtwinkel', 129);
  INSERT INTO public.pantry_items (user_id, naam) VALUES ('${A}','rijst');

  INSERT INTO public.recipes (id, user_id, title) VALUES ('${OPEN}','${M}','Tajine');
  INSERT INTO public.creators (id, user_id, handle, naam) VALUES ('${CM}','${M}','chef-m','Chef M');
  INSERT INTO public.recipe_publicaties (recipe_id, creator_id, zichtbaarheid, status, moderatie)
    VALUES ('${OPEN}','${CM}','openbaar','gepubliceerd','goedgekeurd');
  INSERT INTO public.follows (follower_id, creator_id) VALUES ('${A}','${CM}');
  INSERT INTO public.favorites (user_id, recipe_id) VALUES ('${A}','${OPEN}');
  INSERT INTO public.recept_likes (recipe_id, user_id) VALUES ('${OPEN}','${A}');
  INSERT INTO public.meal_plan (id, user_id, recipe_id, plan_date, group_id, kok_lid_id)
    VALUES ('${PLAN}','${A}','${OPEN}', current_date, '${GA}', '${LID}');
  INSERT INTO public.maaltijd_eters (meal_plan_id, lid_id) VALUES ('${PLAN}','${LID}');

  INSERT INTO public.partners (id, naam, soort, verificatie_status) VALUES ('${PA}','Hoeve P','producent','geverifieerd');
  INSERT INTO public.partner_leden (partner_id, user_id, rol) VALUES ('${PA}','${P}','eigenaar');
  INSERT INTO public.campagnes (id, partner_id, naam, status, start, einde)
    VALUES ('${CA}','${PA}','Herfst','actief', current_date - 1, current_date + 10);
  INSERT INTO public.gesponsorde_items (campagne_id, soort, recipe_id) VALUES ('${CA}','recept','${OPEN}');
  INSERT INTO public.gesponsord_statistiek (campagne_id, dag, vertoningen, klikken) VALUES ('${CA}', current_date, 50, 2);
`);
// A bekijkt en klikt het gesponsorde recept (alleen dagtotalen mogen ontstaan).
await als(db, A, (t) => t.query(`SELECT public.tel_receptweergave('${OPEN}')`)).catch(() => null);

// Alle tabellen in public met hun uuid-kolommen.
const kolommen = (
  await db.query(`
    SELECT c.table_name t, c.column_name k
      FROM information_schema.columns c
      JOIN information_schema.tables x ON x.table_schema = c.table_schema AND x.table_name = c.table_name
     WHERE c.table_schema = 'public' AND x.table_type = 'BASE TABLE' AND c.data_type = 'uuid'
     ORDER BY 1, 2`)
).rows;
const perTabel = new Map();
for (const { t, k } of kolommen) perTabel.set(t, [...(perTabel.get(t) ?? []), k]);

const lijst = VAN_A.map((x) => `'${x}'`).join(",");
const sqlVoor = (t, ks) =>
  `SELECT count(*)::int n FROM public."${t}" WHERE ${ks.map((k) => `"${k}" IN (${lijst})`).join(" OR ")}`;

const resultaten = [];
let gedekt = 0;
for (const [t, ks] of perTabel) {
  const beheer = (await db.query(sqlVoor(t, ks))).rows[0].n;
  if (beheer > 0) gedekt++;
  const p = await als(db, P, async (tx) => (await tx.query(sqlVoor(t, ks))).rows[0].n).catch(
    () => 0,
  );
  resultaten.push({
    naam: `P leest geen rij van A in ${t} (A heeft er ${beheer})`,
    ok: p === 0,
    p,
  });
}
// Ook geen tekst van A in wat P in totaal kan lezen (bv. via een tekstkolom zonder uuid).
const GEHEIM = ["Oma''s geheim", "geheime saus", "pindakaas", "Mijn buurtwinkel", "Kind van A"];
let tekstLek = 0;
for (const t of perTabel.keys()) {
  const rijen = await als(
    db,
    P,
    async (tx) => (await tx.query(`SELECT * FROM public."${t}"`)).rows,
  ).catch(() => []);
  const json = JSON.stringify(rijen);
  for (const g of GEHEIM) if (json.includes(g.replace("''", "'"))) tekstLek++;
}
resultaten.push({
  naam: "geen privétekst van A in iets wat P kan lezen",
  ok: tekstLek === 0,
  p: tekstLek,
});
// Controle dat de opzet werkt: P ziet wel zijn eigen campagne.
const eigen = await als(
  db,
  P,
  async (tx) =>
    (await tx.query(`SELECT count(*)::int n FROM public.campagnes WHERE id = '${CA}'`)).rows[0].n,
);
resultaten.push({ naam: "controle: P ziet zijn eigen campagne", ok: eigen === 1, p: eigen });
resultaten.push({
  naam: `dekking: minstens 15 tabellen met rijen van A (gemeten ${gedekt} van ${perTabel.size})`,
  ok: gedekt >= 15,
  p: gedekt,
});

const fout = resultaten.filter((r) => !r.ok);
for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"} ${r.naam}${r.ok ? "" : ` → ${r.p}`}`);
console.log(
  `${resultaten.length - fout.length}/${resultaten.length} zoals verwacht, ${fout.length} afwijking(en)`,
);
process.exit(fout.length ? 1 : 0);
