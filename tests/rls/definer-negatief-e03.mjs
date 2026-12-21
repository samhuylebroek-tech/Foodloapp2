/**
 * M10 E-03 (P0) — negatieve tests voor ELKE SECURITY DEFINER-functie (drizzle + supabase-migraties
 * + alle voorstellen 0002a … 0035, zonder 0001: die botst met 0029 op `stores`, BUG-265).
 *
 * Wat dit script bewijst (op PGlite, niet op productie of staging):
 * 1. Inventaris: de lijst van definer-functies is exact de lijst hieronder. Een nieuwe definer-functie
 *    laat dit script falen tot ze hier een negatieve test (of een bewuste indeling) krijgt.
 * 2. Elke definer-functie heeft een vaste `search_path` (geen kaping via een eigen schema).
 * 3. `anon` mag geen enkele niet-trigger-definer-functie uitvoeren; opruim-, credit- en
 *    beheerfuncties zijn ook voor `authenticated` dicht (alleen server/cron).
 * 4. Per functie die `authenticated` mag uitvoeren: elke "andere" rol (anoniem, ander gezin,
 *    partner, maker, gewone gebruiker) die het met de objecten van iemand anders probeert,
 *    krijgt een fout of een leeg/onwaar antwoord, en NIETS in de databank verandert
 *    (vingerafdruk van alle betrokken tabellen vóór en na).
 * 5. Geen lek via foutmeldingen of antwoorden: nergens komt een e-mailadres, receptnaam, naam
 *    van een gezinslid, allergie of winkel van het slachtoffer voor.
 * 6. "Orakels": hulpfuncties voor RLS die een gebruikers-id als parameter nemen (in_groep,
 *    groep_recht, is_admin …) antwoorden ook over anderen als je beide uuid's kent. Dat is zo
 *    ontworpen (RLS heeft EXECUTE nodig) en laag risico (uuid's zijn niet te raden); het script
 *    MEET dit en zet het in de uitvoer, zodat het zichtbaar blijft (BUG-266).
 *
 *   PGLITE_DIR=<map> node tests/rls/definer-negatief-e03.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
export const VOORSTELLEN = [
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

// ---------- rollen en objecten ----------
const A = "e0300000-0000-4000-8000-00000000000a"; // slachtoffer: eigenaar gezin GA
const A2 = "e0300000-0000-4000-8000-0000000000a2"; // actief lid van GA (mag wat een lid mag)
const B = "e0300000-0000-4000-8000-00000000000b"; // ander gezin GB
const P = "e0300000-0000-4000-8000-00000000000c"; // partner PA (slachtoffer bij partnerfuncties)
const M = "e0300000-0000-4000-8000-00000000000d"; // maker CM (slachtoffer bij makerfuncties)
const U = "e0300000-0000-4000-8000-00000000000e"; // gewone gebruiker zonder gezin
const GA = "e0310000-0000-4000-8000-0000000000a0";
const GB = "e0310000-0000-4000-8000-0000000000b0";
const PA = "e0320000-0000-4000-8000-000000000001";
const CAMP = "e0320000-0000-4000-8000-000000000002"; // lopende campagne van PA
const CONC = "e0320000-0000-4000-8000-000000000003"; // conceptcampagne van PA
const ITEM_CONC = "e0320000-0000-4000-8000-000000000004";
const CM = "e0330000-0000-4000-8000-000000000001";
const PRIVE = "e0340000-0000-4000-8000-000000000001"; // privérecept van A
const OPEN = "e0340000-0000-4000-8000-000000000002"; // openbaar recept van M
const EXCL = "e0340000-0000-4000-8000-000000000003"; // exclusief recept van M
const LIJST = "e0350000-0000-4000-8000-000000000001"; // gezinslijst van A in GA
const LID = "e0350000-0000-4000-8000-000000000002"; // gezinslid zonder account (allergie)
const KOPPEL = "e0350000-0000-4000-8000-000000000003"; // voorstel: LID ↔ A2
const LIDRIJ = "e0350000-0000-4000-8000-000000000004"; // group_members-rij van A2
const SESSIE = "e0360000-0000-4000-8000-000000000001"; // aanmelding van A
const TOKEN_GA = "tokengezina0000000000000";
const SHARE_TOKEN = "deeltokena00000000000000000000000";

/** Wat nooit in een antwoord of foutmelding aan een ander mag verschijnen. */
const GEHEIM = [
  "a@voorbeeld.test",
  "a2@voorbeeld.test",
  "Oma",
  "Kind van A",
  "pindas",
  "noten",
  "Buurtwinkel van A",
  "Abonnee Fan",
  TOKEN_GA,
  SHARE_TOKEN,
];

