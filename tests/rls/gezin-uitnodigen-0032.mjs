/**
 * Test van voorstel 0032 (M10-A punt 6): zoek_gebruiker, nodig_gezinslid en accepteer_gezin
 * reproduceerbaar en strenger. PGlite uit alle repo-migraties (supabase + drizzle, waar de huidige
 * definities staan), dan 0032 heen → terug → heen.
 * A is eigenaar (beheerder) van gezin G; B is actief lid; K is een actieve kijker (lijst alleen
 * lezen); U is uitgenodigd; X is een buitenstaander; Y heeft een account maar zit nergens in.
 * H is een tweede gezin van X.
 * M11 (beslissing eigenaar 21 dec 2026): na 0032 mag ENKEL de beheerder van het gezin uitnodigen.
 *
 *   PGLITE_DIR=<map> node tests/rls/gezin-uitnodigen-0032.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const UP = lees("0032_gezin_uitnodigen.up.sql");
const DOWN = lees("0032_gezin_uitnodigen.down.sql");

const A = "a3200000-0000-4000-8000-00000000000a";
const B = "b3200000-0000-4000-8000-00000000000b";
const U = "d3200000-0000-4000-8000-00000000000d";
const X = "c3200000-0000-4000-8000-00000000000c";
const Y = "e3200000-0000-4000-8000-00000000000e";
const K = "e3200000-0000-4000-8000-0000000000aa";
const G = "f3200000-0000-4000-8000-000000000001";
const H = "f3200000-0000-4000-8000-000000000002";

const { db, fouten } = await bouwDatabank();
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
await db.exec(`
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    ('${A}','marie@voorbeeld.test','{"full_name":"Marie Peeters"}'),
    ('${B}','jan@voorbeeld.test','{}'),
    ('${U}','sofie@voorbeeld.test','{}'),
    ('${X}','xavier@voorbeeld.test','{}'),
    ('${Y}','yasmine@voorbeeld.test','{"full_name":"Yasmine Claes"}'),
    ('${K}','oma@voorbeeld.test','{}');
  INSERT INTO public.profiles (id, display_name, handle) VALUES
    ('${A}','Marie','marie'),('${B}','Jan','jan'),('${U}','Sofie','sofie'),
    ('${X}','Xavier','xavier'),('${Y}','yasmine','yas'),('${K}','Oma','oma')
  ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name, handle = EXCLUDED.handle;
  INSERT INTO public.groups (id, owner_id, naam) VALUES ('${G}', '${A}', 'Thuis'), ('${H}', '${X}', 'Elders');
  INSERT INTO public.group_members (group_id, user_id, rol, status) VALUES
    ('${G}','${B}','lid','actief'), ('${G}','${U}','lid','uitgenodigd') ON CONFLICT DO NOTHING;
  INSERT INTO public.group_members (group_id, user_id, rol, status, shopping_edit) VALUES
    ('${G}','${K}','lid','actief', false) ON CONFLICT DO NOTHING;
`);

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({ naam, gemeten, verwacht, ok: gemeten === verwacht });
const fout = (wie, sql) =>
  als(db, wie, (t) => t.query(sql)).then(
    () => "gelukt",
    (e) => `geweigerd: ${String(e?.message ?? e).split("\n")[0]}`,
  );
const begint = async (wie, sql, verwacht) => {
  const r = await fout(wie, sql);
  return r.startsWith(verwacht) ? verwacht : r;
};
const rijen = async (wie, sql) => als(db, wie, async (t) => (await t.query(sql)).rows);
const status = async (g, u) =>
  (
    await db.query(
      `SELECT coalesce((SELECT status FROM public.group_members WHERE group_id = '${g}' AND user_id = '${u}'), 'geen') s`,
    )
  ).rows[0].s;
const reset = () =>
  db.exec(`
    DELETE FROM public.group_members WHERE group_id = '${G}' AND user_id NOT IN ('${A}','${B}','${K}');
    INSERT INTO public.group_members (group_id, user_id, rol, status) VALUES ('${G}','${U}','lid','uitgenodigd');
  `);
const vingerafdruk = async () =>
  JSON.stringify(
    (
      await db.query(`
        SELECT p.proname, p.prosecdef, coalesce(array_to_string(p.proconfig, ','), '') cfg,
               md5(p.prosrc) src,
               coalesce((SELECT string_agg(x::text, ',' ORDER BY x::text) FROM unnest(p.proacl) x), '') acl
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname IN ('zoek_gebruiker','nodig_gezinslid','accepteer_gezin')
         ORDER BY p.proname`)
    ).rows,
  );

/** Het contract dat de app verwacht; draait op de repo-stand én na 0032. */
async function contract(fase, alleenBeheerder = false) {
  await reset();
  // ---------- zoek_gebruiker ----------
  check(
    `${fase}: anon mag niet zoeken`,
    await begint(null, `SELECT * FROM public.zoek_gebruiker('Jan')`, "geweigerd"),
    "geweigerd",
  );
  check(
    `${fase}: 1 teken geeft niets`,
    (await rijen(B, `SELECT * FROM public.zoek_gebruiker('J')`)).length,
    0,
  );
  check(
    `${fase}: zoeken op naam vindt Jan niet als je zelf Jan bent`,
    (await rijen(B, `SELECT * FROM public.zoek_gebruiker('Jan')`)).length,
    0,
  );
  check(
    `${fase}: A vindt Jan op naam`,
    (await rijen(A, `SELECT id::text FROM public.zoek_gebruiker('jan')`)).map((r) => r.id).join(),
    B,
  );
  check(
    `${fase}: A vindt Yasmine op @naam`,
    (await rijen(A, `SELECT id::text FROM public.zoek_gebruiker('@yas')`)).map((r) => r.id).join(),
    Y,
  );
  check(
    `${fase}: naam gelijk aan het begin van het e-mailadres → volledige naam`,
    (await rijen(A, `SELECT display_name FROM public.zoek_gebruiker('yasmine')`))[0]?.display_name,
    "Yasmine Claes",
  );
  check(
    `${fase}: exact e-mailadres vindt het account`,
    (await rijen(A, `SELECT id::text FROM public.zoek_gebruiker('XAVIER@voorbeeld.test')`)).length,
    1,
  );
  check(
    `${fase}: een stuk e-mailadres vindt niets`,
    (await rijen(A, `SELECT id::text FROM public.zoek_gebruiker('voorbeeld.test')`)).length,
    0,
  );
  check(
    `${fase}: resultaat heeft precies id, display_name, handle`,
    Object.keys((await rijen(A, `SELECT * FROM public.zoek_gebruiker('jan')`))[0] ?? {}).join(),
    "id,display_name,handle",
  );

  // ---------- nodig_gezinslid ----------
  check(
    `${fase}: anon kan niet uitnodigen`,
    await begint(null, `SELECT public.nodig_gezinslid('${G}','${Y}')`, "geweigerd"),
    "geweigerd",
  );
  check(
    `${fase}: buitenstaander X kan niet uitnodigen in G`,
    await begint(X, `SELECT public.nodig_gezinslid('${G}','${Y}')`, "geweigerd"),
    "geweigerd",
  );
  check(
    `${fase}: uitgenodigde U (nog niet actief) kan niet uitnodigen`,
    await begint(U, `SELECT public.nodig_gezinslid('${G}','${Y}')`, "geweigerd"),
    "geweigerd",
  );
  check(
    `${fase}: jezelf uitnodigen kan niet`,
    await begint(A, `SELECT public.nodig_gezinslid('${G}','${A}')`, "geweigerd"),
    "geweigerd",
  );
  check(
    `${fase}: onbestaande gebruiker kan niet`,
    await begint(
      A,
      `SELECT public.nodig_gezinslid('${G}','00000000-0000-4000-8000-000000000099')`,
      "geweigerd",
    ),
    "geweigerd",
  );
  if (alleenBeheerder) {
    // M11: alleen de beheerder. Gewoon lid, kijker en buitenstaander krijgen een nette weigering.
    check(
      `${fase}: gewoon actief lid B kan NIET uitnodigen (alleen de beheerder)`,
      await begint(
        B,
        `SELECT public.nodig_gezinslid('${G}','${Y}')`,
        "geweigerd: alleen de beheerder van het gezin kan uitnodigen",
      ),
      "geweigerd: alleen de beheerder van het gezin kan uitnodigen",
    );
    check(
      `${fase}: kijker K kan NIET uitnodigen`,
      await begint(
        K,
        `SELECT public.nodig_gezinslid('${G}','${Y}')`,
        "geweigerd: alleen de beheerder van het gezin kan uitnodigen",
      ),
      "geweigerd: alleen de beheerder van het gezin kan uitnodigen",
    );
    check(
      `${fase}: buitenstaander X krijgt "geen lid van dit gezin" (geen info over wie beheerder is)`,
      await begint(
        X,
        `SELECT public.nodig_gezinslid('${G}','${Y}')`,
        "geweigerd: geen lid van dit gezin",
      ),
      "geweigerd: geen lid van dit gezin",
    );
    check(`${fase}: na de weigeringen is Y nergens uitgenodigd`, await status(G, Y), "geen");
    check(
      `${fase}: beheerder A nodigt Y uit`,
      await fout(A, `SELECT public.nodig_gezinslid('${G}','${Y}')`),
      "gelukt",
    );
  } else
    check(
      `${fase}: actief lid B nodigt Y uit`,
      await fout(B, `SELECT public.nodig_gezinslid('${G}','${Y}')`),
      "gelukt",
    );
  check(`${fase}: Y staat op 'uitgenodigd'`, await status(G, Y), "uitgenodigd");
  check(
    `${fase}: Y heeft rol 'lid'`,
    (
      await db.query(
        `SELECT rol FROM public.group_members WHERE group_id='${G}' AND user_id='${Y}'`,
      )
    ).rows[0]?.rol,
    "lid",
  );
  const dubbel = await fout(A, `SELECT public.nodig_gezinslid('${G}','${Y}')`);
  check(
    `${fase}: dubbele uitnodiging → melding bevat "al uitgenodigd" (app: "bestaat")`,
    dubbel.includes("al uitgenodigd"),
    true,
  );
  check(
    `${fase}: een bestaand lid opnieuw uitnodigen → "al uitgenodigd"`,
    (await fout(A, `SELECT public.nodig_gezinslid('${G}','${B}')`)).includes("al uitgenodigd"),
    true,
  );

  // ---------- accepteer_gezin ----------
  check(
    `${fase}: anon kan niet aanvaarden`,
    await begint(null, `SELECT public.accepteer_gezin('${G}')`, "geweigerd"),
    "geweigerd",
  );
  check(
    `${fase}: X (niet uitgenodigd) kan G niet aanvaarden`,
    await begint(X, `SELECT public.accepteer_gezin('${G}')`, "geweigerd"),
    "geweigerd",
  );
  check(`${fase}: X blijft buiten G`, await status(G, X), "geen");
  check(
    `${fase}: U kan het gezin van X niet aanvaarden`,
    await begint(U, `SELECT public.accepteer_gezin('${H}')`, "geweigerd"),
    "geweigerd",
  );
  check(`${fase}: U aanvaardt G`, await fout(U, `SELECT public.accepteer_gezin('${G}')`), "gelukt");
  check(`${fase}: U is actief`, await status(G, U), "actief");
  check(
    `${fase}: tweemaal aanvaarden → "uitnodiging niet gevonden"`,
    (await fout(U, `SELECT public.accepteer_gezin('${G}')`)).includes("uitnodiging niet gevonden"),
    true,
  );
  check(
    `${fase}: B (al actief) kan niets aanvaarden`,
    await begint(B, `SELECT public.accepteer_gezin('${G}')`, "geweigerd"),
    "geweigerd",
  );
  if (alleenBeheerder) {
    check(
      `${fase}: nu actief, maar gewoon lid: U kan X niet uitnodigen`,
      await begint(
        U,
        `SELECT public.nodig_gezinslid('${G}','${X}')`,
        "geweigerd: alleen de beheerder van het gezin kan uitnodigen",
      ),
      "geweigerd: alleen de beheerder van het gezin kan uitnodigen",
    );
    check(
      `${fase}: beheerder A nodigt X uit`,
      await fout(A, `SELECT public.nodig_gezinslid('${G}','${X}')`),
      "gelukt",
    );
  } else
    check(
      `${fase}: nu actief, nodigt U zelf iemand uit (X)`,
      await fout(U, `SELECT public.nodig_gezinslid('${G}','${X}')`),
      "gelukt",
    );
  check(
    `${fase}: weigeren = eigen rij verwijderen (zoals de app)`,
    (
      await rijen(
        X,
        `DELETE FROM public.group_members WHERE group_id='${G}' AND user_id='${X}' AND status='uitgenodigd' RETURNING 1`,
      )
    ).length,
    1,
  );
}

