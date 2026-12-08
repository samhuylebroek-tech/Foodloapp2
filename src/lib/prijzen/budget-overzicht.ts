/**
 * M9-D (D-11, budgetdashboard) — Weekoverzicht en goedkope recepten, met eerlijke labels.
 *
 * Alles rekent met dezelfde kostenbron als de rest van Foodlo (budget.ts) en een gekozen
 * prijsbron (richtprijzen, testwinkel of jouw prijzen). Per bedrag zegt de herkomst wat het is.
 * "Werkelijk uitgegeven" bestaat alleen als jij het invulde; Foodlo verzint het nooit.
 */
import {
  bekendeKost,
  kostMaaltijd,
  kostMetHerkomst,
  SCHATTING,
  type PrijsBron,
} from "@/lib/budget";
import { pastBijDieet, magVoorstellen, type Gerecht } from "@/lib/veiligheid";
import type { Dieet } from "@/lib/kennismaking";
import { zitInVoorraad } from "@/lib/voorraad-match";
import { normaliseerTekst } from "@/lib/zoeken";
import { herkomstVanTotaal, type PrijsHerkomst } from "./herkomst";

type Regel = { name: string; quantity: number | null; unit: string };

export type PlanMaaltijd = {
  id: string;
  recipe_id: string | null;
  titel: string;
  meal_type: string | null;
  plan_date: string;
  personen: number | null;
  servings: number | null;
};

export type Kostenpost = { id: string; titel: string; eur: number; herkomst: PrijsHerkomst };

export type WeekOverzicht = {
  geschat: number;
  /** Deel van `geschat` met een winkel- of eigen prijs (niet test, niet richtprijs). */
  bevestigd: number;
  maaltijden: number;
  nietGeschat: number;
  perMoment: { moment: string; eur: number }[];
  /** Duurste maaltijden eerst (hooguit 3). */
  posten: Kostenpost[];
  herkomst: PrijsHerkomst;
};

const MOMENT_LABEL: Record<string, string> = {
  ontbijt: "Ontbijt",
  middageten: "Middag",
  avondeten: "Avond",
};

export function momentLabel(m: string | null): string {
  return (m && MOMENT_LABEL[m]) || "Andere";
}

export function weekOverzicht(
  plan: readonly PlanMaaltijd[],
  regelsPerRecept: Readonly<Record<string, readonly Regel[]>>,
  bron: PrijsBron = SCHATTING,
): WeekOverzicht {
  let geschat = 0;
  let bevestigd = 0;
  let nietGeschat = 0;
  const perMoment = new Map<string, number>();
  const posten: Kostenpost[] = [];
  const alleHerkomst: PrijsHerkomst[] = [];
  for (const p of plan) {
    const regels = p.recipe_id ? regelsPerRecept[p.recipe_id] : undefined;
    const kost = bekendeKost(kostMaaltijd(regels, p.servings, p.personen, bron));
    if (kost === null || !regels) {
      nietGeschat += 1;
      continue;
    }
    const factor =
      p.personen && p.personen > 0 && p.servings && p.servings > 0 ? p.personen / p.servings : 1;
    const lijnen = regels.map((r) => kostMetHerkomst(r, factor, bron));
    for (const l of lijnen) {
      alleHerkomst.push(l.herkomst);
      if (
        l.eur !== null &&
        !l.herkomst.test &&
        (l.herkomst.soort === "geverifieerd" || l.herkomst.soort === "ouder")
      )
        bevestigd += l.eur;
    }
    geschat += kost;
    const m = momentLabel(p.meal_type);
    perMoment.set(m, (perMoment.get(m) ?? 0) + kost);
    posten.push({
      id: p.id,
      titel: p.titel,
      eur: kost,
      herkomst: herkomstVanTotaal(lijnen.map((l) => l.herkomst)),
    });
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    geschat: r(geschat),
    bevestigd: r(bevestigd),
    maaltijden: plan.length,
    nietGeschat,
    perMoment: [...perMoment].map(([moment, eur]) => ({ moment, eur: r(eur) })),
    posten: posten.sort((a, b) => b.eur - a.eur).slice(0, 3),
    herkomst: herkomstVanTotaal(alleHerkomst),
  };
}

/** Wat blijft er over? Werkelijk uitgegeven (als ingevuld) gaat voor de schatting. */
export function resterend(
  budget: number | null,
  geschat: number,
  werkelijk: number | null,
): { bedrag: number | null; op: "werkelijk" | "geschat" } {
  if (!budget) return { bedrag: null, op: werkelijk !== null ? "werkelijk" : "geschat" };
  const basis = werkelijk ?? geschat;
  return {
    bedrag: Math.round((budget - basis) * 100) / 100,
    op: werkelijk !== null ? "werkelijk" : "geschat",
  };
}

// ---------- Goedkope recepten ----------

export type ReceptFilter = "alles" | "vegetarisch" | "eiwitrijk" | "gezin" | "gezond" | "in-huis";

