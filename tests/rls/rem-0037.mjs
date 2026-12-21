/**
 * M11 werkpunt 7 — Test van voorstel 0037 (gedeelde rem) op PGlite uit alle migraties + 0037.
 * Bewijst: anon en authenticated kunnen de functies niet uitvoeren en de tabel niet lezen of
 * schrijven; service_role telt correct (grens, nieuw venster, aparte sleutels); ongeldige invoer
 * = "nee"; vele gelijktijdige oproepen tellen exact; opruimen wist alleen oude vensters;
 * heen + terug + heen laat geen resten achter.
 *
 *   PGLITE_DIR=<map> node tests/rls/rem-0037.mjs
 * Exitcode 0 = alles zoals verwacht; 1 = afwijking; 2 = opbouw mislukt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { als, bouwDatabank } from "./databank.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(HIER, "../../docs/foodloapp-v2/migratie-voorstel");
const lees = (n) => readFileSync(path.join(MAP, n), "utf8");
const U = "a3700000-0000-4000-8000-00000000000a";

const { db, fouten } = await bouwDatabank({ extraNaMigraties: lees("0037_rem.up.sql") });
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}

const resultaten = [];
const check = (naam, gemeten, verwacht) =>
  resultaten.push({
    naam,
    gemeten,
    verwacht,
    ok: JSON.stringify(gemeten) === JSON.stringify(verwacht),
  });
const uitkomst = (p) =>
  p.then(
    (r) => r,
    (e) => `geweigerd: ${String(e?.message ?? e).split("\n")[0]}`,
  );
const alsService = (fn) =>
  db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE service_role");
    return fn(tx);
  });
const neem = (tx, sleutel, max, sec) =>
  tx.query("SELECT public.rem_neem($1, $2, $3) AS r", [sleutel, max, sec]).then((x) => x.rows[0].r);

// 1. Rechten: anon en authenticated komen er niet aan.
for (const [wie, id] of [
  ["anon", null],
  ["authenticated", U],
]) {
  const r1 = await uitkomst(als(db, id, (t) => neem(t, "x", 5, 60)));
  check(`${wie}: rem_neem geweigerd`, String(r1).startsWith("geweigerd"), true);
  const r2 = await uitkomst(
    als(db, id, (t) => t.query("SELECT public.rem_opruimen() r").then((x) => x.rows[0].r)),
  );
  check(`${wie}: rem_opruimen geweigerd`, String(r2).startsWith("geweigerd"), true);
  const r3 = await uitkomst(
    als(db, id, (t) =>
      t.query("SELECT count(*)::int n FROM public.rem_tellers").then((x) => x.rows[0].n),
    ),
  );
  check(`${wie}: tabel niet leesbaar`, String(r3).startsWith("geweigerd") || r3 === 0, true);
  const r4 = await uitkomst(
    als(db, id, (t) =>
      t.query(
        "INSERT INTO public.rem_tellers (sleutel, venster_start, aantal) VALUES ('x', now(), 0)",
      ),
    ),
  );
  check(
    `${wie}: tabel niet schrijfbaar (teller op nul zetten kan niet)`,
    String(r4).startsWith("geweigerd"),
    true,
  );
}

// 2. Telling door de server.
const reeks = await alsService(async (t) => {
  const uit = [];
  for (let i = 0; i < 5; i++) uit.push(await neem(t, "test:a", 3, 3600));
  return uit;
});
check("service_role: 3 keer ja, dan nee", reeks, [true, true, true, false, false]);
check(
  "aparte sleutel heeft een eigen teller",
  await alsService((t) => neem(t, "test:b", 3, 3600)),
  true,
);
check(
  "ongeldige invoer → nee (lege sleutel, max 0, venster 0, te lange sleutel)",
  await alsService(async (t) => [
    await neem(t, "", 3, 60),
    await neem(t, "test:c", 0, 60),
    await neem(t, "test:c", 3, 0),
    await neem(t, "x".repeat(201), 3, 60),
  ]),
  [false, false, false, false],
);

// 3. Nieuw venster: een oud venster telt niet mee.
await db.exec(
  "UPDATE public.rem_tellers SET venster_start = venster_start - interval '2 hours' WHERE sleutel = 'test:a'",
);
check("na het venster: weer ja", await alsService((t) => neem(t, "test:a", 3, 3600)), true);

// 4. Gelijktijdig: 40 oproepen, grens 25 → exact 25 keer ja.
const gelijktijdig = await Promise.all(
  Array.from({ length: 40 }, () => alsService((t) => neem(t, "test:gelijk", 25, 3600))),
);
check("40 gelijktijdige oproepen, grens 25 → 25 ja", gelijktijdig.filter(Boolean).length, 25);

// 5. Opruimen: alleen vensters ouder dan 2 dagen.
await db.exec(
  "INSERT INTO public.rem_tellers VALUES ('test:oud', now() - interval '3 days', 9), ('test:recent', now() - interval '1 day', 9)",
);
const weg = await alsService((t) =>
  t.query("SELECT public.rem_opruimen() r").then((x) => x.rows[0].r),
);
const over = (
  await db.query(
    "SELECT sleutel FROM public.rem_tellers WHERE sleutel IN ('test:oud','test:recent')",
  )
).rows.map((r) => r.sleutel);
check(
  "opruimen wist alleen oude vensters",
  { weg: weg >= 1, over },
  { weg: true, over: ["test:recent"] },
);

// 6. RLS aan, geen policies; definer-functies met vaste (lege) search_path.
const meta = (
  await db.query(`SELECT c.relrowsecurity rls,
    (SELECT count(*)::int FROM pg_policies WHERE tablename = 'rem_tellers') pol,
    (SELECT bool_and(p.prosecdef AND array_to_string(p.proconfig, ',') LIKE 'search_path=%')
       FROM pg_proc p WHERE p.proname IN ('rem_neem','rem_opruimen')) def
    FROM pg_class c WHERE c.relname = 'rem_tellers'`)
).rows[0];
check("RLS aan, 0 policies, definer + search_path", meta, { rls: true, pol: 0, def: true });

// 7. Heen + terug + heen.
await db.exec(lees("0037_rem.down.sql"));
const rest = (
  await db.query(`SELECT (SELECT count(*)::int FROM pg_class WHERE relname = 'rem_tellers') t,
    (SELECT count(*)::int FROM pg_proc WHERE proname IN ('rem_neem','rem_opruimen')) f`)
).rows[0];
check("terug: tabel en functies weg", rest, { t: 0, f: 0 });
await db.exec(lees("0037_rem.up.sql"));
check("opnieuw heen: telt weer", await alsService((t) => neem(t, "test:z", 1, 60)), true);

for (const r of resultaten)
  console.log(
    `${r.ok ? "✓" : "✗"} ${r.naam}${r.ok ? "" : ` — gemeten ${JSON.stringify(r.gemeten)}, verwacht ${JSON.stringify(r.verwacht)}`}`,
  );
const mis = resultaten.filter((r) => !r.ok).length;
console.log(`\n${resultaten.length - mis}/${resultaten.length} controles zoals verwacht`);
process.exit(mis ? 1 : 0);
