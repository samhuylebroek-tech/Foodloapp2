/**
 * M10-E — Test van de schemavergelijking (scripts/staging/schema-vergelijk.mjs + schema-model.mjs).
 * Alleen PGlite en lokale bestanden; nooit een echte databank.
 *
 *  1. Handgeschreven dumps in echte pg_dump- en `supabase db dump`-opmaak ↔ hetzelfde mini-schema op
 *     PGlite: geen verschillen (de lezer kent de echte opmaak).
 *  2. PGlite-dump van de repo-replica (zonder en met aanhalingstekens) ↔ repo: geen verschillen.
 *  3. Afwijkingen in een "live" PGlite (policy weg, RLS uit, kritieke functie anders, search_path weg,
 *     extra SECURITY DEFINER-functie, kolom erbij/anders, tabel weg, trigger weg): elk gevonden, met de
 *     juiste ernst, exit 1.
 *  4. Met --met 0032 verwacht de tool de nieuwe gezinsfuncties: de repo-dump wijkt dan af (kritiek).
 *  5. Gegevens in de dump → waarschuwing, niets getoond; verkeerd gebruik → exit 2.
 *
 *   PGLITE_DIR=<map> node tests/staging/schema-vergelijk.mjs
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bouwDatabank, laadPGlite } from "../rls/databank.mjs";
import {
  dumpUitCatalogus,
  leesDump,
  modelUitCatalogus,
  vergelijk,
} from "../../scripts/staging/schema-model.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HIER, "../..");
const SCRIPT = path.join(REPO, "scripts/staging/schema-vergelijk.mjs");
const VB = path.join(HIER, "schema-voorbeeld");
const UIT = mkdtempSync(path.join(tmpdir(), "schema-vergelijk-"));
const basis = readFileSync(
  path.join(REPO, "docs/foodloapp-v2/migratie-voorstel/0002a_basislijn_recepten_fotos.up.sql"),
  "utf8",
);

let afwijkingen = 0;
const meld = (ok, tekst) => {
  if (!ok) afwijkingen++;
  console.log(`${ok ? "OK  " : "FOUT"}  ${tekst}`);
};
const draai = (extra) =>
  spawnSync(process.execPath, [SCRIPT, ...extra], { encoding: "utf8", env: process.env });

// 1. Echte opmaak (handgeschreven) ↔ mini-schema op PGlite.
{
  const { PGlite, pgcrypto } = await laadPGlite();
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync(path.join(HIER, "../rls/supabase-nabootsing.sql"), "utf8"));
  await db.exec(
    "DROP TABLE public.inspiration_ingredients; DROP TABLE public.inspiration_recipes;",
  );
  await db.exec(readFileSync(path.join(VB, "mini-schema.sql"), "utf8"));
  const verwacht = await modelUitCatalogus(db);
  for (const bestand of ["mini-pg_dump.sql", "mini-supabase-db-dump.sql"]) {
    const live = leesDump(readFileSync(path.join(VB, bestand), "utf8"));
    const v = vergelijk(verwacht, live).filter((x) => x.sleutel.startsWith("public."));
    meld(
      v.length === 0 &&
        Object.keys(live.policies).length === 2 &&
        live.functies["public.zoek_gebruiker(_term text)"]?.zoekpad === "" &&
        live.functies["public.zoek_gebruiker(_term text)"]?.definer === true &&
        live.tabellen["public.recepten"]?.rls === true &&
        Object.keys(live.tabellen["public.recepten"]?.kolommen ?? {}).length === 6,
      `${bestand}: echte opmaak gelezen, 0 verschillen met het mini-schema${v.length ? `: ${JSON.stringify(v.slice(0, 4))}` : ""}`,
    );
  }
  // Tegenproef: dezelfde dump met een andere policy-regel → verschil.
  const anders = readFileSync(path.join(VB, "mini-pg_dump.sql"), "utf8").replace(
    "FOR SELECT TO authenticated USING ((user_id = auth.uid()))",
    "FOR SELECT TO authenticated USING (true)",
  );
  const v = vergelijk(verwacht, leesDump(anders));
  meld(
    v.some(
      (x) =>
        x.soort === "policy" && /eigen recepten lezen/.test(x.sleutel) && x.ernst === "kritiek",
    ),
    "tegenproef: policy USING (true) in de dump → kritiek verschil",
  );
  await db.close();
}

// 2. PGlite-dumps van de repo-replica ↔ repo (via de CLI).
const { db: repo } = await bouwDatabank({ extraNaMigraties: basis });
for (const aanhalen of [false, true]) {
  const p = path.join(UIT, `repo${aanhalen ? "-q" : ""}.sql`);
  writeFileSync(p, await dumpUitCatalogus(repo, { aanhalen }));
  const r = draai(["--dump", p]);
  meld(
    r.status === 0 && /Geen verschillen/.test(r.stdout),
    `repo-dump ${aanhalen ? "met aanhalingstekens (supabase db dump)" : "pg_dump-stijl"} ↔ repo: exit 0, geen verschillen`,
  );
  if (r.status !== 0) console.log(r.stdout.slice(0, 2000), r.stderr.slice(0, 500));
}
const repoDump = path.join(UIT, "repo.sql");

// 3. Afwijkingen in een "live" databank.
{
  await repo.exec(`
    DROP POLICY recipes_select ON public.recipes;
    ALTER TABLE public.pantry_items DISABLE ROW LEVEL SECURITY;
    CREATE OR REPLACE FUNCTION public.zoek_gebruiker(_term text)
      RETURNS TABLE(id uuid, display_name text, handle text)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
      AS $$ SELECT p.id, p.display_name, p.handle FROM public.profiles p WHERE true $$;
    ALTER FUNCTION public.accepteer_gezin(uuid) RESET search_path;
    CREATE FUNCTION public.achterdeur() RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ SELECT $$;
    ALTER TABLE public.recipes ADD COLUMN geheim text;
    ALTER TABLE public.recipes ALTER COLUMN title DROP NOT NULL;
    DROP TABLE public.shopping_staples;
  `);
  const t = (
    await repo.query(`SELECT tgname, c.relname FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT tgisinternal LIMIT 1`)
  ).rows[0];
  await repo.exec(`DROP TRIGGER "${t.tgname}" ON public."${t.relname}"`);
  const p = path.join(UIT, "afwijkend.sql");
  writeFileSync(p, await dumpUitCatalogus(repo, { aanhalen: true }));
  const r = draai(["--dump", p, "--json"]);
  const { verschillen } = JSON.parse(r.stdout);
  const heeft = (soort, sleutel, ernst, wat = /./) =>
    verschillen.some(
      (v) => v.soort === soort && v.sleutel === sleutel && v.ernst === ernst && wat.test(v.wat),
    );
  meld(r.status === 1, `afwijkend: exit 1 (${verschillen.length} verschillen)`);
  meld(
    heeft("policy", "public.recipes.recipes_select", "kritiek", /ontbreekt/),
    "policy weg → kritiek",
  );
  meld(heeft("rls", "public.pantry_items", "kritiek"), "RLS uit → kritiek");
  meld(
    heeft("functie", "public.zoek_gebruiker(_term text)", "kritiek", /body/),
    "zoek_gebruiker met andere body → kritiek (body niet getoond, alleen vingerafdruk)",
  );
  meld(
    heeft(
      "functie",
      "public.accepteer_gezin(_group uuid)",
      "kritiek",
      /search_path "public" ≠ live "null"/,
    ),
    "accepteer_gezin zonder vaste search_path → kritiek",
  );
  meld(
    heeft("functie", "public.achterdeur()", "kritiek", /extra live/),
    "extra SECURITY DEFINER-functie → kritiek",
  );
  meld(heeft("kolom", "public.recipes.geheim", "info", /extra live/), "extra kolom → info");
  meld(heeft("kolom", "public.recipes.title", "hoog", /NOT NULL/), "NOT NULL weg → hoog");
  meld(heeft("tabel", "public.shopping_staples", "kritiek", /ontbreekt/), "tabel weg → kritiek");
  meld(
    heeft("trigger", `public.${t.relname}.${t.tgname}`, "hoog", /ontbreekt/),
    "trigger weg → hoog",
  );
  meld(!r.stdout.includes("WHERE true"), "geen functiebody in de uitvoer");
  const rp = path.join(UIT, "rapport.md");
  const r2 = draai(["--dump", p, "--rapport", rp]);
  const tekst = existsSync(rp) ? readFileSync(rp, "utf8") : "";
  meld(
    r2.status === 1 && /## Kritiek/.test(tekst) && /Resultaat: \d+ verschil/.test(tekst),
    "Markdown-rapport buiten de repo geschreven",
  );
}
await repo.close();

// 4. --met 0032: de repo-dump (zonder 0032) wijkt af op precies de drie gezinsfuncties.
{
  const r = draai(["--dump", repoDump, "--met", "0032", "--json"]);
  const { verschillen } = JSON.parse(r.stdout);
  const namen = verschillen.map((v) => v.sleutel.replace(/\(.*/, "")).sort();
  meld(
    r.status === 1 &&
      namen.join() === "public.accepteer_gezin,public.nodig_gezinslid,public.zoek_gebruiker" &&
      verschillen.every(
        (v) => v.ernst === "kritiek" && /search_path "" ≠ live "public"/.test(v.wat),
      ),
    "--met 0032: alleen zoek_gebruiker, nodig_gezinslid, accepteer_gezin wijken af (search_path)",
  );
}

