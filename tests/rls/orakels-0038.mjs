/**
 * M11 werkpunt 8 — voorstel 0038_orakels_dicht (BUG-266), op PGlite (nooit op productie/staging).
 *
 * Bewijst:
 * 1. Vóór 0038 lekken de orakels (B leert iets over A als hij beide uuid's kent) en vindt
 *    zoek_gebruiker iedereen op 2 letters van de naam — de uitgangssituatie is echt.
 * 2. Na 0038 antwoordt elk orakel aan een buitenstaander "onwaar"/NULL, ook met geldige uuid's;
 *    over jezelf, als beheerder en als server blijft het antwoord exact hetzelfde.
 * 3. Wat elke rol (A, lid A2, ander gezin B, maker M, partner P, gewone U, anoniem) in 20 tabellen
 *    ziet, is vóór en na 0038 identiek: geen enkele policy verandert van gedrag.
 * 4. Functies die de orakels bij naam aanroepen (nodig_gezinslid …) werken nog en weigeren nog.
 * 5. Omhullingen: SECURITY INVOKER, lege search_path, niet voor PUBLIC/anon; foodlo_intern niet
 *    voor anon.
 * 6. zoek_gebruiker: alleen volledig e-mailadres of exacte @naam, max. 1, nooit jezelf, rem 30/uur.
 * 7. Terugdraaien zet elke functiedefinitie en elk recht exact terug; heen+terug+heen; de .down
 *    weigert als 0038 niet staat (raakt de echte functies niet).
 *
 *   PGLITE_DIR=<map> node tests/rls/orakels-0038.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
// Zelfde reeks als definer-negatief-e03.mjs (zonder 0001, BUG-265), plus 0037 (rem) en dan 0038.
const e03 = readFileSync(path.join(HIER, "definer-negatief-e03.mjs"), "utf8");
const VOORSTELLEN = [...e03.matchAll(/^ {2}"(\d{4}[a-z]?_[a-z_]+)",$/gm)].map((m) => m[1]);
const UP = lees("0038_orakels_dicht.up.sql");
const DOWN = lees("0038_orakels_dicht.down.sql");

const A = "e0380000-0000-4000-8000-00000000000a";
const A2 = "e0380000-0000-4000-8000-0000000000a2";
const B = "e0380000-0000-4000-8000-00000000000b";
const P = "e0380000-0000-4000-8000-00000000000c";
const M = "e0380000-0000-4000-8000-00000000000d";
const U = "e0380000-0000-4000-8000-00000000000e";
const X = "e11454f4-8b82-4b7a-81a4-4c161b3b222d"; // beheerder (drizzle 0008: alleen deze uuid mag)
const GA = "e0381000-0000-4000-8000-0000000000a0";
const GB = "e0381000-0000-4000-8000-0000000000b0";
const PA = "e0382000-0000-4000-8000-000000000001";
const CAMP = "e0382000-0000-4000-8000-000000000002";
const CONC = "e0382000-0000-4000-8000-000000000003";
const CM = "e0383000-0000-4000-8000-000000000001";
const PRIVE = "e0384000-0000-4000-8000-000000000001";
const OPEN = "e0384000-0000-4000-8000-000000000002";
const LIJST = "e0385000-0000-4000-8000-000000000001";

const { db, fouten } = await bouwDatabank({
  extraNaMigraties: [...VOORSTELLEN.map((n) => lees(`${n}.up.sql`)), lees("0037_rem.up.sql")].join(
    "\n",
  ),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
try {
  await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${A}','anna@voorbeeld.test'),('${A2}','a2@voorbeeld.test'),
    ('${B}','bert@voorbeeld.test'),('${P}','p@voorbeeld.test'),('${M}','m@voorbeeld.test'),
    ('${U}','u@voorbeeld.test'),('${X}','x@voorbeeld.test');
  INSERT INTO public.profiles (id, display_name, handle) VALUES ('${A}','Anna',NULL),('${A2}','Annelies',NULL),
    ('${B}','Bert',NULL),('${P}','Piet',NULL),('${M}','Mo','chef-mo'),('${U}','Ursula',NULL),('${X}','Xavier',NULL)
    ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name, handle = EXCLUDED.handle;
  INSERT INTO public.admin_users (user_id, role) VALUES ('${X}','super_admin');
  INSERT INTO public.groups (id, owner_id, naam, token) VALUES ('${GA}','${A}','Gezin A','tokengezina0380000000000'),
    ('${GB}','${B}','Gezin B','tokengezinb0380000000000');
  INSERT INTO public.group_members (group_id, user_id, rol, status, shopping_edit) VALUES
    ('${GA}','${A2}','lid','actief', true) ON CONFLICT DO NOTHING;
  INSERT INTO public.shares (owner_id, member_id, token, status) VALUES ('${A}','${A2}','deeltoken0380000000000000000000','accepted');
  INSERT INTO public.recipes (id, user_id, title) VALUES ('${PRIVE}','${A}','Oma''s geheim'),('${OPEN}','${M}','Tajine');
  INSERT INTO public.shopping_lists (id, user_id, name, group_id) VALUES ('${LIJST}','${A}','Gezinslijst','${GA}');
  INSERT INTO public.shopping_items (user_id, list_id, name) VALUES ('${A}','${LIJST}','pindakaas');
  INSERT INTO public.meal_plan (user_id, recipe_id, plan_date) VALUES ('${A}','${PRIVE}', current_date);
  INSERT INTO public.creators (id, user_id, handle, naam) VALUES ('${CM}','${M}','chef-mo','Chef Mo');
  INSERT INTO public.recipe_publicaties (recipe_id, creator_id, zichtbaarheid, status, moderatie)
    VALUES ('${OPEN}','${CM}','openbaar','gepubliceerd','goedgekeurd');
  INSERT INTO public.partners (id, naam, soort, verificatie_status) VALUES ('${PA}','Hoeve P','producent','geverifieerd');
  INSERT INTO public.partner_leden (partner_id, user_id, rol) VALUES ('${PA}','${P}','eigenaar');
  INSERT INTO public.campagnes (id, partner_id, naam, status, start, einde) VALUES
    ('${CAMP}','${PA}','Herfst','actief', current_date - 1, current_date + 10),
    ('${CONC}','${PA}','Later','concept', current_date + 5, current_date + 30);
  INSERT INTO public.gesponsorde_items (campagne_id, soort, recipe_id) VALUES ('${CAMP}','recept','${OPEN}');
  `);
} catch (e) {
  console.error("Opbouw mislukt:", e?.message ?? e);
  process.exit(2);
}

const resultaten = [];
const check = (naam, ok, detail = "") => resultaten.push({ naam, ok, detail });
const een = async (wie, sql) => {
  try {
    const rows =
      wie === "server"
        ? (await db.query(sql)).rows
        : await als(db, wie, async (t) => (await t.query(sql)).rows);
    return rows[0]?.r ?? null;
  } catch (e) {
    return `fout: ${String(e?.message ?? e).slice(0, 80)}`;
  }
};

const ORAKELS = [
  ["in_groep(A,GA)", `SELECT public.in_groep('${A}','${GA}')::text r`],
  ["samen_in_groep(A,A2)", `SELECT public.samen_in_groep('${A}','${A2}')::text r`],
  ["groep_recht(A,A2)", `SELECT public.groep_recht('${A}','${A2}','recipes_view')::text r`],
  ["has_share(A,A2)", `SELECT public.has_share('${A}','${A2}','recipes_view')::text r`],
  ["is_actieve_gebruiker(A)", `SELECT public.is_actieve_gebruiker('${A}')::text r`],
  ["is_admin(X)", `SELECT public.is_admin('${X}')::text r`],
  ["has_admin_role(X)", `SELECT public.has_admin_role('${X}','super_admin')::text r`],
  ["is_gezinslijst(LIJST)", `SELECT public.is_gezinslijst('${LIJST}')::text r`],
  ["campagne_is_concept(CONC)", `SELECT public.campagne_is_concept('${CONC}')::text r`],
  ["campagne_loopt(CAMP)", `SELECT public.campagne_loopt('${CAMP}')::text r`],
  ["campagne_partner(CAMP)", `SELECT public.campagne_partner('${CAMP}')::text r`],
];
const orakels = async (wie) => {
  const uit = {};
  for (const [n, sql] of ORAKELS) uit[n] = await een(wie, sql);
  return uit;
};

// Wat elke rol ziet: aantal + hash van alle zichtbare rijen per tabel.
const TABELLEN = [
  "recipes",
  "profiles",
  "groups",
  "group_members",
  "shares",
  "shopping_lists",
  "shopping_items",
  "meal_plan",
  "creators",
  "recipe_publicaties",
  "partners",
  "partner_leden",
  "campagnes",
  "gesponsorde_items",
  "admin_users",
  "huishouden_leden",
  "persoonlijke_voeding",
  "stores",
  "collections",
  "pantry_items",
];
const ROLLEN = { A, A2, B, M, P, U, X, anoniem: null };
const zicht = async () => {
  const uit = {};
  for (const [rol, id] of Object.entries(ROLLEN))
    for (const t of TABELLEN) {
      const sql = `SELECT count(*)::int n, coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '-') h FROM public.${t} x`;
      let r;
      try {
        r = await als(db, id, async (tx) => (await tx.query(sql)).rows[0]);
        r = `${r.n}:${r.h}`;
      } catch (e) {
        r = `fout: ${String(e?.message ?? e).slice(0, 60)}`;
      }
      uit[`${rol}/${t}`] = r;
    }
  return uit;
};
const FUNCTIES = [
  ...ORAKELS.map(([, s]) => /public\.([a-z_]+)\(/.exec(s)[1]),
  "zoek_gebruiker",
  "nodig_gezinslid",
];
const definities = async () =>
  (
    await db.query(
      `SELECT p.oid::regprocedure::text sig, pg_get_functiondef(p.oid) d, p.proacl::text acl
         FROM pg_proc p WHERE p.proname = ANY($1) ORDER BY 1`,
      [FUNCTIES],
    )
  ).rows;
const zoek = (wie, term) =>
  als(db, wie, async (t) =>
    (await t.query(`SELECT id FROM public.zoek_gebruiker($1)`, [term])).rows.map((r) => r.id),
  ).catch((e) => `fout: ${e?.message ?? e}`);
const uitnodigen = (wie, groep, doel) =>
  als(db, wie, async (t) => {
    const r = (await t.query(`SELECT public.nodig_gezinslid($1, $2)::text r`, [groep, doel]))
      .rows[0].r;
    throw Object.assign(new Error("terugrol"), { r });
  }).catch((e) => (e?.r !== undefined ? `ok:${e.r}` : `fout: ${e?.message ?? e}`));

// ---------- 1: vóór 0038 ----------
const voorB = await orakels(B);
const voorA = await orakels(A);
const voorA2 = await orakels(A2);
const voorServer = await orakels("server");
const zichtVoor = await zicht();
const defsVoor = await definities();
check(
  "vóór 0038: B leert iets over A via de orakels (het lek is echt)",
  voorB["in_groep(A,GA)"] === "true" &&
    voorB["samen_in_groep(A,A2)"] === "true" &&
    voorB["has_share(A,A2)"] === "true",
  JSON.stringify(voorB),
);
check("vóór 0038: zoek_gebruiker vindt 2 mensen op 'ann'", (await zoek(B, "ann")).length === 2);

// ---------- 2: na 0038 ----------
const heen = async (label) => {
  await db.exec(UP);
  const naB = await orakels(B);
  const naU = await orakels(U);
  const lek = [...Object.entries(naB), ...Object.entries(naU)].filter(
    ([, v]) => v !== "false" && v !== null,
  );
  check(
    `${label}: buitenstaanders (B, U) krijgen van elk orakel onwaar/NULL`,
    !lek.length,
    JSON.stringify(lek),
  );
  const naA = await orakels(A);
  const naA2 = await orakels(A2);
  const eigen = [
    ["in_groep(A,GA)", naA, voorA],
    ["samen_in_groep(A,A2)", naA, voorA],
    ["groep_recht(A,A2)", naA, voorA],
    ["has_share(A,A2)", naA, voorA],
    ["is_actieve_gebruiker(A)", naA, voorA],
    ["samen_in_groep(A,A2)", naA2, voorA2],
    ["has_share(A,A2)", naA2, voorA2],
    ["groep_recht(A,A2)", naA2, voorA2],
  ].filter(([n, na, voor]) => na[n] !== voor[n]);
  check(
    `${label}: over jezelf blijft elk antwoord gelijk (A, A2)`,
    !eigen.length,
    JSON.stringify(eigen.map((e) => e[0])),
  );
  check(`${label}: A krijgt 'true' voor eigen gezin`, naA["in_groep(A,GA)"] === "true");
  const naX = await orakels(X);
  check(
    `${label}: beheerder krijgt dezelfde antwoorden als de server`,
    JSON.stringify(naX) === JSON.stringify(voorServer),
    JSON.stringify(naX),
  );
  const naServer = await orakels("server");
  check(
    `${label}: server (postgres/service_role) krijgt exact hetzelfde als vóór`,
    JSON.stringify(naServer) === JSON.stringify(voorServer),
  );
  const naAnon = await orakels(null);
  check(
    `${label}: anoniem kan geen enkel orakel uitvoeren`,
    Object.values(naAnon).every((v) => String(v).startsWith("fout: permission denied")),
    JSON.stringify(naAnon),
  );
  const zichtNa = await zicht();
  const anders = Object.keys(zichtVoor).filter((k) => zichtVoor[k] !== zichtNa[k]);
  check(
    `${label}: wat ${Object.keys(ROLLEN).length} rollen in ${TABELLEN.length} tabellen zien is identiek (policies onveranderd)`,
    !anders.length,
    anders.slice(0, 5).join(", "),
  );
  check(
    `${label}: de test ziet echt verschil tussen rollen (B ziet het privérecept van A niet, A wel)`,
    zichtNa["A/recipes"] !== zichtNa["B/recipes"] &&
      zichtNa["A/shopping_items"] !== zichtNa["B/shopping_items"],
  );
  // Functies die de orakels bij naam aanroepen (current_user = eigenaar) werken nog.
  check(
    `${label}: nodig_gezinslid door A (eigen gezin) lukt nog`,
    String(await uitnodigen(A, GA, U)).startsWith("ok:"),
  );
  check(
    `${label}: nodig_gezinslid door B in gezin A blijft geweigerd`,
    /geen lid van dit gezin/.test(String(await uitnodigen(B, GA, U))),
  );
  // Omhullingen en schema.
  const omh = (
    await db.query(
      `SELECT p.proname, p.prosecdef, p.proconfig, p.proacl::text acl
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = ANY($1)`,
      [FUNCTIES.slice(0, ORAKELS.length)],
    )
  ).rows;
  check(`${label}: 11 omhullingen in public`, omh.length === ORAKELS.length, String(omh.length));
  check(
    `${label}: omhullingen zijn SECURITY INVOKER met lege search_path, niet voor PUBLIC/anon`,
    omh.every(
      (o) =>
        !o.prosecdef &&
        JSON.stringify(o.proconfig) === JSON.stringify(['search_path=""']) &&
        !/(^|[{,])=X/.test(o.acl) &&
        !/anon=/.test(o.acl),
    ),
    JSON.stringify(omh.filter((o) => o.prosecdef || /anon=/.test(o.acl))),
  );
  const schema = (
    await db.query(`SELECT has_schema_privilege('anon','foodlo_intern','USAGE') a,
      has_schema_privilege('authenticated','foodlo_intern','USAGE') b,
      (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'foodlo_intern' AND p.prosecdef) d`)
  ).rows[0];
  check(
    `${label}: foodlo_intern: geen USAGE voor anon; 11 definer-originelen`,
    !schema.a && schema.b && schema.d === 11,
    JSON.stringify(schema),
  );
  // zoek_gebruiker
  const z = {
    deelNaam: await zoek(B, "ann"),
    tweeLetters: await zoek(B, "an"),
    email: await zoek(B, "anna@voorbeeld.test"),
    emailHoofdletters: await zoek(B, "  ANNA@Voorbeeld.TEST "),
    halfEmail: await zoek(B, "anna@voorbeeld"),
    domein: await zoek(B, "@voorbeeld.test"),
    wildcard: await zoek(B, "%@%.%"),
    handle: await zoek(B, "@chef-mo"),
    deelHandle: await zoek(B, "@chef"),
    zelf: await zoek(A, "anna@voorbeeld.test"),
    anoniem: await zoek(null, "anna@voorbeeld.test"),
  };
  check(
    `${label}: zoek_gebruiker op een deel van de naam of 2 letters → niets`,
    z.deelNaam.length === 0 && z.tweeLetters.length === 0,
  );
  check(
    `${label}: zoek_gebruiker op volledig e-mailadres (ook hoofdletters/spaties) → precies 1`,
    z.email.length === 1 && z.email[0] === A && z.emailHoofdletters.length === 1,
  );
  check(
    `${label}: half e-mailadres, domein of jokertekens → niets`,
    z.halfEmail.length === 0 && z.domein.length === 0 && z.wildcard.length === 0,
    JSON.stringify([z.halfEmail, z.domein, z.wildcard]),
  );
  check(
    `${label}: exacte @naam → 1, deel van @naam → niets`,
    z.handle.length === 1 && z.handle[0] === M && z.deelHandle.length === 0,
  );
  check(
    `${label}: nooit jezelf; anoniem geweigerd`,
    z.zelf.length === 0 && String(z.anoniem).includes("permission denied"),
  );
  // Rem: U zoekt 30 keer (binnen de rem), de 31e geeft niets meer, ook voor een geldig adres.
  await db.exec("DELETE FROM public.rem_tellers");
  let gevonden = 0;
  for (let i = 0; i < 30; i += 1) gevonden += (await zoek(U, "anna@voorbeeld.test")).length;
  const na30 = await zoek(U, "anna@voorbeeld.test");
  check(
    `${label}: rem: 30 zoekopdrachten per uur, de 31e geeft niets`,
    gevonden === 30 && na30.length === 0,
    `${gevonden}/${na30.length}`,
  );
  const sleutels = (await db.query("SELECT sleutel FROM public.rem_tellers")).rows.map(
    (r) => r.sleutel,
  );
  check(
    `${label}: rem-sleutel bevat geen gebruikers-id`,
    sleutels.length > 0 && sleutels.every((s) => !s.includes(U) && s.startsWith("zoek_gebruiker:")),
  );
};

const terug = async (label) => {
  await db.exec(DOWN);
  const defsNa = await definities();
  const anders = defsVoor.filter((d, i) => JSON.stringify(d) !== JSON.stringify(defsNa[i]));
  check(
    `${label}: elke definitie en elk recht exact terug (${defsVoor.length} functies)`,
    !anders.length && defsNa.length === defsVoor.length,
    anders.map((a) => a.sig).join(", "),
  );
  const schema = (await db.query(`SELECT to_regnamespace('foodlo_intern') IS NULL weg`)).rows[0]
    .weg;
  check(`${label}: schema foodlo_intern is weg`, schema);
  const zichtNa = await zicht();
  check(
    `${label}: zichtbaarheid per rol identiek`,
    Object.keys(zichtVoor).every((k) => zichtVoor[k] === zichtNa[k]),
  );
  check(
    `${label}: orakel-gedrag van vóór 0038 is terug`,
    JSON.stringify(await orakels(B)) === JSON.stringify(voorB),
  );
};

await heen("heen");
await terug("terug");
// De .down nog eens: moet weigeren en niets raken.
let weigert = false;
try {
  await db.exec(DOWN);
} catch (e) {
  weigert = /0038 staat niet/.test(String(e?.message ?? e));
}
await db.exec("ROLLBACK").catch(() => {});
check(
  "dubbele .down weigert en laat de echte functies staan",
  weigert && JSON.stringify(await definities()) === JSON.stringify(defsVoor),
);
await heen("opnieuw heen");

for (const r of resultaten)
  console.log(`${r.ok ? "✓" : "✗"} ${r.naam}${r.detail && !r.ok ? ` — ${r.detail}` : ""}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(`\n${resultaten.length - mis}/${resultaten.length} controles zoals verwacht`);
process.exit(mis ? 1 : 0);
