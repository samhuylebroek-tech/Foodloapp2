/**
 * M10-B (DEEL 6, B-01) — Test van voorstel 0033 ("Vind ik leuk") op PGlite uit alle migraties
 * + 0002a + 0008 + 0033. M is maker, V1…V6 gewone gebruikers.
 * Bewijst: alleen je eigen like zetten/wissen; nooit op een niet-openbaar, afgewezen, verwijderd
 * of eigen recept; niemand ziet WIE iets leuk vindt (ook de maker niet); telling alleen als totaal
 * (< 5 = "minder dan 5"); geen telling bij een open melding; account weg = like weg; heen+terug.
 *
 *   PGLITE_DIR=<map> node tests/rls/likes-0033.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const M = "a3300000-0000-4000-8000-00000000000a";
const V = [1, 2, 3, 4, 5, 6].map((i) => `b3300000-0000-4000-8000-00000000000${i}`);
const CM = "d3300000-0000-4000-8000-0000000000d1";
const OPEN = "e3300000-0000-4000-8000-000000000001";
const PRIVE = "e3300000-0000-4000-8000-000000000002";
const AFGEWEZEN = "e3300000-0000-4000-8000-000000000003";
const VAN_V1 = "e3300000-0000-4000-8000-000000000004";

const { db, fouten } = await bouwDatabank({
  extraNaMigraties: [
    lees("0002a_basislijn_recepten_fotos.up.sql"),
    lees("0008_creators_community.up.sql"),
    lees("0033_likes.up.sql"),
  ].join("\n"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
const alle = [M, ...V];
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ${alle.map((u, i) => `('${u}','l${i}@voorbeeld.test')`).join(",")};
  INSERT INTO public.profiles (id, display_name) VALUES ${alle.map((u, i) => `('${u}','L${i}')`).join(",")}
    ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.recipes (id, user_id, title) VALUES
    ('${OPEN}','${M}','Tajine'), ('${PRIVE}','${M}','Geheim'), ('${AFGEWEZEN}','${M}','Afgewezen'),
    ('${VAN_V1}','${V[0]}','Soep van V1');
  INSERT INTO public.creators (id, user_id, handle, naam) VALUES ('${CM}','${M}','chef-m','Chef M');
  INSERT INTO public.recipe_publicaties (recipe_id, creator_id, zichtbaarheid, status, moderatie) VALUES
    ('${OPEN}','${CM}','openbaar','gepubliceerd','goedgekeurd'),
    ('${PRIVE}','${CM}','prive','concept',NULL),
    ('${AFGEWEZEN}','${CM}','openbaar','gepubliceerd','afgewezen');
`);

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({ naam, gemeten, verwacht, ok: gemeten === verwacht });
const lukt = (p) =>
  p.then(
    () => "gelukt",
    () => "geweigerd",
  );
const een = async (wie, sql) => als(db, wie, async (t) => (await t.query(sql)).rows[0]?.n);
const doe = (wie, sql) => lukt(als(db, wie, (t) => t.query(sql)));
const like = (wie, recept) =>
  doe(wie, `INSERT INTO public.recept_likes (recipe_id) VALUES ('${recept}')`);
const telling = (wie, recept = OPEN) =>
  een(wie, `SELECT public.recept_likes_telling('${recept}') n`);
const totaal = async () =>
  (await db.query(`SELECT count(*)::int n FROM public.recept_likes`)).rows[0].n;

// --- telling zonder likes ---
check("telling zonder likes → '0'", await telling(V[0]), "0");

// --- zetten ---
check("V1 vindt een openbaar recept leuk", await like(V[0], OPEN), "gelukt");
check("V1 nog eens: geen dubbele like", await like(V[0], OPEN), "geweigerd");
check("V1 niet op een privé-recept", await like(V[0], PRIVE), "geweigerd");
check("V1 niet op een afgewezen recept", await like(V[0], AFGEWEZEN), "geweigerd");
check("V2 niet op het niet-gepubliceerde recept van V1", await like(V[1], VAN_V1), "geweigerd");
check("M niet op zijn eigen recept", await like(M, OPEN), "geweigerd");
check(
  "V2 zet geen like op naam van V3",
  await doe(
    V[1],
    `INSERT INTO public.recept_likes (recipe_id, user_id) VALUES ('${OPEN}','${V[2]}')`,
  ),
  "geweigerd",
);
check("anon zet geen like", await like(null, OPEN), "geweigerd");
check("na deze pogingen: precies 1 like in de tabel", await totaal(), 1);

// --- niemand ziet wie ---
check(
  "V1 ziet zijn eigen like",
  await een(V[0], `SELECT count(*)::int n FROM public.recept_likes`),
  1,
);
check(
  "V2 ziet de like van V1 niet",
  await een(V[1], `SELECT count(*)::int n FROM public.recept_likes`),
  0,
);
check(
  "de maker ziet geen lijst van wie zijn recept leuk vindt",
  await een(M, `SELECT count(*)::int n FROM public.recept_likes`),
  0,
);
check(
  "anon leest de tabel niet",
  await lukt(als(db, null, (t) => t.query(`SELECT 1 FROM public.recept_likes`))),
  "geweigerd",
);

// --- wijzigen en wissen ---
check(
  "V1 kan zijn like niet 'verhuizen' (geen UPDATE)",
  await doe(V[0], `UPDATE public.recept_likes SET recipe_id = '${AFGEWEZEN}'`),
  "geweigerd",
);
check(
  "V2 wist de like van V1 niet (0 rijen)",
  await een(
    V[1],
    `WITH w AS (DELETE FROM public.recept_likes RETURNING 1) SELECT count(*)::int n FROM w`,
  ),
  0,
);
check("de like van V1 staat er nog", await totaal(), 1);

// --- telling ---
check("1 like → 'minder dan 5'", await telling(V[3]), "minder dan 5");
for (const v of V.slice(1)) await like(v, OPEN);
check("6 likes in de tabel", await totaal(), 6);
check("6 likes → '6' (voor iedereen)", await telling(V[0]), "6");
check("de maker ziet hetzelfde totaal", await telling(M), "6");
check("anon roept de telling niet aan", await lukt(telling(null)), "geweigerd");
check("telling voor een privé-recept → niets", await telling(V[0], PRIVE), null);
check(
  "de telling noemt niemand (geen uuid in het antwoord)",
  /[0-9a-f]{8}-[0-9a-f]{4}-/.test(String(await telling(V[0]))),
  false,
);
check(
  "V1 wist zijn eigen like",
  await een(
    V[0],
    `WITH w AS (DELETE FROM public.recept_likes WHERE recipe_id = '${OPEN}' RETURNING 1) SELECT count(*)::int n FROM w`,
  ),
  1,
);
check("5 likes → '5'", await telling(V[1]), "5");

// --- moderatie: open melding, afgewezen, verwijderd ---
await als(db, V[1], (t) =>
  t.query(
    `INSERT INTO public.content_meldingen (soort, doel_id, reden) VALUES ('recept','${OPEN}','onveilig')`,
  ),
);
check("open melding → geen telling", await telling(V[2]), null);
check(
  "open melding: liken mag nog (de telling blijft verborgen)",
  await like(V[0], OPEN),
  "gelukt",
);
await db.exec(`UPDATE public.content_meldingen SET status = 'behandeld' WHERE doel_id = '${OPEN}'`);
check("melding behandeld → telling terug (6)", await telling(V[2]), "6");
await db.exec(
  `UPDATE public.recipe_publicaties SET moderatie = 'afgewezen' WHERE recipe_id = '${OPEN}'`,
);
check("afgewezen → geen telling", await telling(V[2]), null);
await db.exec(
  `UPDATE public.recipe_publicaties SET moderatie = 'goedgekeurd' WHERE recipe_id = '${OPEN}'`,
);
await db.exec(`UPDATE public.recipes SET deleted_at = now() WHERE id = '${OPEN}'`);
check("verwijderd recept → geen telling", await telling(V[2]), null);
await db.exec(`UPDATE public.recipes SET deleted_at = NULL WHERE id = '${OPEN}'`);

// --- account weg ---
await db.exec(`DELETE FROM auth.users WHERE id = '${V[5]}'`);
check("account van V6 weg → zijn like ook (5 over)", await totaal(), 5);
check("telling volgt (5)", await telling(V[0]), "5");

// --- terugdraaien en opnieuw ---
await db.exec(lees("0033_likes.down.sql"));
check(
  "terugdraaien: tabel en functies weg; recepten en publicaties blijven",
  (
    await db.query(
      `SELECT (to_regclass('public.recept_likes') IS NULL
         AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname IN ('recept_likes_telling','is_eigen_recept'))
         AND (SELECT count(*) FROM public.recipes) = 4
         AND (SELECT count(*) FROM public.recipe_publicaties) = 3)::text n`,
    )
  ).rows[0].n,
  "true",
);
check(
  "opnieuw heen: voorstel loopt nog eens foutloos",
  await lukt(db.exec(lees("0033_likes.up.sql"))),
  "gelukt",
);
check("opnieuw heen: telling '0'", await telling(V[0]), "0");

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} zoals verwacht, ${mis} afwijking(en)`,
);
process.exit(mis ? 1 : 0);
