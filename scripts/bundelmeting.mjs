#!/usr/bin/env node
/**
 * M7 — Hoeveel JavaScript laadt elk kernscherm? Leest de build (.output/public/assets) en telt per
 * routebestand de eigen chunk plus alles wat die chunk statisch importeert (wat de browser bij
 * het openen van dat scherm minstens nodig heeft), gzip-grootte zoals over het netwerk.
 * Gedeelde chunks die al bij het opstarten geladen zijn (de ingang) tellen apart.
 *
 *   npm run build && node scripts/bundelmeting.mjs [--json <pad>] [--map <assets-map>]
 * Geen extra pakketten (alleen node:zlib).
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const waarde = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const MAP = path.resolve(waarde("--map") ?? ".output/public/assets");
const bestanden = readdirSync(MAP).filter((f) => f.endsWith(".js"));
const inhoud = new Map(bestanden.map((f) => [f, readFileSync(path.join(MAP, f), "utf8")]));
const gz = new Map([...inhoud].map(([f, t]) => [f, gzipSync(t, { level: 9 }).length]));

const statisch = (f) =>
  [...(inhoud.get(f) ?? "").matchAll(/(?:import|from)\s*["'`]\.\/([^"'`]+\.js)["'`]/g)]
    .map((m) => m[1])
    .filter((x) => inhoud.has(x));
const dynamisch = (f) =>
  [...(inhoud.get(f) ?? "").matchAll(/import\(\s*["'`]\.\/([^"'`]+\.js)["'`]\s*\)/g)]
    .map((m) => m[1])
    .filter((x) => inhoud.has(x));

function sluiting(start) {
  const gezien = new Set();
  const stapel = [start];
  while (stapel.length) {
    const f = stapel.pop();
    if (gezien.has(f)) continue;
    gezien.add(f);
    stapel.push(...statisch(f));
  }
  return gezien;
}

// Ingang: de chunk die de router opstart (index-*.js) en wat die statisch laadt.
const ingang = bestanden.find((f) => /^index-[\w-]+\.js$/.test(f));
const basis = ingang ? sluiting(ingang) : new Set();
const kb = (b) => Math.round(b / 102.4) / 10;
const som = (set) => [...set].reduce((s, f) => s + (gz.get(f) ?? 0), 0);

const ROUTES = {
  Vandaag: /^index-[\w-]+\.js$/,
  Week: /^planner-[\w-]+\.js$/,
  Lijst: /^boodschappen-[\w-]+\.js$/,
  Recepten: /^gerechten-[\w-]+\.js$/,
  "Recept + Kookstand": /^recepten\._id-[\w-]+\.js$/,
  "Nieuw recept": /^recepten\.nieuw-[\w-]+\.js$/,
  Voorraad: /^voorraad-[\w-]+\.js$/,
  Ontdek: /^inspiratie\.index-[\w-]+\.js$/,
  "Vraag Foodlo": /^assistent-[\w-]+\.js$/,
  Instellingen: /^instellingen-[\w-]+\.js$/,
  "Mijn allergieën": /^mijn-voeding-[\w-]+\.js$/,
  Gezin: /^gezin-[\w-]+\.js$/,
  Makers: /^makers\.index-[\w-]+\.js$/,
  "Stel je week samen": /^week-samenstellen-[\w-]+\.js$/,
  Klantenkaarten: /^kaarten\.index-[\w-]+\.js$/,
};

const rijen = [];
for (const [naam, patroon] of Object.entries(ROUTES)) {
  const chunks = bestanden.filter((f) => patroon.test(f));
  if (!chunks.length) {
    rijen.push({ scherm: naam, eigen: null, extra: null, chunks: 0 });
    continue;
  }
  const alles = new Set();
  for (const c of chunks) for (const x of sluiting(c)) alles.add(x);
  const extra = new Set([...alles].filter((x) => !basis.has(x)));
  rijen.push({
    scherm: naam,
    eigen: kb(chunks.reduce((s, c) => s + (gz.get(c) ?? 0), 0)),
    extra: kb(som(extra)),
    totaal: kb(som(basis) + som(extra)),
    chunks: extra.size,
    later: new Set(chunks.flatMap(dynamisch)).size,
  });
}
const totaal = kb([...gz.values()].reduce((a, b) => a + b, 0));
const css = readdirSync(MAP)
  .filter((f) => f.endsWith(".css"))
  .reduce((s, f) => s + gzipSync(readFileSync(path.join(MAP, f))).length, 0);

console.log(`Ingang (bij elk scherm, gzip): ${kb(som(basis))} kB in ${basis.size} chunks`);
console.log(
  `CSS (gzip): ${kb(css)} kB · alle JS samen (gzip): ${totaal} kB in ${bestanden.length} chunks\n`,
);
console.log(
  "| Scherm | eigen chunk | extra bovenop de ingang | totaal bij eerste bezoek | later geladen (lazy) |",
);
console.log("|---|---:|---:|---:|---:|");
for (const r of rijen)
  console.log(
    `| ${r.scherm} | ${r.eigen ?? "–"} kB | ${r.extra ?? "–"} kB | ${r.totaal ?? "–"} kB | ${r.later ?? 0} |`,
  );
const uit = waarde("--json");
if (uit)
  writeFileSync(
    uit,
    JSON.stringify({ ingang: kb(som(basis)), css: kb(css), totaal, rijen }, null, 2),
  );
