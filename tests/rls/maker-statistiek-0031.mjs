/**
 * M9 E-01 — Test van voorstel 0031 (makerprofiel: foto's en sociale links; statistieken voor de
 * maker zelf) op PGlite uit alle migraties + 0002a + 0008 (+ 0015 voor "gekookt").
 * M is maker, V1…V6 zijn gewone gebruikers, X is een buitenstaander die ook maker is.
 *
 *   PGLITE_DIR=<map> node tests/rls/maker-statistiek-0031.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const M = "a3100000-0000-4000-8000-00000000000a";
const X = "a3100000-0000-4000-8000-00000000000c";
const V = [1, 2, 3, 4, 5, 6].map((i) => `b3100000-0000-4000-8000-00000000000${i}`);
const CM = "d3100000-0000-4000-8000-0000000000d1";
const CX = "d3100000-0000-4000-8000-0000000000d2";
const OPEN = "e3100000-0000-4000-8000-000000000001";
const PRIVE = "e3100000-0000-4000-8000-000000000002";

const { db, fouten } = await bouwDatabank({
  extraNaMigraties: [
    lees("0002a_basislijn_recepten_fotos.up.sql"),
    lees("0008_creators_community.up.sql"),
    lees("0015_kookmomenten.up.sql"),
    lees("0031_maker_profiel_statistiek.up.sql"),
  ].join("\n"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
const alle = [M, X, ...V];
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ${alle.map((u, i) => `('${u}','u${i}@voorbeeld.test')`).join(",")};
  INSERT INTO public.profiles (id, display_name) VALUES ${alle.map((u, i) => `('${u}','U${i}')`).join(",")}
    ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.recipes (id, user_id, title) VALUES ('${OPEN}','${M}','Tajine'),('${PRIVE}','${M}','Geheim');
  INSERT INTO public.creators (id, user_id, handle, naam) VALUES
    ('${CM}','${M}','chef-m','Chef M'), ('${CX}','${X}','chef-x','Chef X');
  INSERT INTO public.recipe_publicaties (recipe_id, creator_id, zichtbaarheid, status, moderatie) VALUES
    ('${OPEN}','${CM}','openbaar','gepubliceerd','goedgekeurd');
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
const stat = async (wie, creator = CM) =>
  een(wie, `SELECT public.maker_statistiek('${creator}')::text n`);
const veld = async (wie, sleutel) =>
  een(wie, `SELECT (public.maker_statistiek('${CM}')->'${sleutel}')::text n`);

// --- sociale links ---
check(
  "M bewaart twee https-links",
  await doe(
    M,
    `UPDATE public.creators SET social_links = '[{"platform":"Instagram","url":"https://instagram.com/chef.m"},{"url":"https://chef-m.be/recepten"}]' WHERE id = '${CM}'`,
  ),
  "gelukt",
);
for (const [soort, url] of [
  ["http (niet beveiligd)", "http://chef-m.be"],
  ["javascript:", "javascript:alert(1)"],
  ["gebruikersnaam in de link", "https://user:pw@chef-m.be"],
  ["geen domein", "https://localhost"],
  ["spatie/tag", "https://chef-m.be/<script>"],
])
  check(
    `link geweigerd: ${soort}`,
    await doe(
      M,
      `UPDATE public.creators SET social_links = '[{"url":${JSON.stringify(url)}}]'::jsonb WHERE id = '${CM}'`,
    ),
    "geweigerd",
  );
check(
  "hoogstens 5 links",
  await doe(
    M,
    `UPDATE public.creators SET social_links = '${JSON.stringify(
      Array.from({ length: 6 }, (_, i) => ({ url: `https://a${i}.be` })),
    )}' WHERE id = '${CM}'`,
  ),
  "geweigerd",
);
check(
  "X past de links van M niet aan",
  await een(
    X,
    `WITH u AS (UPDATE public.creators SET social_links = '[]' WHERE id = '${CM}' RETURNING 1) SELECT count(*)::int n FROM u`,
  ),
  0,
);

// --- foto's ---
const pad = (u) => `${u}/f3100000-0000-4000-8000-000000000001.jpg`;
check(
  "M zet een foto uit zijn eigen map",
  await doe(M, `UPDATE public.creators SET avatar_url = '${pad(M)}' WHERE id = '${CM}'`),
  "gelukt",
);
check(
  "M zet geen foto uit de map van X",
  await doe(M, `UPDATE public.creators SET omslag_url = '${pad(X)}' WHERE id = '${CM}'`),
  "geweigerd",
);
check(
  "M zet geen externe link als foto",
  await doe(
    M,
    `UPDATE public.creators SET avatar_url = 'https://tracker.example/p.jpg' WHERE id = '${CM}'`,
  ),
  "geweigerd",
);
check(
  "M uploadt in zijn eigen map van maker-fotos",
  await doe(
    M,
    `INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('maker-fotos','${pad(M)}','${M}')`,
  ),
  "gelukt",
);
check(
  "X uploadt niet in de map van M",
  await doe(
    X,
    `INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('maker-fotos','${M}/f3100000-0000-4000-8000-000000000009.jpg','${X}')`,
  ),
  "geweigerd",
);
check(
  "V1 ziet de makerfoto (makerpagina is zichtbaar voor aangemelde gebruikers)",
  await een(V[0], `SELECT count(*)::int n FROM storage.objects WHERE bucket_id = 'maker-fotos'`),
  1,
);
check(
  "anon ziet de makerfoto niet",
  await een(null, `SELECT count(*)::int n FROM storage.objects WHERE bucket_id = 'maker-fotos'`),
  0,
);
check(
  "X wist de foto van M niet",
  await een(
    X,
    `WITH w AS (DELETE FROM storage.objects WHERE bucket_id = 'maker-fotos' RETURNING 1) SELECT count(*)::int n FROM w`,
  ),
  0,
);

// --- weergaven ---
check(
  "statistiek zonder iets: alles 'minder dan 5' (nooit 0 of 1 exact)",
  await veld(M, "volgers"),
  '"minder dan 5"',
);
for (const v of V.slice(0, 3))
  await als(db, v, (t) => t.query(`SELECT public.tel_receptweergave('${OPEN}')`));
await als(db, M, (t) => t.query(`SELECT public.tel_receptweergave('${OPEN}')`));
await als(db, V[0], (t) => t.query(`SELECT public.tel_receptweergave('${PRIVE}')`));
check(
  "weergaven: 3 anderen tellen, de maker zelf en een privérecept niet",
  (await db.query(`SELECT coalesce(sum(aantal),0)::int n FROM public.maker_weergaven`)).rows[0].n,
  3,
);
check("weergaven 3 → 'minder dan 5'", await veld(M, "weergaven"), '"minder dan 5"');
for (const v of V.slice(3))
  await als(db, v, (t) => t.query(`SELECT public.tel_receptweergave('${OPEN}')`));
check("weergaven 6 → exact 6", await veld(M, "weergaven"), "6");
check(
  "geen gebruikerskolom in maker_weergaven",
  (
    await db.query(
      `SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='public' AND table_name='maker_weergaven' AND column_name IN ('user_id','viewer','gebruiker')`,
    )
  ).rows[0].n,
  0,
);
check(
  "V1 schrijft niet rechtstreeks in maker_weergaven",
  await doe(
    V[0],
    `INSERT INTO public.maker_weergaven (creator_id, recipe_id, aantal) VALUES ('${CM}','${OPEN}', 1000)`,
  ),
  "geweigerd",
);
check(
  "V1 leest de weergaven van M niet",
  await een(V[0], `SELECT count(*)::int n FROM public.maker_weergaven`),
  0,
);
check(
  "M leest zijn eigen dagtotalen",
  await een(M, `SELECT count(*)::int n FROM public.maker_weergaven`),
  1,
);

// --- volgers, bewaard, ingepland, gekookt ---
await db.exec(`
  INSERT INTO public.follows (follower_id, creator_id) VALUES ${V.map((v) => `('${v}','${CM}')`).join(",")};
  INSERT INTO public.favorites (user_id, recipe_id) VALUES ('${V[0]}','${OPEN}'),('${V[1]}','${OPEN}');
  INSERT INTO public.meal_plan (user_id, recipe_id, plan_date) VALUES ${V.map((v) => `('${v}','${OPEN}', current_date)`).join(",")},
    ('${M}','${OPEN}', current_date);
  INSERT INTO public.kookmomenten (user_id, recipe_id) VALUES ('${V[0]}','${OPEN}'),('${M}','${OPEN}');
`);
check("volgers 6 → 6", await veld(M, "volgers"), "6");
check("bewaard 2 → 'minder dan 5'", await veld(M, "bewaard"), '"minder dan 5"');
check("ingepland 6 (zonder de maker zelf) → 6", await veld(M, "gepland"), "6");
check(
  "gekookt 1 (zonder de maker zelf) → 'minder dan 5'",
  await veld(M, "gekookt"),
  '"minder dan 5"',
);
check("X krijgt de statistiek van M niet", await stat(X), null);
check("V1 krijgt de statistiek van M niet", await stat(V[0]), null);
check("anon roept de statistiek niet aan", await lukt(stat(null)), "geweigerd");
check(
  "de statistiek noemt niemand (geen uuid in het antwoord)",
  /[0-9a-f]{8}-[0-9a-f]{4}-/.test(String(await stat(M))),
  false,
);

// --- terugdraaien ---
await db.exec(lees("0031_maker_profiel_statistiek.down.sql"));
check(
  "terugdraaien: kolom, tabel en functies weg; makers en recepten blijven",
  (
    await db.query(
      `SELECT (to_regclass('public.maker_weergaven') IS NULL
         AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='creators' AND column_name='social_links')
         AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname IN ('tel_receptweergave','klein_aantal','geldige_sociale_links'))
         AND (SELECT count(*) FROM public.creators) = 2
         AND (SELECT count(*) FROM public.recipes) = 2)::text n`,
    )
  ).rows[0].n,
  "true",
);
check("terugdraaien: statistiek weer exact zoals 0008 (volgers 6)", await veld(M, "volgers"), "6");
check(
  "terugdraaien: bewaard weer exact (2), zonder weergaven",
  await een(
    M,
    `SELECT (public.maker_statistiek('${CM}')->>'bewaard') || '|' || coalesce(public.maker_statistiek('${CM}')->>'weergaven','geen') n`,
  ),
  "2|geen",
);

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} zoals verwacht, ${mis} afwijking(en)`,
);
process.exit(mis ? 1 : 0);