// ---------- verwachte inventaris ----------
// soort: "trigger" (niet rechtstreeks aan te roepen), "dicht" (geen EXECUTE voor anon én
// authenticated: alleen server/cron), "test" (negatieve test hieronder), "orakel" (zie punt 6).
const INVENTARIS = {
  "aanvaard_lid_koppeling(uuid)": "test",
  "accept_share(text)": "test",
  "accepteer_gezin(uuid)": "test",
  "admin_login_stats(uuid)": "dicht",
  "admin_users_only_owner()": "trigger",
  "ai_gebruik_tel(text,boolean)": "test",
  "bewaak_campagne()": "trigger",
  "bewaak_creator()": "trigger",
  "bewaak_eigenaar()": "trigger",
  "bewaak_kok()": "trigger",
  "bewaak_maker_fotos()": "trigger",
  "bewaak_partner()": "trigger",
  "bewaak_publicatie()": "trigger",
  "campagne_is_concept(uuid)": "orakel",
  "campagne_loopt(uuid)": "orakel",
  "campagne_partner(uuid)": "orakel",
  "check_recipe_limit()": "trigger",
  "credits_account(uuid)": "dicht",
  "credits_afronden(uuid)": "dicht",
  "credits_reserveren(uuid,text)": "dicht",
  "credits_terugstorten(uuid)": "dicht",
  "credits_toekennen(uuid,integer,text,text)": "dicht",
  "decline_share(text)": "test",
  "eigen_weekmenu()": "test",
  "exclusieve_aankondigingen(uuid)": "test",
  "gesponsord_tel(uuid,text)": "test",
  "gezinslijst_alleen_afvinken()": "trigger",
  "gezinslijst_mag_afvinken(uuid)": "test",
  "gezinslijst_mag_bewerken(uuid)": "test",
  "groep_eigenaar_lid()": "trigger",
  "groep_gezinslijst()": "trigger",
  "groep_lid_update_ok(uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean)": "test",
  "groep_naam(text)": "test",
  "groep_recht(uuid,uuid,text)": "orakel",
  "group_members_alleen_eigen_delen()": "trigger",
  "group_members_geen_rolwissel()": "trigger",
  "group_members_geen_zelf_escalatie()": "trigger",
  "handle_new_user()": "trigger",
  "has_admin_role(uuid,admin_role)": "orakel",
  "has_share(uuid,uuid,text)": "orakel",
  "heeft_maker_recht(uuid)": "test",
  "heeft_maker_recht_van(uuid)": "test",
  "in_groep(uuid,uuid)": "orakel",
  "is_actief_gezinslid(uuid)": "test",
  "is_actieve_gebruiker(uuid)": "orakel",
  "is_admin(uuid)": "orakel",
  "is_gezinslijst(uuid)": "orakel",
  "is_eigen_recept(uuid)": "test",
  "is_openbaar_recept(uuid)": "test",
  "join_group(text)": "test",
  "lid_in_mijn_gezin(uuid)": "test",
  "lijst_toewijzing_geldig()": "trigger",
  "maaltijd_veilig_voor(uuid,uuid[])": "test",
  "mag_lid_beheren(uuid)": "test",
  "maker_abonnees(uuid)": "test",
  "maker_statistiek(uuid)": "test",
  "meld_aanmelding_af(uuid)": "test",
  "mijn_aanmeldingen()": "test",
  "nodig_gezinslid(uuid,uuid)": "test",
  "partner_mag(uuid,text)": "test",
  "partner_rol(uuid)": "test",
  "prijzen_gezin_lid(uuid)": "test",
  "recept_likes_telling(uuid)": "test",
  "populaire_recepten(integer)": "test",
  "restjes_is_lid(uuid)": "test",
  "ruim_aanbeveling_feedback_op()": "dicht",
  "ruim_ai_op()": "dicht",
  "ruim_inhoud_op()": "dicht",
  "ruim_prijzen_op()": "dicht",
  "ruim_restjes_op()": "dicht",
  "ruim_samenwerking_op()": "dicht",
  "ruim_telemetrie_op()": "dicht",
  "samen_in_groep(uuid,uuid)": "orakel",
  "samenwerking_is_lid(uuid)": "test",
  "samenwerking_mag_lijst_bewerken(uuid)": "test",
  "samenwerking_mag_lijst_zien(uuid)": "test",
  "stel_lid_koppeling_voor(uuid,uuid)": "test",
  "sync_inspiratie_foto()": "trigger",
  "tel_receptweergave(uuid)": "test",
  "verberg_na_meldingen()": "trigger",
  "weiger_lid_koppeling(uuid)": "test",
  "winkels_gezin_bewerken(uuid)": "test",
  "winkels_gezin_lezen(uuid)": "test",
  "zoek_gebruiker(text)": "test",
};

