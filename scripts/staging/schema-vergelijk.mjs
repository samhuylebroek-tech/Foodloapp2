#!/usr/bin/env node
/**
 * M10-E — Vergelijkt een schema-dump (pg_dump --schema-only of `supabase db dump`, door de EIGENAAR
 * gemaakt en aangeleverd) met het schema dat de repository verwacht. Geen enkele netwerk- of
 * databankverbinding: het verwachte schema wordt lokaal opgebouwd op PGlite (repo-migraties +
 * basislijn 0002a, optioneel met migratievoorstellen erbovenop) en de dump wordt als tekst gelezen.
 *
 *   PGLITE_DIR=<map> node scripts/staging/schema-vergelijk.mjs --dump <bestand.sql>
 *   opties:
 *     --met 0029,0032          voorstellen die op het doel al zouden moeten staan (bv. na staging)
 *     --bundel staging-go|volledige-reeks   idem, als bundel
 *     --zonder-basislijn       0002a niet meenemen (productie heeft 0002a al: standaard MET)
 *     --rapport <pad>          Markdown-rapport (buiten de repository)
 *     --json                   verschillen als JSON op stdout
 *
 * Toont nooit functiebodies of gegevens: alleen namen, typen, regels en een korte vingerafdruk.
 * Exitcodes: 0 = geen verschillen met ernst kritiek/hoog; 1 = wel; 2 = verkeerd gebruik.
 * Uitleg voor de eigenaar: docs/foodloapp-v2/migratie-voorstel/SCHEMA-VERGELIJKEN.md.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bouwDatabank } from "../../tests/rls/databank.mjs";
import {
  KRITIEKE_FUNCTIES,
  leesDump,
  modelUitCatalogus,
  telling,
  vergelijk,
} from "./schema-model.mjs";
import { bundelBestanden, controleerRapportPad } from "./veiligheid.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HIER, "../..");
const VOORSTEL = path.join(REPO, "docs/foodloapp-v2/migratie-voorstel");

const args = process.argv.slice(2);
const waarde = (n) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
const bekend = new Set([
  "--dump",
  "--met",
  "--bundel",
  "--zonder-basislijn",
  "--rapport",
  "--json",
  "--help",
]);
const weiger = (t) => {
  console.error(t);
  process.exit(2);
};
if (args.includes("--help")) {
  console.log(
    "Gebruik: PGLITE_DIR=<map> node scripts/staging/schema-vergelijk.mjs --dump <bestand.sql> [--met 0029,0032] [--bundel …] [--zonder-basislijn] [--rapport <pad>] [--json]",
  );
  process.exit(0);
}
for (const a of args)
  if (a.startsWith("--") && !bekend.has(a)) weiger(`Onbekende optie: ${a} (zie --help).`);

const dumpPad = waarde("--dump");
if (!dumpPad)
  weiger(
    "Geef --dump <bestand> mee (een pg_dump --schema-only van het doel, gemaakt door de eigenaar).",
  );
if (!existsSync(dumpPad)) weiger("Het dumpbestand bestaat niet.");
const rapportPad = waarde("--rapport");
if (rapportPad) {
  const fout = controleerRapportPad(path.resolve(rapportPad), REPO);
  if (fout) weiger(fout);
}

// Welke voorstellen horen er (bovenop repo + basislijn) al op te staan?
const alle = bundelBestanden("volledige-reeks", REPO);
let voorstellen = [];
if (waarde("--bundel")) {
  try {
    voorstellen = bundelBestanden(waarde("--bundel"), REPO);
  } catch (e) {
    weiger(String(e.message));
  }
}
for (const nr of (waarde("--met") ?? "")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean)) {
  const b = alle.find((x) => x.startsWith(`${nr}_`));
  if (!b) weiger(`Onbekend voorstel: ${nr}`);
  if (!voorstellen.includes(b)) voorstellen.push(b);
}
voorstellen.sort();
const basislijn = !args.includes("--zonder-basislijn");

const tekst = readFileSync(dumpPad, "utf8");
const lees = (b) => readFileSync(path.join(VOORSTEL, b), "utf8");
const extra = [
  ...(basislijn ? [lees("0002a_basislijn_recepten_fotos.up.sql")] : []),
  ...voorstellen.map((b) => lees(`${b}.up.sql`)),
].join("\n");

const { db, fouten } = await bouwDatabank(extra ? { extraNaMigraties: extra } : {});
if (fouten.length) {
  console.error("Het verwachte schema kon niet opgebouwd worden:", fouten);
  process.exit(2);
}
const verwacht = await modelUitCatalogus(db);
await db.close();
const live = leesDump(tekst);
const verschillen = vergelijk(verwacht, live);

const ernstig = verschillen.filter((v) => v.ernst !== "info");
if (args.includes("--json")) {
  console.log(JSON.stringify({ verschillen, waarschuwingen: live.waarschuwingen }, null, 2));
} else {
  const r = [];
  r.push("# Schemavergelijking: dump ↔ repository");
  r.push("");
  r.push(
    `- Verwacht: repo-migraties${basislijn ? " + basislijn 0002a" : ""}${voorstellen.length ? ` + ${voorstellen.length} voorstel(len): ${voorstellen.map((b) => b.slice(0, b.indexOf("_"))).join(", ")}` : ""} (opgebouwd op PGlite)`,
  );
  r.push(`- Dump: ${path.basename(dumpPad)} (${tekst.length} tekens)`);
  const tv = telling(verwacht);
  const tl = telling(live);
  r.push(
    `- Telling verwacht / dump: ${Object.keys(tv)
      .map((k) => `${k} ${tv[k]}/${tl[k]}`)
      .join(", ")}`,
  );
  r.push(`- Kritieke functies gecontroleerd: ${KRITIEKE_FUNCTIES.join(", ")}`);
  for (const w of live.waarschuwingen) r.push(`- ⚠ ${w}`);
  r.push("");
  if (!verschillen.length) r.push("**Geen verschillen.**");
  else {
    const per = (e) => verschillen.filter((v) => v.ernst === e);
    for (const e of ["kritiek", "hoog", "info"]) {
      const l = per(e);
      if (!l.length) continue;
      r.push(
        `## ${e === "kritiek" ? "Kritiek (rechten, RLS, kritieke functies, ontbrekende tabellen)" : e === "hoog" ? "Hoog" : "Info"} — ${l.length}`,
      );
      r.push("");
      for (const v of l) r.push(`- ${v.soort} \`${v.sleutel}\`: ${v.wat}`);
      r.push("");
    }
  }
  r.push(
    ernstig.length
      ? `**Resultaat: ${ernstig.length} verschil(len) met ernst kritiek/hoog.** Eerst verklaren vóór een migratieplan.`
      : `**Resultaat: geen verschillen met ernst kritiek/hoog.**`,
  );
  const uit = r.join("\n") + "\n";
  console.log(uit);
  if (rapportPad) {
    writeFileSync(path.resolve(rapportPad), uit, { mode: 0o600 });
    console.log(`Rapport: ${path.resolve(rapportPad)}`);
  }
}
process.exit(ernstig.length ? 1 : 0);