export const RECEPT_FILTERS: readonly { id: ReceptFilter; label: string }[] = [
  { id: "alles", label: "Alles" },
  { id: "vegetarisch", label: "Vegetarisch" },
  { id: "eiwitrijk", label: "Eiwitrijk" },
  { id: "gezin", label: "Voor een gezin (4+)" },
  { id: "gezond", label: "Veel groenten" },
  { id: "in-huis", label: "Met wat in huis is" },
];

export type ReceptKandidaat = {
  id: string;
  title: string;
  tags?: readonly string[] | null;
  servings: number | null;
  regels: readonly Regel[];
  bron?: "eigen" | "catalogus";
};

export type GoedkoopRecept = {
  id: string;
  title: string;
  perPersoon: number;
  totaal: number;
  personen: number;
  herkomst: PrijsHerkomst;
  bron: "eigen" | "catalogus";
};

const EIWIT = [
  "kip",
  "vlees",
  "gehakt",
  "vis",
  "zalm",
  "kabeljauw",
  "tonijn",
  "ei",
  "eieren",
  "linzen",
  "kikkererwten",
  "bonen",
  "tofu",
  "tempeh",
  "kwark",
  "platte kaas",
  "skyr",
  "kalkoen",
  "garnaal",
  "scampi",
];
const GROENTEN = [
  "tomaat",
  "wortel",
  "ui",
  "prei",
  "spinazie",
  "broccoli",
  "bloemkool",
  "courgette",
  "paprika",
  "witloof",
  "pompoen",
  "sla",
  "champignon",
  "aubergine",
  "erwten",
  "boontjes",
  "sperziebonen",
  "selder",
  "venkel",
  "pastinaak",
  "kool",
  "biet",
  "komkommer",
];

function bevat(namen: readonly string[], woorden: readonly string[]): number {
  let n = 0;
  for (const naam of namen) {
    const t = ` ${normaliseerTekst(naam)} `;
    if (
      woorden.some((w) => t.includes(` ${w} `) || t.includes(` ${w}s `) || t.includes(` ${w}en `))
    )
      n += 1;
  }
  return n;
}

export function pastFilter(
  r: ReceptKandidaat,
  filter: ReceptFilter,
  voorraad: readonly string[] = [],
): boolean {
  const namen = r.regels.map((x) => x.name);
  const tags = (r.tags ?? []).map((t) => t.toLowerCase());
  const g: Gerecht = { title: r.title, tags: [...tags], ingredienten: namen };
  switch (filter) {
    case "alles":
      return true;
    case "vegetarisch":
      return pastBijDieet(g, "vegetarisch");
    case "eiwitrijk":
      return tags.includes("eiwitrijk") || bevat(namen, EIWIT) >= 1;
    case "gezin":
      return (r.servings ?? 0) >= 4 || tags.includes("gezin");
    case "gezond":
      return bevat(namen, GROENTEN) >= 2;
    case "in-huis": {
      if (!voorraad.length || !namen.length) return false;
      const inHuis = namen.filter((n) => zitInVoorraad(n, [...voorraad])).length;
      return inHuis / namen.length >= 0.5;
    }
  }
}

/**
 * Goedkoopste recepten per persoon met de gekozen prijsbron. Allergieën en dieet zijn een harde
 * regel (magVoorstellen): wat niet veilig is, komt er nooit in. Recepten met te weinig gekende
 * prijzen (< 50 %) vallen weg: dan is "goedkoop" niet te zeggen.
 */
export function goedkopeRecepten(
  kandidaten: readonly ReceptKandidaat[],
  opties: {
    bron?: PrijsBron;
    filter?: ReceptFilter;
    allergieen?: readonly string[];
    dieet?: Dieet | null;
    voorraad?: readonly string[];
    max?: number;
  } = {},
): GoedkoopRecept[] {
  const bron = opties.bron ?? SCHATTING;
  const uit: GoedkoopRecept[] = [];
  for (const r of kandidaten) {
    if (!r.regels.length) continue;
    const g: Gerecht = {
      title: r.title,
      tags: [...(r.tags ?? [])],
      ingredienten: r.regels.map((x) => x.name),
    };
    if (!magVoorstellen(g, { allergieen: opties.allergieen ?? [], dieet: opties.dieet ?? null }))
      continue;
    if (!pastFilter(r, opties.filter ?? "alles", opties.voorraad)) continue;
    const personen = r.servings && r.servings > 0 ? r.servings : 2;
    const kost = bekendeKost(kostMaaltijd(r.regels, personen, personen, bron));
    if (kost === null || kost <= 0) continue;
    uit.push({
      id: r.id,
      title: r.title,
      totaal: kost,
      personen,
      perPersoon: Math.round((kost / personen) * 100) / 100,
      herkomst: herkomstVanTotaal(r.regels.map((x) => kostMetHerkomst(x, 1, bron).herkomst)),
      bron: r.bron ?? "eigen",
    });
  }
  return uit.sort((a, b) => a.perPersoon - b.perPersoon).slice(0, opties.max ?? 8);
}