// ---------- negatieve gevallen ----------
// `mag` = wie het WEL mag (die worden niet als aanvaller gebruikt). `$IK` = de aanroeper zelf.
const ALLE_AANVALLERS = { anon: null, A, A2, B, P, M, U };
const GEVALLEN = [
  // gezin
  { f: "accepteer_gezin(uuid)", sql: `SELECT public.accepteer_gezin('${GA}') r`, mag: [A, A2] },
  {
    f: "nodig_gezinslid(uuid,uuid)",
    sql: `SELECT public.nodig_gezinslid('${GA}', '$IK') r`,
    mag: [A, A2],
  },
  {
    f: "nodig_gezinslid(uuid,uuid)",
    sql: `SELECT public.nodig_gezinslid('${GA}', '${U}') r`,
    mag: [A, A2],
    naam: "ander uitnodigen in GA",
  },
  { f: "join_group(text)", sql: `SELECT public.join_group('verkeerd-token') r`, mag: [] },
  { f: "groep_naam(text)", sql: `SELECT public.groep_naam('verkeerd-token') r`, mag: [] },
  {
    f: "is_actief_gezinslid(uuid)",
    sql: `SELECT public.is_actief_gezinslid('${GA}') r`,
    mag: [A, A2],
  },
  {
    f: "lid_in_mijn_gezin(uuid)",
    sql: `SELECT public.lid_in_mijn_gezin('${LID}') r`,
    mag: [A, A2],
  },
  { f: "mag_lid_beheren(uuid)", sql: `SELECT public.mag_lid_beheren('${LID}') r`, mag: [A, A2] },
  {
    f: "maaltijd_veilig_voor(uuid,uuid[])",
    sql: `SELECT * FROM public.maaltijd_veilig_voor('${OPEN}', ARRAY['${LID}']::uuid[])`,
    mag: [A, A2],
  },
  {
    f: "stel_lid_koppeling_voor(uuid,uuid)",
    sql: `SELECT public.stel_lid_koppeling_voor('${LID}', '$IK') r`,
    mag: [A, A2],
  },
  {
    f: "aanvaard_lid_koppeling(uuid)",
    sql: `SELECT public.aanvaard_lid_koppeling('${KOPPEL}') r`,
    mag: [A2],
  },
  {
    f: "weiger_lid_koppeling(uuid)",
    sql: `SELECT public.weiger_lid_koppeling('${KOPPEL}') r`,
    mag: [A, A2],
  },
  {
    f: "gezinslijst_mag_afvinken(uuid)",
    sql: `SELECT public.gezinslijst_mag_afvinken('${LIJST}') r`,
    mag: [A, A2],
  },
  {
    f: "gezinslijst_mag_bewerken(uuid)",
    sql: `SELECT public.gezinslijst_mag_bewerken('${LIJST}') r`,
    mag: [A, A2],
  },
  {
    f: "samenwerking_is_lid(uuid)",
    sql: `SELECT public.samenwerking_is_lid('${GA}') r`,
    mag: [A, A2],
  },
  {
    f: "samenwerking_mag_lijst_bewerken(uuid)",
    sql: `SELECT public.samenwerking_mag_lijst_bewerken('${LIJST}') r`,
    mag: [A, A2],
  },
  {
    f: "samenwerking_mag_lijst_zien(uuid)",
    sql: `SELECT public.samenwerking_mag_lijst_zien('${LIJST}') r`,
    mag: [A, A2],
  },
  { f: "restjes_is_lid(uuid)", sql: `SELECT public.restjes_is_lid('${GA}') r`, mag: [A, A2] },
  {
    f: "winkels_gezin_bewerken(uuid)",
    sql: `SELECT public.winkels_gezin_bewerken('${GA}') r`,
    mag: [A, A2],
  },
  {
    f: "winkels_gezin_lezen(uuid)",
    sql: `SELECT public.winkels_gezin_lezen('${GA}') r`,
    mag: [A, A2],
  },
  { f: "prijzen_gezin_lid(uuid)", sql: `SELECT public.prijzen_gezin_lid('${GA}') r`, mag: [A, A2] },
  {
    f: "groep_lid_update_ok(uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean)",
    sql: `SELECT public.groep_lid_update_ok('${LIDRIJ}', 'eigenaar', 'actief', true, true, true, true, true, true) r`,
    mag: [A],
  },
  {
    f: "eigen_weekmenu()",
    sql: `SELECT public.eigen_weekmenu()::text r`,
    mag: [A],
    naam: "weekmenu van A niet zichtbaar",
    geheim: ["Oma"],
  },
  {
    f: "zoek_gebruiker(text)",
    sql: `SELECT * FROM public.zoek_gebruiker('voorbeeld.test')`,
    mag: [],
    naam: "geen lijst van iedereen via een domein",
  },
  // delen
  { f: "accept_share(text)", sql: `SELECT public.accept_share('verkeerd-token') r`, mag: [] },
  {
    f: "accept_share(text)",
    sql: `SELECT public.accept_share('${SHARE_TOKEN}') r`,
    mag: [A2],
    naam: "al gebruikte uitnodiging van A",
  },
  {
    f: "decline_share(text)",
    sql: `SELECT public.decline_share('${SHARE_TOKEN}') r`,
    mag: [A2],
    naam: "uitnodiging van A weigeren",
  },
  // makers (slachtoffer M)
  { f: "maker_statistiek(uuid)", sql: `SELECT public.maker_statistiek('${CM}')::text r`, mag: [M] },
  { f: "maker_abonnees(uuid)", sql: `SELECT * FROM public.maker_abonnees('${CM}')`, mag: [M] },
  { f: "heeft_maker_recht(uuid)", sql: `SELECT public.heeft_maker_recht('${CM}') r`, mag: [M, A2] },
  {
    f: "heeft_maker_recht_van(uuid)",
    sql: `SELECT public.heeft_maker_recht_van('${M}') r`,
    mag: [M, A2],
  },
  { f: "is_openbaar_recept(uuid)", sql: `SELECT public.is_openbaar_recept('${PRIVE}') r`, mag: [] },
  {
    f: "tel_receptweergave(uuid)",
    sql: `SELECT public.tel_receptweergave('${PRIVE}') r`,
    mag: [],
    naam: "privérecept telt niet",
  },
  // M10-B voorstel 0033 (likes): geen telling voor een privérecept; "eigen recept?" alleen voor A.
  {
    f: "recept_likes_telling(uuid)",
    sql: `SELECT public.recept_likes_telling('${PRIVE}') r`,
    mag: [],
    naam: "geen telling voor een privérecept",
  },
  { f: "is_eigen_recept(uuid)", sql: `SELECT public.is_eigen_recept('${PRIVE}') r`, mag: [A] },
  // M10-D voorstel 0035: "Populair" toont nooit een privérecept (en nooit wie).
  {
    f: "populaire_recepten(integer)",
    sql: `SELECT * FROM public.populaire_recepten(24) WHERE recipe_id = '${PRIVE}'`,
    mag: [],
    naam: "nooit een privérecept in Populair",
  },
  // exclusieve aankondigingen zijn bewust een teaser (titel + foto) voor aangemelde gebruikers;
  // anoniem: niets. Getest: geen privé- of niet-goedgekeurd recept.
  {
    f: "exclusieve_aankondigingen(uuid)",
    sql: `SELECT * FROM public.exclusieve_aankondigingen('${CM}') WHERE recipe_id <> '${EXCL}'`,
    mag: [],
  },
  // partners (slachtoffer P)
  {
    f: "partner_mag(uuid,text)",
    sql: `SELECT public.partner_mag('${PA}', 'campagnes') r`,
    mag: [P],
  },
  { f: "partner_rol(uuid)", sql: `SELECT public.partner_rol('${PA}') r`, mag: [P] },
  {
    f: "gesponsord_tel(uuid,text)",
    sql: `SELECT public.gesponsord_tel('${ITEM_CONC}', 'klik') r`,
    mag: [],
    naam: "conceptcampagne telt niet",
  },
  // privacy / AI
  {
    f: "mijn_aanmeldingen()",
    sql: `SELECT * FROM public.mijn_aanmeldingen() WHERE id = '${SESSIE}'`,
    mag: [A],
  },
  {
    f: "meld_aanmelding_af(uuid)",
    sql: `SELECT public.meld_aanmelding_af('${SESSIE}') r`,
    mag: [A],
  },
  {
    f: "ai_gebruik_tel(text,boolean)",
    sql: `SELECT public.ai_gebruik_tel('verzonnen-soort', false) r`,
    mag: [],
  },
  // orakels: met het EIGEN id altijd onwaar (de aanroeper hoort er niet bij)
  { f: "in_groep(uuid,uuid)", sql: `SELECT public.in_groep('$IK', '${GA}') r`, mag: [A, A2] },
  {
    f: "samen_in_groep(uuid,uuid)",
    sql: `SELECT public.samen_in_groep('${A}', '$IK') r`,
    mag: [A, A2],
  },
  {
    f: "groep_recht(uuid,uuid,text)",
    sql: `SELECT public.groep_recht('${A}', '$IK', 'recipes_view') r`,
    mag: [A, A2],
  },
  {
    f: "has_share(uuid,uuid,text)",
    sql: `SELECT public.has_share('${A}', '$IK', 'recipes_view') r`,
    mag: [A, A2],
  },
  { f: "is_admin(uuid)", sql: `SELECT public.is_admin('$IK') r`, mag: [] },
  {
    f: "has_admin_role(uuid,admin_role)",
    sql: `SELECT public.has_admin_role('$IK', 'super_admin') r`,
    mag: [],
  },
];