// 5. Gegevens in de dump en verkeerd gebruik.
{
  const p = path.join(UIT, "met-gegevens.sql");
  writeFileSync(
    p,
    readFileSync(repoDump, "utf8") +
      "\nCOPY public.profiles (id, display_name) FROM stdin;\nabc\tGeheime Naam\n\\.\n",
  );
  const r = draai(["--dump", p]);
  meld(
    /instructie\(s\) met gegevens/.test(r.stdout) && !r.stdout.includes("Geheime Naam"),
    "dump met COPY: waarschuwing, gegevens niet getoond",
  );
  meld(draai([]).status === 2, "zonder --dump: exit 2");
  meld(
    draai(["--dump", path.join(UIT, "bestaat-niet.sql")]).status === 2,
    "onbestaand bestand: exit 2",
  );
  meld(
    draai(["--dump", repoDump, "--rapport", path.join(REPO, "rapport.md")]).status === 2 &&
      !existsSync(path.join(REPO, "rapport.md")),
    "rapport in de repo: exit 2",
  );
  meld(draai(["--dump", repoDump, "--met", "9999"]).status === 2, "onbekend voorstel: exit 2");
  meld(draai(["--dump", repoDump, "--onbekend"]).status === 2, "onbekende optie: exit 2");
}

console.log(
  afwijkingen === 0 ? "\nAlle gevallen zoals verwacht." : `\n${afwijkingen} afwijking(en).`,
);
process.exit(afwijkingen === 0 ? 0 : 1);
