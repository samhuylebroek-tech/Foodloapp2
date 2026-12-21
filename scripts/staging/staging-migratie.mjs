#!/usr/bin/env node
/**
 * M7 — Staging-repetitie van de goedgekeurde migraties 0009 → 0010 → 0027 via de Supabase
 * Management API (https://api.supabase.com/v1/projects/{ref}/database/query).
 *
 * NOOIT PRODUCTIE. Standaard een droge run (geen enkel netwerkverzoek). Echt uitvoeren alleen met
 * --uitvoeren, en dan alleen als:
 *   - --project-ref is meegegeven (verplicht, geen standaard);
 *   - de ref geen gekend productieproject is (uit supabase/config.toml, .env.example, de client);
 *   - de projectnaam volgens de API "staging" bevat;
 *   - de databank de vereiste tabellen heeft en de bundel er nog niet op staat.
 *
 * Stappen (runbook 1b + 3 + 4 + 6): schema-afdruk vóór → up (0009, 0010, 0027) → runbookcontroles →
 * down in omgekeerde volgorde → afdruk vergelijken met vóór (moet leeg zijn; anders STOP) → opnieuw
 * up → controles → Markdown-rapport BUITEN de repository.
 *
 * M8 — met --opbouwen eerst een LEEG staging-project volledig opbouwen (weigert als public al
 * app-tabellen, -functies of de bucket recipe-photos heeft; nooit overschrijven): aanvulling (rol) →
 * supabase/migrations → brug inspiratietabellen (BUG-011) → drizzle/migrations → basislijn 0002a →
 * bucket recipe-photos → basiscontroles → daarna dezelfde repetitie van 0009 → 0010 → 0027.
 *
 * M10-E — met --bundel volledige-reeks: elk migratievoorstel 0001 … laatste (zie
 * docs/foodloapp-v2/migratie-voorstel/VOLGORDE.md) in plaats van 0009/0010/0027. Standaard droog (plan
 * + SQL-overzicht, geen netwerk). Echt uitvoeren vraagt bovendien --bevestig <project-ref> (dezelfde
 * ref nog eens), en weigert een projectnaam met "prod"/"live" en een ref die in een databank- of
 * Supabase-adres uit je omgeving staat. Generieke controles i.p.v. de runbookcontroles; bewuste
 * resten na down staan in BEWUSTE_RESTEN (veiligheid.mjs).
 *
 * Het token komt alleen uit de omgeving (SUPABASE_ACCESS_TOKEN) en wordt nooit getoond of bewaard.
 *
 *   node scripts/staging/staging-migratie.mjs --project-ref <ref>                 # droog (standaard)
 *   SUPABASE_ACCESS_TOKEN=… node scripts/staging/staging-migratie.mjs --project-ref <ref> --uitvoeren
 *   SUPABASE_ACCESS_TOKEN=… node scripts/staging/staging-migratie.mjs --project-ref <ref> --opbouwen --uitvoeren
 *   node scripts/staging/staging-migratie.mjs --project-ref <ref> --bundel volledige-reeks   # droog plan
 *   opties: --rapport <pad buiten de repo>  --api <url> (alleen voor de lokale nep-API in de tests)
 *
 * Exitcodes: 0 = alles in orde; 1 = een controle faalde (gestopt, zie rapport); 2 = geweigerd of
 * verkeerd gebruik (niets uitgevoerd).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BEWUSTE_RESTEN,
  BUNDELS,
  CONTROLES_VOLLEDIG,
  VEREIST_VOLLEDIG_SQL,
  bundelBestanden,
  controleerBevestiging,
  controleerGeenProductieNaam,
  controleerGeenProductieUrl,
  ECHTE_API,
  RUNBOOK_CONTROLES,
  VEREIST_SQL,
  VINGERAFDRUK_SQL,
  basisControles,
  controleerApi,
  controleerLeeg,
  controleerNietProductie,
  controleerProjectnaam,
  controleerRapportPad,
  controleerRef,
  LEEG_SQL,
  opbouwBestanden,
  productieRefs,
  schemaVerschil,
  tabelNamen,
  verberg,
} from "./veiligheid.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HIER, "../..");
const VOORSTEL = path.join(REPO, "docs/foodloapp-v2/migratie-voorstel");

const args = process.argv.slice(2);
const waarde = (naam) => {
  const i = args.indexOf(naam);
  return i >= 0 ? args[i + 1] : undefined;
};
const bekend = new Set([
  "--project-ref",
  "--uitvoeren",
  "--droog",
  "--opbouwen",
  "--rapport",
  "--api",
  "--bundel",
  "--bevestig",
  "--help",
]);
const TOKEN = process.env["SUPABASE_ACCESS_TOKEN"] ?? "";
const log = (t) => console.log(verberg(t, TOKEN));
const weiger = (t) => {
  console.error(verberg(t, TOKEN));
  process.exit(2);
};

if (args.includes("--help")) {
  log(
    "Gebruik: node scripts/staging/staging-migratie.mjs --project-ref <ref> [--opbouwen] [--uitvoeren] [--rapport <pad>]",
  );
  process.exit(0);
}
for (const a of args)
  if (a.startsWith("--") && !bekend.has(a)) weiger(`Onbekende optie: ${a} (zie --help).`);

const ref = waarde("--project-ref");
const uitvoeren = args.includes("--uitvoeren");
const opbouwen = args.includes("--opbouwen");
if (uitvoeren && args.includes("--droog")) weiger("Kies --droog of --uitvoeren, niet allebei.");
const api = waarde("--api") ?? ECHTE_API;
const bundel = waarde("--bundel") ?? "staging-go";
if (!BUNDELS.includes(bundel))
  weiger(`Onbekende bundel: ${bundel} (kies ${BUNDELS.join(" of ")}).`);
const volledig = bundel === "volledige-reeks";
const bundelTitel = volledig ? "volledige reeks voorstellen" : "0009 → 0010 → 0027";
const nu = new Date();
const stempel = nu.toISOString().replace(/[:.]/g, "-");
const rapportPad = path.resolve(
  waarde("--rapport") ?? path.join(tmpdir(), `foodlo-staging-${ref ?? "zonder-ref"}-${stempel}.md`),
);

// ---- Weigeren vóór er iets gebeurt (ook in de droge run) ----
for (const fout of [
  controleerRef(ref),
  ref ? controleerNietProductie(ref, productieRefs(REPO)) : null,
  controleerApi(api),
  controleerRapportPad(rapportPad, REPO),
  ref ? controleerGeenProductieUrl(ref, process.env) : null,
  volledig && uitvoeren ? controleerBevestiging(ref, waarde("--bevestig")) : null,
])
  if (fout) weiger(fout);

const BUNDEL = bundelBestanden(bundel, REPO);
const ups = BUNDEL.map((n) => `${n}.up.sql`);
const downs = [...BUNDEL].reverse().map((n) => `${n}.down.sql`);
const CONTROLES = volledig ? CONTROLES_VOLLEDIG : RUNBOOK_CONTROLES;
const RESTEN = BEWUSTE_RESTEN[bundel] ?? [];
const isRest = (regel) => RESTEN.some((x) => x.regel.test(regel));
const sql = (b) => readFileSync(path.join(VOORSTEL, b), "utf8");
for (const b of [...ups, ...downs]) sql(b); // bestaan ze allemaal?

// M8: opbouwbestanden (relatief aan de repo) en de tabellen die ze aanmaken.
const OPBOUW = opbouwen ? opbouwBestanden(REPO) : [];
const opbouwSql = (b) => readFileSync(path.join(REPO, b), "utf8");
const verwachteTabellen = new Set();
for (const b of OPBOUW) for (const t of tabelNamen(opbouwSql(b))) verwachteTabellen.add(t);

const rapport = [];
const r = (t = "") => rapport.push(t);
r(
  opbouwen ? `# Staging opbouwen + repetitie ${bundelTitel}` : `# Staging-repetitie ${bundelTitel}`,
);
r();
r(`- Tijdstip: ${nu.toISOString()}`);
r(`- Project: \`${ref}\``);
r(`- Bundel: \`${bundel}\` (${BUNDEL.length} voorstellen)`);
r(`- Modus: **${uitvoeren ? "uitvoeren" : "droog (niets uitgevoerd, geen netwerk)"}**`);
r(`- API: ${api === ECHTE_API ? "Supabase Management API" : "lokale nep-API (test)"}`);
r(`- Commit: ${gitCommit()}`);
r();

function gitCommit() {
  try {
    const head = readFileSync(path.join(REPO, ".git/HEAD"), "utf8").trim();
    if (!head.startsWith("ref: ")) return head.slice(0, 12);
    return readFileSync(path.join(REPO, ".git", head.slice(5)), "utf8")
      .trim()
      .slice(0, 12);
  } catch {
    return "onbekend";
  }
}

function schrijfRapport() {
  writeFileSync(rapportPad, verberg(rapport.join("\n") + "\n", TOKEN), { mode: 0o600 });
  log(`Rapport: ${rapportPad}`);
}

if (!uitvoeren) {
  r(`## Plan (droog)`);
  r();
  if (opbouwen) {
    r(`### Deel A: leeg project opbouwen (${OPBOUW.length} bestanden, elk apart, op volgorde)`);
    r();
    r(`1. Project opvragen; weigeren als de naam geen "staging" bevat.`);
    r(
      `2. Weigeren als public al tabellen of functies heeft, of als de bucket recipe-photos bestaat.`,
    );
    OPBOUW.forEach((b, i) => r(`${3 + i}. \`${b}\` (${opbouwSql(b).length} tekens)`));
    r(
      `${3 + OPBOUW.length}. Basiscontroles: ${basisControles(verwachteTabellen)
        .map((c) => c.naam)
        .join("; ")}.`,
    );
    r();
    r(`### Deel B: repetitie van de goedgekeurde bundel`);
    r();
  }
  r(`1. Project opvragen; weigeren als de naam geen "staging" bevat.`);
  r(
    volledig
      ? `2. Vereisten: groups, group_members.status, meal_plan, recipes, shopping_items, loyalty_stores; geen enkel voorstel al aanwezig.`
      : `2. Vereisten: groups, group_members.status, meal_plan, recipes, recipe_ingredients; bundel nog niet aanwezig.`,
  );
  r(`3. Schema-afdruk vóór (public + storage).`);
  ups.forEach((b, i) => r(`${4 + i}. up: \`${b}\` (${sql(b).length} tekens, één transactie)`));
  r(
    `${4 + ups.length}. ${volledig ? "Controles" : "Runbookcontroles"}: ${CONTROLES.map((c) => c.naam).join("; ")}.`,
  );
  downs.forEach((b, i) => r(`${5 + ups.length + i}. down: \`${b}\``));
  r(
    `${5 + ups.length + downs.length}. Schema-afdruk na down vergelijken met vóór: moet leeg zijn (anders STOP)${RESTEN.length ? `, behalve de bewuste resten: ${RESTEN.map((x) => x.reden).join("; ")}` : ""}.`,
  );
  r(
    `${6 + ups.length + downs.length}. Opnieuw up (${volledig ? "de hele reeks" : "0009, 0010, 0027"}) en de controles opnieuw.`,
  );
  r();
  if (volledig) {
    r(`### SQL per stap (droog: niets uitgevoerd)`);
    r();
    for (const b of ups) {
      const eerste = sql(b)
        .split("\n")
        .filter((x) => x.trim() && !x.startsWith("--"))
        .slice(0, 3)
        .join(" ⏎ ");
      r(`- \`${b}\`: ${eerste.slice(0, 160)}`);
    }
    r();
    r(
      `Echt uitvoeren (alleen na schriftelijk akkoord van de eigenaar, op een apart staging-project): zet SUPABASE_ACCESS_TOKEN in je omgeving en voeg \`--uitvoeren --bevestig <project-ref>\` toe.`,
    );
  } else r(`Echt uitvoeren: zet SUPABASE_ACCESS_TOKEN in je omgeving en voeg \`--uitvoeren\` toe.`);
  r(
    opbouwen
      ? `Een leeg project heeft geen gegevens om te bewaren; een back-up is pas nodig vóór latere migraties.`
      : `Eerst een back-up (runbook stap 2).`,
  );
  log(rapport.join("\n"));
  schrijfRapport();
  process.exit(0);
}

if (!TOKEN)
  weiger(
    "Geen SUPABASE_ACCESS_TOKEN in de omgeving. Zet het token alleen in je eigen terminal, nooit in een bestand of chat.",
  );

// ---- Management API (het token gaat alleen in de kop, nooit in een log) ----
async function vraag(pad, init = {}) {
  const res = await fetch(`${api}${pad}`, {
    ...init,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const tekst = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${verberg(tekst, TOKEN).slice(0, 500)}`);
  return tekst ? JSON.parse(tekst) : null;
}
const query = (q) =>
  vraag(`/v1/projects/${ref}/database/query`, {
    method: "POST",
    body: JSON.stringify({ query: q }),
  });

let uitkomst = 0;
const stap = (ok, tekst) => {
  if (!ok) uitkomst = 1;
  const regel = `${ok ? "OK  " : "FOUT"}  ${tekst}`;
  log(regel);
  r(`- ${ok ? "✓" : "✗"} ${tekst}`);
  return ok;
};

try {
  // 1. Is dit echt een staging-project?
  const project = await vraag(`/v1/projects/${ref}`);
  const naamFout =
    controleerProjectnaam(project?.name) ?? controleerGeenProductieNaam(project?.name);
  if (naamFout) {
    r(`## Geweigerd`);
    r(naamFout);
    schrijfRapport();
    weiger(naamFout);
  }
  r(`- Projectnaam: ${project.name}`);
  r();
  r(`## Verloop`);

  // M8: leeg project opbouwen (weigeren als het niet leeg is; nooit overschrijven).
  if (opbouwen) {
    const [leeg] = await query(LEEG_SQL);
    const leegFout = controleerLeeg(leeg);
    if (leegFout) {
      r(`- ✗ ${leegFout}`);
      r();
      r(`**Resultaat: geweigerd.** Er is niets gewijzigd.`);
      schrijfRapport();
      weiger(leegFout);
    }
    stap(true, `Project is leeg (public: 0 tabellen, 0 functies; geen bucket recipe-photos)`);
    for (const b of OPBOUW) {
      const t = Date.now();
      try {
        await query(opbouwSql(b));
        stap(true, `opbouw ${b} (${Date.now() - t} ms)`);
      } catch (e) {
        stap(false, `opbouw ${b}: ${String(e?.message ?? e).split("\n")[0]}`);
        r();
        r(
          `Gestopt bij dit bestand; de bestanden hierna zijn niet uitgevoerd. Het project is nu half opgebouwd: ` +
            `verwijder het in Supabase (Project Settings › General › Delete project) en maak een nieuw, leeg ` +
            `"foodlo-staging", of los de fout op en vraag Claude om de rest. Dit script bouwt nooit verder op een niet-leeg project.`,
        );
        schrijfRapport();
        process.exit(1);
      }
    }
    let basisOk = true;
    for (const c of basisControles(verwachteTabellen)) {
      const rijen = await query(c.sql);
      const ok = c.ok(rijen);
      if (!ok) basisOk = false;
      const extra =
        !ok && rijen.length && "ontbreekt" in rijen[0]
          ? `: ${rijen.map((x) => x.ontbreekt).join(", ")}`
          : !ok && rijen.length && "relname" in rijen[0]
            ? `: ${rijen.map((x) => x.relname).join(", ")}`
            : "";
      stap(ok, `basis: ${c.naam}${extra}`);
    }
    if (!basisOk) {
      r();
      r(`Gestopt na de basiscontroles; de bundel ${bundelTitel} is niet uitgevoerd.`);
      schrijfRapport();
      process.exit(1);
    }
  }

  // 2. Vereisten
  const [vereist] = await query(volledig ? VEREIST_VOLLEDIG_SQL : VEREIST_SQL);
  const ontbreekt = Object.entries(vereist ?? {})
    .filter(([, v]) => v !== true)
    .map(([k]) => k);
  if (
    !stap(
      ontbreekt.length === 0,
      `Vereisten in orde${ontbreekt.length ? `: NIET ${ontbreekt.join(", ")}` : ""}`,
    )
  ) {
    r();
    r(
      `Gestopt vóór enige wijziging. Bouw eerst het basisschema (runbook stap 0) of controleer of de bundel er al op staat.`,
    );
    schrijfRapport();
    process.exit(1);
  }

  const afdruk = async () => (await query(VINGERAFDRUK_SQL)).map((x) => x.r);
  const voerUit = async (lijst, fase) => {
    for (const b of lijst) {
      const t = Date.now();
      try {
        await query(sql(b));
        stap(true, `${fase} ${b} (${Date.now() - t} ms)`);
      } catch (e) {
        stap(false, `${fase} ${b}: ${String(e?.message ?? e).split("\n")[0]}`);
        return false;
      }
    }
    return true;
  };
  const controles = async (ronde) => {
    for (const c of CONTROLES) {
      const rijen = await query(c.sql);
      stap(c.ok(rijen), `${ronde}: ${c.naam}`);
    }
  };

  // 3. Afdruk vóór
  const S0 = await afdruk();
  stap(S0.length > 0, `Schema-afdruk vóór: ${S0.length} regels`);

  // 4. Heen + controles
  if (!(await voerUit(ups, "up  ")))
    throw new Error("up mislukt (zie hierboven); niets verder gedaan");
  await controles("na up");
  const S1 = await afdruk();

  // 5. Terug + vergelijken
  if (!(await voerUit(downs, "down")))
    throw new Error("down mislukt; zet de back-up terug (runbook stap 6)");
  const S2 = await afdruk();
  const ruw = schemaVerschil(S0, S2);
  const v = { weg: ruw.weg.filter((x) => !isRest(x)), erbij: ruw.erbij.filter((x) => !isRest(x)) };
  const gelijk = v.weg.length === 0 && v.erbij.length === 0;
  stap(
    gelijk,
    `Na down exact gelijk aan vóór (${S2.length} regels; weg ${v.weg.length}, erbij ${v.erbij.length})`,
  );
  for (const x of RESTEN)
    if ([...ruw.weg, ...ruw.erbij].some((y) => x.regel.test(y))) r(`  - bewuste rest: ${x.reden}`);
  if (!gelijk) {
    r();
    r(`### Verschil na down (eerste 50 regels)`);
    r("```");
    for (const x of v.weg.slice(0, 25)) r(`- ${x}`);
    for (const x of v.erbij.slice(0, 25)) r(`+ ${x}`);
    r("```");
    throw new Error("terugdraaien gaf niet exact de beginstand; NIET opnieuw up gedaan");
  }

  // 6. Opnieuw heen + controles
  if (!(await voerUit(ups, "up  "))) throw new Error("tweede up mislukt");
  await controles("na tweede up");
  const S3 = await afdruk();
  const v3 = schemaVerschil(S1, S3);
  stap(
    v3.weg.length === 0 && v3.erbij.length === 0,
    `Tweede up exact gelijk aan de eerste (${S3.length} regels)`,
  );
} catch (e) {
  stap(false, `Gestopt: ${String(e?.message ?? e).split("\n")[0]}`);
}

r();
r(
  uitkomst === 0
    ? `**Resultaat: geslaagd.** ${opbouwen ? "Het basisschema is opgebouwd en de" : "De"} bundel staat erop; het terugdraaiplan is op dit project getest. Volgende stap: handmatige controle in de app (runbook stap 5).`
    : `**Resultaat: NIET geslaagd.** Zie hierboven; bij twijfel de back-up terugzetten (runbook stap 6).`,
);
schrijfRapport();
process.exit(uitkomst);