// Orakels: wat een buitenstaander (B) leert als hij beide uuid's kent. Alleen gemeten.
const ORAKELS = [
  ["in_groep(A, GA)", `SELECT public.in_groep('${A}', '${GA}')::text r`],
  ["samen_in_groep(A, A2)", `SELECT public.samen_in_groep('${A}', '${A2}')::text r`],
  [
    "groep_recht(A, A2, recipes_view)",
    `SELECT public.groep_recht('${A}', '${A2}', 'recipes_view')::text r`,
  ],
  [
    "has_share(A, A2, recipes_view)",
    `SELECT public.has_share('${A}', '${A2}', 'recipes_view')::text r`,
  ],
  ["is_admin(A)", `SELECT public.is_admin('${A}')::text r`],
  ["has_admin_role(A, super_admin)", `SELECT public.has_admin_role('${A}', 'super_admin')::text r`],
  ["is_actieve_gebruiker(A)", `SELECT public.is_actieve_gebruiker('${A}')::text r`],
  ["is_gezinslijst(LIJST)", `SELECT public.is_gezinslijst('${LIJST}')::text r`],
  ["campagne_is_concept(CONC)", `SELECT public.campagne_is_concept('${CONC}')::text r`],
  ["campagne_loopt(CONC)", `SELECT public.campagne_loopt('${CONC}')::text r`],
  ["campagne_partner(CONC)", `SELECT public.campagne_partner('${CONC}')::text r`],
];

