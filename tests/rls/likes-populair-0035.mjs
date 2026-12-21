/**
 * M10-D (DEEL 3B/6) — Test van voorstel 0035 ("Populair" op basis van likes) op PGlite uit alle
 * migraties + 0002a + 0008 + 0033 + 0035. M is maker, V1…V8 gewone gebruikers.
 * Bewijst: alleen openbare, goedgekeurde recepten zonder open melding; pas vanaf 5 likes; alleen
 * id + totaal (nooit wie); anoniem niets; begrensd aantal; heen + terug + heen; likes blijven.
 *
 *   PGLITE_DIR=<map> node tests/rls/likes-populair-0035.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const M = "a3500000-0000-4000-8000-00000000000a";
const V = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `b3500000-0000-4000-8000-00000000000${i}`);
const CM = "d3500000-0000-4000-8000-0000000000d1";
const R = {
  zes: "e3500000-0000-4000-8000-000000000001",
  vijf: "e3500000-0000-4000-8000-000000000002",
  drie: "e3500000-0000-4000-8000-000000000003",
  prive: "e3500000-0000-4000-8000-000000000004",
  gemeld: "e3500000-0000-4000-8000-000000000005",
  afgewezen: "e3500000-0000-4000-8000-000000000006",
  weg: "e3500000-0000-4000-8000-000000000007",
};

const { db, fouten } = await bouwDatabank({
  extraNaMigraties: [
    lees("0002a_basislijn_recepten_fotos.up.sql"),
    lees("0008_creators_community.up.sql"),
    lees("0033_likes.up.sql"),
    lees("0035_likes_populair.up.sql"),
  ].join("\n"),
});
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
const alle = [M, ...V];
const likes = (recept, n) =>
  V.slice(0, n)
    .map((u) => `('${recept}','${u}')`)
    .join(",");
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ${alle.map((u, i) => `('${u}','p${i}@voorbeeld.test')`).join(",")};
  INSERT INTO public.recipes (id, user_id, title) VALUES
    ${Object.entries(R)
      .map(([k, id]) => `('${id}','${M}','Recept ${k}')`)
      .join(",")};
  INSERT INTO public.creators (id, user_id, handle, naam) VALUES ('${CM}','${M}','chef-p','Chef P');
  INSERT INTO public.recipe_publicaties (recipe_id, creator_id, zichtbaarheid, status, moderatie) VALUES
    ('${R.zes}','${CM}','openbaar','gepubliceerd','goedgekeurd'),
    ('${R.vijf}','${CM}','openbaar','gepubliceerd','goedgekeurd'),
    ('${R.drie}','${CM}','openbaar','gepubliceerd','goedgekeurd'),
    ('${R.prive}','${CM}','prive','concept',NULL),
    ('${R.gemeld}','${CM}','openbaar','gepubliceerd','goedgekeurd'),
    ('${R.afgewezen}','${CM}','openbaar','gepubliceerd','afgewezen'),
    ('${R.weg}','${CM}','openbaar','gepubliceerd','goedgekeurd');
  -- Als server (zonder RLS) zodat ook "onmogelijke" likes bestaan: de functie moet ze zelf negeren.
  INSERT INTO public.recept_likes (recipe_id, user_id) VALUES
    ${likes(R.zes, 6)}, ${likes(R.vijf, 5)}, ${likes(R.drie, 3)}, ${likes(R.prive, 8)},
    ${likes(R.gemeld, 7)}, ${likes(R.afgewezen, 8)}, ${likes(R.weg, 8)};
  INSERT INTO public.content_meldingen (soort, doel_id, reden, melder_id) VALUES ('recept','${R.gemeld}','onveilig','${V[7]}');
  UPDATE public.recipes SET deleted_at = now() WHERE id = '${R.weg}';
`);

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({ naam, gemeten, verwacht, ok: gemeten === verwacht });
const lukt = (p) =>
  p.then(
    () => "gelukt",
    () => "geweigerd",
  );
const populair = async (wie, limiet = null) =>
  als(
    db,
    wie,
    async (t) =>
      (
        await t.query(
          `SELECT * FROM public.populaire_recepten(${limiet === null ? "" : String(limiet)})`,
        )
      ).rows,
  );
const kort = (rijen) =>
  rijen
    .map((r) => `${Object.keys(R).find((k) => R[k] === r.recipe_id) ?? r.recipe_id}=${r.telling}`)
    .join(",");

const lijst = await populair(V[0]);
check(
  "aangemeld: alleen openbaar, goedgekeurd, zonder melding, ≥ 5 likes, meeste eerst",
  kort(lijst),
  "zes=6,vijf=5",
);
check(
  "alleen id en totaal (geen kolom over wie)",
  Object.keys(lijst[0] ?? {})
    .sort()
    .join(","),
  "recipe_id,telling",
);
check("de maker ziet dezelfde rij (geen extra's)", kort(await populair(M)), "zes=6,vijf=5");
check("begrensd: limiet 1", kort(await populair(V[0], 1)), "zes=6");
check("limiet 0 of negatief → minstens 1", kort(await populair(V[0], -5)), "zes=6");
check("limiet 1000 → hoogstens 24 (hier 2)", (await populair(V[0], 1000)).length, 2);
check("anoniem: geen uitvoerrecht", await lukt(populair(null)), "geweigerd");
check(
  "na het behandelen van de melding telt het recept mee",
  await (async () => {
    await db.exec(
      `UPDATE public.content_meldingen SET status = 'behandeld' WHERE doel_id = '${R.gemeld}'`,
    );
    return kort(await populair(V[0]));
  })(),
  "gemeld=7,zes=6,vijf=5",
);
check(
  "een like weg → onder 5 valt het recept uit de rij",
  await (async () => {
    await db.exec(
      `DELETE FROM public.recept_likes WHERE recipe_id = '${R.vijf}' AND user_id = '${V[0]}'`,
    );
    return kort(await populair(V[0]));
  })(),
  "gemeld=7,zes=6",
);

// --- heen + terug + heen ---
check(
  "terugdraaien loopt foutloos",
  await lukt(db.exec(lees("0035_likes_populair.down.sql"))),
  "gelukt",
);
check(
  "terug: functie weg, likes blijven",
  String(
    (
      await db.query(
        `SELECT (NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'populaire_recepten')
           AND (SELECT count(*) FROM public.recept_likes) > 0)::text n`,
      )
    ).rows[0].n,
  ),
  "true",
);
check(
  "opnieuw heen loopt foutloos",
  await lukt(db.exec(lees("0035_likes_populair.up.sql"))),
  "gelukt",
);
check("opnieuw heen: zelfde rij", kort(await populair(V[1])), "gemeld=7,zes=6");

for (const r of resultaten)
  console.log(`${r.ok ? "OK  " : "FOUT"}  ${r.naam}: gemeten ${r.gemeten}, verwacht ${r.verwacht}`);
const mis = resultaten.filter((r) => !r.ok).length;
console.log(
  `\n${resultaten.length - mis}/${resultaten.length} zoals verwacht, ${mis} afwijking(en)`,
);
process.exit(mis ? 1 : 0);