const repo = await vingerafdruk();
await contract("repo (drizzle)");

// ---------- 0032 heen ----------
await db.exec(UP);
await contract("na 0032", true);
const na = (
  await db.query(`
    SELECT p.proname, p.prosecdef, coalesce(array_to_string(p.proconfig, ','), '') cfg
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN ('zoek_gebruiker','nodig_gezinslid','accepteer_gezin')
     ORDER BY p.proname`)
).rows;
check(
  "na 0032: alle drie SECURITY DEFINER",
  na.every((r) => r.prosecdef),
  true,
);
check(
  "na 0032: alle drie met een vaste, lege search_path",
  na.map((r) => r.cfg).join("|"),
  'search_path=""|search_path=""|search_path=""',
);
check("na 0032: precies drie functies (geen overloads erbij)", na.length, 3);

await reset();
check(
  "na 0032: NULL als gezin → geweigerd",
  await begint(B, `SELECT public.nodig_gezinslid(NULL,'${Y}')`, "geweigerd: ongeldige uitnodiging"),
  "geweigerd: ongeldige uitnodiging",
);
check(
  "na 0032: NULL als gebruiker → geweigerd",
  await begint(B, `SELECT public.nodig_gezinslid('${G}',NULL)`, "geweigerd: ongeldige uitnodiging"),
  "geweigerd: ongeldige uitnodiging",
);
check(
  "na 0032: NULL bij aanvaarden → niet gevonden",
  (await fout(U, `SELECT public.accepteer_gezin(NULL)`)).includes("uitnodiging niet gevonden"),
  true,
);
check(
  "na 0032: zoekterm NULL → niets",
  (await rijen(A, `SELECT * FROM public.zoek_gebruiker(NULL)`)).length,
  0,
);
check(
  "na 0032: zoekterm van 101 tekens → niets",
  (await rijen(A, `SELECT * FROM public.zoek_gebruiker('${"j".repeat(101)}')`)).length,
  0,
);
check(
  "na 0032: zoekterm van 100 tekens werkt nog (geen fout)",
  Array.isArray(await rijen(A, `SELECT * FROM public.zoek_gebruiker('${"j".repeat(100)}')`)),
  true,
);