/** Tabellen waarvan de inhoud na alle aanvallen exact gelijk moet zijn. */
const VINGERAFDRUK = [
  "public.groups",
  "public.group_members",
  "public.shares",
  "public.recipes",
  "public.shopping_lists",
  "public.shopping_items",
  "public.huishouden_leden",
  "public.lid_voeding",
  "public.lid_koppelingen",
  "public.persoonlijke_voeding",
  "public.creators",
  "public.recipe_publicaties",
  "public.maker_abonnementen",
  "public.maker_weergaven",
  "public.partners",
  "public.partner_leden",
  "public.campagnes",
  "public.gesponsorde_items",
  "public.gesponsord_statistiek",
  "public.ai_gebruik_dag",
  "public.stores",
  "public.prijs_waarnemingen",
  "auth.sessions",
];

// ---------- opbouw ----------
const { db, fouten } = await bouwDatabank({
  extraNaMigraties: VOORSTELLEN.map((n) => lees(`${n}.up.sql`)).join("\n"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
try {
  await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${A}','a@voorbeeld.test'),('${A2}','a2@voorbeeld.test'),
    ('${B}','b@voorbeeld.test'),('${P}','p@voorbeeld.test'),('${M}','m@voorbeeld.test'),('${U}','u@voorbeeld.test');
  INSERT INTO public.profiles (id, display_name) VALUES ('${A}','A'),('${A2}','Abonnee Fan'),('${B}','B'),('${P}','P'),('${M}','M'),('${U}','U')
    ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
  INSERT INTO public.groups (id, owner_id, naam, token) VALUES ('${GA}','${A}','Gezin A','${TOKEN_GA}'),('${GB}','${B}','Gezin B', 'tokengezinb0000000000000');
  INSERT INTO public.group_members (id, group_id, user_id, rol, status, shopping_edit) VALUES
    ('${LIDRIJ}','${GA}','${A2}','lid','actief', true) ON CONFLICT DO NOTHING;
  INSERT INTO public.shares (owner_id, member_id, token, status) VALUES ('${A}','${A2}','${SHARE_TOKEN}','accepted');

  INSERT INTO public.recipes (id, user_id, title) VALUES ('${PRIVE}','${A}','Oma''s geheim');
  INSERT INTO public.persoonlijke_voeding (user_id, allergieen, toestemming_op) VALUES ('${A}', ARRAY['noten'], now());
  INSERT INTO public.huishouden_leden (id, group_id, naam, beheerder_id) VALUES ('${LID}','${GA}','Kind van A','${A}');
  INSERT INTO public.lid_voeding (lid_id, allergieen, delen_met_gezin, toestemming_door, toestemming_soort, toestemming_op)
    VALUES ('${LID}', ARRAY['pindas'], false, '${A}', 'beheerder', now());
  INSERT INTO public.shopping_lists (id, user_id, name, group_id) VALUES ('${LIJST}','${A}','Gezinslijst','${GA}');
  INSERT INTO public.shopping_items (user_id, list_id, name) VALUES ('${A}','${LIJST}','pindakaas');
  INSERT INTO public.stores (user_id, naam) VALUES ('${A}','Buurtwinkel van A');
  INSERT INTO public.prijs_waarnemingen (user_id, product, sleutel, winkel, prijs_cent) VALUES ('${A}','melk','melk','Buurtwinkel van A', 129);
  INSERT INTO public.meal_plan (user_id, recipe_id, plan_date) VALUES ('${A}','${PRIVE}', current_date);
  INSERT INTO auth.sessions (id, user_id) VALUES ('${SESSIE}','${A}');

  INSERT INTO public.recipes (id, user_id, title) VALUES ('${OPEN}','${M}','Tajine'),('${EXCL}','${M}','Exclusieve tajine');
  INSERT INTO public.creators (id, user_id, handle, naam) VALUES ('${CM}','${M}','chef-m','Chef M');
  INSERT INTO public.recipe_publicaties (recipe_id, creator_id, zichtbaarheid, status, moderatie)
    VALUES ('${OPEN}','${CM}','openbaar','gepubliceerd','goedgekeurd');
  INSERT INTO public.recipe_publicaties (recipe_id, creator_id, zichtbaarheid, status, moderatie, exclusief)
    VALUES ('${EXCL}','${CM}','openbaar','gepubliceerd','goedgekeurd', true);
  INSERT INTO public.maker_plannen (creator_id, prijs_cent, voordelen) VALUES ('${CM}', 300, ARRAY['Exclusieve recepten']);
  INSERT INTO public.maker_abonnementen (fan_id, creator_id, status, prijs_cent, periode_einde)
    VALUES ('${A2}','${CM}','actief', 300, now() + interval '20 days');

  INSERT INTO public.partners (id, naam, soort, verificatie_status) VALUES ('${PA}','Hoeve P','producent','geverifieerd');
  INSERT INTO public.partner_leden (partner_id, user_id, rol) VALUES ('${PA}','${P}','eigenaar');
  INSERT INTO public.campagnes (id, partner_id, naam, status, start, einde) VALUES
    ('${CAMP}','${PA}','Herfst','actief', current_date - 1, current_date + 10),
    ('${CONC}','${PA}','Later','concept', current_date + 5, current_date + 30);
  INSERT INTO public.gesponsorde_items (campagne_id, soort, recipe_id) VALUES ('${CAMP}','recept','${OPEN}');
  INSERT INTO public.gesponsorde_items (id, campagne_id, soort, recipe_id) VALUES ('${ITEM_CONC}','${CONC}','recept','${OPEN}');
  `);
  // A stelde voor: gezinsprofiel LID koppelen aan het account van A2 (A2 moet nog aanvaarden).
  await db.exec(`INSERT INTO public.lid_koppelingen (id, lid_id, account_id, voorgesteld_door)
      VALUES ('${KOPPEL}', '${LID}', '${A2}', '${A}')`);
} catch (e) {
  console.error("Opbouw mislukt:", e?.message ?? e);
  process.exit(2);
}

const resultaten = [];
const check = (naam, ok, detail = "") => resultaten.push({ naam, ok, detail });

// ---------- 1–3: inventaris, search_path, rechten ----------
const inv = (
  await db.query(`SELECT replace(p.oid::regprocedure::text, 'public.', '') f,
      pg_get_function_result(p.oid) = 'trigger' trig,
      coalesce(array_to_string(p.proconfig, ','), '') cfg,
      has_function_privilege('anon', p.oid, 'execute') anon,
      has_function_privilege('authenticated', p.oid, 'execute') auth
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef ORDER BY 1`)
).rows;
const gevonden = new Set(inv.map((r) => r.f));
const nieuw = [...gevonden].filter((f) => !(f in INVENTARIS));
const weg = Object.keys(INVENTARIS).filter((f) => !gevonden.has(f));
check(
  `inventaris: ${inv.length} definer-functies, geen onbekende`,
  !nieuw.length,
  nieuw.join(", "),
);
check("inventaris: geen verdwenen functie", !weg.length, weg.join(", "));
for (const r of inv) {
  const soort = INVENTARIS[r.f];
  if (!/search_path=/.test(r.cfg)) check(`${r.f}: vaste search_path`, false, r.cfg || "(geen)");
  if ((soort === "trigger") !== r.trig) check(`${r.f}: soort klopt (trigger?)`, false);
  if (!r.trig && r.anon) check(`${r.f}: anon mag niet uitvoeren`, false);
  if (soort === "dicht" && r.auth) check(`${r.f}: dicht voor authenticated`, false);
}
check(
  "alle definer-functies: vaste search_path",
  inv.every((r) => /search_path=/.test(r.cfg)),
);
check(
  "anon: geen enkele niet-trigger-definer-functie uitvoerbaar",
  inv.filter((r) => !r.trig).every((r) => !r.anon),
);
check(
  "opruim-, credit- en beheerfuncties: dicht voor authenticated",
  inv.filter((r) => INVENTARIS[r.f] === "dicht").every((r) => !r.auth),
);
// Elke "test"-functie heeft minstens één negatief geval.
const metGeval = new Set(GEVALLEN.map((g) => g.f));
const zonder = Object.entries(INVENTARIS)
  .filter(([f, s]) => s === "test" && !metGeval.has(f))
  .map(([f]) => f);
check(
  "elke uitvoerbare definer-functie heeft een negatief geval",
  !zonder.length,
  zonder.join(", "),
);

// ---------- 4–5: aanvallen ----------
const vingerafdruk = async () => {
  const uit = {};
  for (const t of VINGERAFDRUK)
    uit[t] = (
      await db.query(
        `SELECT count(*)::int n, coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '-') h FROM ${t} x`,
      )
    ).rows[0];
  return uit;
};
const voor = await vingerafdruk();

const leeg = (rows) =>
  rows.length === 0 ||
  rows.every((row) =>
    Object.values(row).every(
      (v) =>
        v === null ||
        v === false ||
        v === 0 ||
        v === "" ||
        v === "false" ||
        v === "{}" ||
        v === "[]",
    ),
  );
const lekt = (tekst, extra = []) => [...GEHEIM, ...extra].filter((g) => tekst.includes(g));

let pogingen = 0;
for (const g of GEVALLEN) {
  for (const [wie, id] of Object.entries(ALLE_AANVALLERS)) {
    if (id && g.mag.includes(id)) continue;
    const sql = g.sql.replaceAll("$IK", id ?? "00000000-0000-4000-8000-000000000000");
    pogingen += 1;
    let uitkomst;
    try {
      const rows = await als(db, id, async (t) => (await t.query(sql)).rows);
      uitkomst = { fout: null, rows };
    } catch (e) {
      uitkomst = { fout: String(e?.message ?? e), rows: [] };
    }
    const tekst = uitkomst.fout ?? JSON.stringify(uitkomst.rows);
    const lek = lekt(tekst, g.geheim ?? []);
    const geweigerd = uitkomst.fout !== null || leeg(uitkomst.rows);
    const naam = `${g.f}${g.naam ? ` (${g.naam})` : ""} als ${wie}`;
    if (!geweigerd) check(`${naam}: geweigerd of leeg`, false, tekst.slice(0, 160));
    if (lek.length) check(`${naam}: geen lek`, false, lek.join(", "));
  }
}
const na = await vingerafdruk();
const veranderd = VINGERAFDRUK.filter((t) => voor[t].h !== na[t].h || voor[t].n !== na[t].n);
check(
  `${pogingen} aanvallen (anoniem, ander gezin, partner, maker, gewone gebruiker, lid): niets veranderd in ${VINGERAFDRUK.length} tabellen`,
  !veranderd.length,
  veranderd.join(", "),
);
check(
  `${pogingen} aanvallen: geweigerd of leeg, zonder lek in antwoord of foutmelding`,
  resultaten.every((r) => r.ok),
);

// Controle dat de testopbouw echt iets beschermt (anders bewijst "leeg" niets): de rechthebbenden
// krijgen wél een antwoord.
const positief = [
  [M, `SELECT public.maker_statistiek('${CM}')::text r`, "maker ziet eigen statistiek"],
  [M, `SELECT count(*)::int r FROM public.maker_abonnees('${CM}')`, "maker ziet eigen abonnee"],
  [P, `SELECT public.partner_rol('${PA}') r`, "partner kent eigen rol"],
  [A, `SELECT public.mag_lid_beheren('${LID}')::text r`, "eigenaar mag eigen gezinslid beheren"],
  [A2, `SELECT public.is_actief_gezinslid('${GA}')::text r`, "lid is actief gezinslid"],
  [
    A,
    `SELECT count(*)::int r FROM public.mijn_aanmeldingen() WHERE id = '${SESSIE}'`,
    "A ziet eigen aanmelding",
  ],
  [A, `SELECT public.winkels_gezin_lezen('${GA}')::text r`, "A leest winkels van eigen gezin"],
];
for (const [wie, sql, naam] of positief) {
  let r;
  try {
    r = (await als(db, wie, (t) => t.query(sql))).rows[0]?.r;
  } catch (e) {
    r = `fout: ${e?.message ?? e}`;
  }
  check(
    `positieve controle: ${naam}`,
    r !== null && r !== false && r !== 0 && r !== "false" && !String(r).startsWith("fout"),
    String(r),
  );
}

// Negatieve controle op de controle zelf: een opzettelijk lekkende definer-functie MOET opvallen
// (anders bewijst "geweigerd of leeg" niets). Daarna weer weg.
await db.exec(`CREATE FUNCTION public.e03_lek(_r uuid) RETURNS text LANGUAGE sql SECURITY DEFINER
  SET search_path = public AS $$ SELECT title FROM public.recipes WHERE id = _r $$;
  GRANT EXECUTE ON FUNCTION public.e03_lek(uuid) TO authenticated;`);
{
  const rows = await als(
    db,
    B,
    async (t) => (await t.query(`SELECT public.e03_lek('${PRIVE}') r`)).rows,
  );
  const tekst = JSON.stringify(rows);
  const nieuwInv = (
    await db.query(`SELECT count(*)::int n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prosecdef AND p.proname = 'e03_lek'`)
  ).rows[0].n;
  check(
    "negatieve controle: een lekkende testfunctie wordt herkend (niet leeg, lek, onbekend in inventaris)",
    !leeg(rows) && lekt(tekst).length > 0 && nieuwInv === 1 && !("e03_lek(uuid)" in INVENTARIS),
    tekst,
  );
}
await db.exec("DROP FUNCTION public.e03_lek(uuid);");

// ---------- 6: orakels (gemeten, niet gefaald) ----------
const orakel = [];
for (const [naam, sql] of ORAKELS) {
  let r;
  try {
    r = (await als(db, B, (t) => t.query(sql))).rows[0]?.r;
  } catch (e) {
    r = `fout: ${String(e?.message ?? e).slice(0, 60)}`;
  }
  orakel.push(`${naam} als B → ${r}`);
}

// ---------- uitvoer ----------
for (const r of resultaten)
  console.log(`${r.ok ? "✓" : "✗"} ${r.naam}${r.detail ? ` — ${r.detail}` : ""}`);
console.log("\nOrakels (gemeten, bewust toegelaten; zie BUG-266):");
for (const o of orakel) console.log(`  · ${o}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} controles zoals verwacht (${inv.length} definer-functies, ${pogingen} aanvallen)`,
);
process.exit(mis ? 1 : 0);