// Limiet: 20 openstaande uitnodigingen per gezin (U telt al mee als 1).
const extra = Array.from(
  { length: 20 },
  (_, i) => `e32000aa-0000-4000-8000-${String(i).padStart(12, "0")}`,
);
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ${extra.map((id, i) => `('${id}','extra${i}@voorbeeld.test')`).join(",")};
  INSERT INTO public.profiles (id, display_name) VALUES ${extra.map((id, i) => `('${id}','Extra ${i}')`).join(",")}
  ON CONFLICT (id) DO NOTHING;
`);
let gelukt = 0;
for (const id of extra.slice(0, 19))
  if ((await fout(A, `SELECT public.nodig_gezinslid('${G}','${id}')`)) === "gelukt") gelukt++;
check("na 0032: 19 extra uitnodigingen lukken (samen 20 open)", gelukt, 19);
check(
  "na 0032: de 21e open uitnodiging wordt geweigerd",
  (await fout(A, `SELECT public.nodig_gezinslid('${G}','${extra[19]}')`)).includes(
    "te veel openstaande uitnodigingen",
  ),
  true,
);
check(
  "na 0032: aanvaarden telt niet meer als open → er kan er weer één bij",
  await fout(U, `SELECT public.accepteer_gezin('${G}')`),
  "gelukt",
);
check(
  "na 0032: … en nu lukt de 20e extra",
  await fout(A, `SELECT public.nodig_gezinslid('${G}','${extra[19]}')`),
  "gelukt",
);

// Schaduwobject: een tabel "profiles" in een ander schema mag de functie niet misleiden.
await db.exec(`CREATE SCHEMA IF NOT EXISTS schaduw; CREATE TABLE schaduw.profiles (id uuid, display_name text, handle text);
  INSERT INTO schaduw.profiles VALUES ('00000000-0000-4000-8000-000000000098','Nep','nep');`);
check(
  "na 0032: een schaduwtabel in een ander schema telt niet (onbekend id blijft onbekend)",
  await als(db, A, async (t) => {
    await t.exec("SET LOCAL search_path = schaduw, public");
    await t.query(`SELECT public.nodig_gezinslid('${G}','00000000-0000-4000-8000-000000000098')`);
  }).then(
    () => "gelukt",
    (e) => String(e?.message ?? e).split("\n")[0],
  ),
  "gebruiker niet gevonden",
);
await db.exec(`DROP SCHEMA schaduw CASCADE;`);

// ---------- terug en opnieuw heen ----------
await db.exec(DOWN);
check(
  "terugdraaien: functies exact zoals in de repo (tekst, search_path, rechten)",
  await vingerafdruk(),
  repo,
);
await contract("na terugdraaien");
await db.exec(UP);
await contract("opnieuw heen", true);

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} zoals verwacht, ${mis} afwijking(en)`,
);
process.exit(mis ? 1 : 0);
