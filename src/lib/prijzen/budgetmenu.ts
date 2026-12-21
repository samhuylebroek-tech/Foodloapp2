/**
 * M10-C (DEEL 4D/4E) — Budget per week/dag/maaltijd/persoon/winkel en een weekmenu BINNEN budget.
 *
 * Regels (masterplan DEEL 4D/4E, MASTER-M10):
 * - allergie en dieet zijn een harde regel vóór alles (`magVoorstellen`, src/lib/veiligheid.ts);
 *   een goedkoper recept dat niet veilig is, komt er nooit in;
 * - het budget is een harde grens: past het niet, dan ZEGT Foodlo dat (met het goedkoopste menu dat
 *   het vond en hoeveel te veel), het doet nooit alsof;
 * - elk bedrag heeft zijn label (richtprijs, schatting, testprijs, jouw prijs); zonder actuele
 *   winkelprijzen is het totaal een "Schatting", nooit een winkelprijs;
 * - ingrediënten hergebruiken (minder overschot) en wat al in huis is, tellen mee in de KEUZE;
 *   de getoonde kost is altijd de echte som (geen verzonnen "besparing");
 * - goedkoopste winkel alleen als ELKE vergeleken winkel genoeg eigen prijzen heeft (≥ 70 %),
 *   zelfde drempel als `vergelijk.ts`; anders geen winnaar.
 */
import {
  bekendeKost,
  kostMaaltijd,
  kostMetHerkomst,
  SCHATTING,
  type PrijsBron,
} from "@/lib/budget";
import type { Dieet } from "@/lib/kennismaking";
import { canoniekeNaam } from "@/lib/product-herkenning";
import { magVoorstellen } from "@/lib/veiligheid";
import { isBasis, zitInVoorraad } from "@/lib/voorraad-match";
import type { ReceptKandidaat } from "./budget-overzicht";
import { herkomstVanTotaal, type PrijsHerkomst } from "./herkomst";
import { MIN_DEKKING } from "./vergelijk";

export type BudgetPer = "week" | "dag" | "maaltijd" | "persoon";

export const BUDGET_PER: readonly { id: BudgetPer; label: string }[] = [
  { id: "week", label: "per week" },
  { id: "dag", label: "per dag" },
  { id: "maaltijd", label: "per maaltijd" },
  { id: "persoon", label: "per persoon per week" },
];

/** Eén hoofdmaaltijd per dag (avondeten): zo rekent het hele budgetscherm. */
export function naarWeekbudget(
  bedrag: number,
  per: BudgetPer,
  opties: { dagen: number; personen: number },
): number {
  const dagen = Math.max(1, Math.min(14, Math.round(opties.dagen)));
  const personen = Math.max(1, Math.min(20, Math.round(opties.personen)));
  const b = Math.max(0, bedrag);
  const uit =
    per === "week" ? b : per === "persoon" ? b * personen : b * dagen; /* dag en maaltijd */
  return Math.round(uit * 100) / 100;
}

/** Hetzelfde budget op elke schaal (om te tonen naast elkaar). */
export function budgetUitsplitsing(weekEur: number, opties: { dagen: number; personen: number }) {
  const dagen = Math.max(1, Math.round(opties.dagen));
  const personen = Math.max(1, Math.round(opties.personen));
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    week: r(weekEur),
    dag: r(weekEur / dagen),
    maaltijd: r(weekEur / dagen),
    persoonPerWeek: r(weekEur / personen),
    persoonPerMaaltijd: r(weekEur / dagen / personen),
  };
}

export type MenuKeuze = {
  dag: number;
  recept: ReceptKandidaat;
  kostEur: number;
  herkomst: PrijsHerkomst;
  /** Hoofdingrediënten die ook in een ander gekozen gerecht zitten (minder overschot). */
  hergebruik: string[];
  /** Ingrediënten die je al in huis hebt (tellen niet mee in de kost). */
  inHuis: string[];
};

export type BudgetMenu = {
  keuzes: MenuKeuze[];
  totaalEur: number;
  budgetEur: number;
  /** Past het menu binnen het budget (en zijn alle dagen gevuld)? */
  haalbaar: boolean;
  /** Totaal − budget (positief = te duur). */
  verschilEur: number;
  herkomst: PrijsHerkomst;
  dagenGevraagd: number;
  personen: number;
  overgeslagen: { onveilig: number; zonderPrijs: number };
  /** Ingrediënten die in 2+ gekozen gerechten terugkomen. */
  hergebruik: string[];
  uitleg: string;
};

type Opties = {
  budgetEur: number;
  dagen?: number;
  personen?: number;
  bron?: PrijsBron;
  allergieen?: readonly string[];
  dieet?: Dieet | null;
  voorraad?: readonly string[];
};

const euroTekst = (n: number) =>
  `€\u00a0${n.toLocaleString("nl-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function hoofdingredienten(r: ReceptKandidaat): Set<string> {
  return new Set(
    r.regels.filter((x) => !isBasis(x.name)).map((x) => canoniekeNaam(x.name) || x.name),
  );
}

type Kandidaat = {
  r: ReceptKandidaat;
  kost: number;
  herkomst: PrijsHerkomst;
  hoofd: Set<string>;
  inHuis: string[];
};

function beoordeel(
  kandidaten: readonly ReceptKandidaat[],
  o: Required<Omit<Opties, "dieet">> & { dieet: Dieet | null },
) {
  const ok: Kandidaat[] = [];
  let onveilig = 0;
  let zonderPrijs = 0;
  for (const r of kandidaten) {
    if (!r.regels.length) continue;
    const veilig = magVoorstellen(
      { title: r.title, tags: [...(r.tags ?? [])], ingredienten: r.regels.map((x) => x.name) },
      { allergieen: o.allergieen, dieet: o.dieet },
    );
    if (!veilig) {
      onveilig += 1;
      continue;
    }
    const inHuis = r.regels
      .filter((x) => !isBasis(x.name) && zitInVoorraad(x.name, [...o.voorraad]))
      .map((x) => x.name);
    const teKopen = r.regels.filter((x) => !inHuis.includes(x.name));
    const kost = teKopen.length
      ? bekendeKost(kostMaaltijd(teKopen, r.servings ?? o.personen, o.personen, o.bron))
      : 0;
    if (kost === null) {
      zonderPrijs += 1;
      continue;
    }
    const factor = r.servings && r.servings > 0 ? o.personen / r.servings : 1;
    ok.push({
      r,
      kost,
      herkomst: herkomstVanTotaal(teKopen.map((x) => kostMetHerkomst(x, factor, o.bron).herkomst)),
      hoofd: hoofdingredienten(r),
      inHuis,
    });
  }
  return { ok, onveilig, zonderPrijs };
}

/**
 * Stelt een menu van `dagen` verschillende gerechten samen, zo goedkoop mogelijk, met voorkeur
 * voor gerechten die ingrediënten delen met wat al gekozen is (10 % voorkeur per gedeeld
 * hoofdingrediënt, max. 3 — alleen voor de keuze, niet in de getoonde kost).
 */
export function stelBudgetmenuSamen(
  kandidaten: readonly ReceptKandidaat[],
  opties: Opties,
): BudgetMenu {
  const o = {
    budgetEur: Math.max(0, opties.budgetEur),
    dagen: Math.max(1, Math.min(14, Math.round(opties.dagen ?? 7))),
    personen: Math.max(1, Math.min(20, Math.round(opties.personen ?? 2))),
    bron: opties.bron ?? SCHATTING,
    allergieen: opties.allergieen ?? [],
    dieet: opties.dieet ?? null,
    voorraad: opties.voorraad ?? [],
  };
  const { ok, onveilig, zonderPrijs } = beoordeel(kandidaten, o);
  const gekozen: Kandidaat[] = [];
  const over = [...ok];
  while (gekozen.length < o.dagen && over.length) {
    const al = new Set(gekozen.flatMap((k) => [...k.hoofd]));
    let beste = 0;
    let besteScore = Number.POSITIVE_INFINITY;
    over.forEach((k, i) => {
      const gedeeld = Math.min(3, [...k.hoofd].filter((x) => al.has(x)).length);
      const score = k.kost * (1 - 0.1 * gedeeld);
      if (
        score < besteScore - 1e-9 ||
        (Math.abs(score - besteScore) < 1e-9 && k.r.title.localeCompare(over[beste]!.r.title) < 0)
      ) {
        beste = i;
        besteScore = score;
      }
    });
    gekozen.push(over.splice(beste, 1)[0]!);
  }
  const telling = new Map<string, number>();
  for (const k of gekozen) for (const x of k.hoofd) telling.set(x, (telling.get(x) ?? 0) + 1);
  const hergebruik = [...telling]
    .filter(([, n]) => n >= 2)
    .map(([x]) => x)
    .sort();
  const keuzes: MenuKeuze[] = gekozen.map((k, i) => ({
    dag: i,
    recept: k.r,
    kostEur: Math.round(k.kost * 100) / 100,
    herkomst: k.herkomst,
    hergebruik: [...k.hoofd].filter((x) => hergebruik.includes(x)),
    inHuis: k.inHuis,
  }));
  const totaalEur = Math.round(keuzes.reduce((s, k) => s + k.kostEur * 100, 0)) / 100;
  const verschilEur = Math.round((totaalEur - o.budgetEur) * 100) / 100;
  const vol = keuzes.length === o.dagen;
  const haalbaar = vol && totaalEur <= o.budgetEur;
  const herkomst = herkomstVanTotaal(keuzes.map((k) => k.herkomst));
  let uitleg: string;
  if (!keuzes.length)
    uitleg =
      "Foodlo vond geen gerecht dat past bij je allergieën en eetstijl én genoeg gekende prijzen heeft.";
  else if (!vol)
    uitleg = `Foodlo vond maar ${keuzes.length} verschillende gerechten die passen (je vroeg ${o.dagen} dagen). Voeg recepten toe of kies minder dagen.`;
  else if (haalbaar)
    uitleg = `Past binnen je budget: ${euroTekst(totaalEur)} van ${euroTekst(o.budgetEur)} (${euroTekst(-verschilEur)} over).`;
  else
    uitleg = `Lukt niet binnen ${euroTekst(o.budgetEur)}. Het goedkoopste menu dat Foodlo vond, kost ${euroTekst(totaalEur)}: ${euroTekst(verschilEur)} te veel. Kies minder dagen of personen, of een hoger budget.`;
  return {
    keuzes,
    totaalEur,
    budgetEur: o.budgetEur,
    haalbaar,
    verschilEur,
    herkomst,
    dagenGevraagd: o.dagen,
    personen: o.personen,
    overgeslagen: { onveilig, zonderPrijs },
    hergebruik,
    uitleg,
  };
}

export type WinkelBron = {
  /** Winkelnaam zoals de gebruiker ze kent ("Colruyt", "Testwinkel"). */
  winkel: string;
  /** Prijzen van die winkel, met richtprijzen als aanvulling (zie `samengesteldeBron`). */
  bron: PrijsBron;
  /** Heeft de winkel ZELF een prijs voor dit ingrediënt (niet de richtprijs)? */
  heeftEigenPrijs: (ingredient: string) => boolean;
  test?: boolean;
};

export type WinkelMenu = {
  winkel: string;
  menu: BudgetMenu;
  /** Aandeel ingrediëntregels in dit menu met een prijs van de winkel zelf (0–1). */
  winkeldekking: number;
  test: boolean;
};

export type WinkelMenuVergelijking = {
  winkels: WinkelMenu[];
  /** Goedkoopste winkel, alleen als elke winkel ≥ 70 % eigen prijzen heeft en er verschil is. */
  beste: string | null;
  besparingEur: number | null;
  reden: string;
};

/**
 * Het goedkoopste weekmenu PER WINKEL (elk met de prijzen van die winkel, aangevuld met
 * richtprijzen), en eerlijk vergelijken. Testwinkels worden nooit "goedkoopste" naast echte prijzen.
 */
export function goedkoopsteMenuPerWinkel(
  kandidaten: readonly ReceptKandidaat[],
  winkels: readonly WinkelBron[],
  opties: Opties,
): WinkelMenuVergelijking {
  const lijst: WinkelMenu[] = winkels.map((w) => {
    const menu = stelBudgetmenuSamen(kandidaten, { ...opties, bron: w.bron });
    const regels = menu.keuzes.flatMap((k) =>
      k.recept.regels.filter((x) => !isBasis(x.name) && !k.inHuis.includes(x.name)),
    );
    const eigen = regels.filter((x) => w.heeftEigenPrijs(x.name)).length;
    return {
      winkel: w.winkel,
      menu,
      winkeldekking: regels.length ? eigen / regels.length : 0,
      test: !!w.test,
    };
  });
  const gesorteerd = [...lijst].sort((a, b) => a.menu.totaalEur - b.menu.totaalEur);
  let beste: string | null = null;
  let besparingEur: number | null = null;
  let reden: string;
  const gemengd = lijst.some((w) => w.test) && lijst.some((w) => !w.test);
  if (lijst.length < 2) reden = "Kies minstens twee winkels om te vergelijken.";
  else if (gemengd)
    reden = "Testprijzen en echte prijzen worden niet met elkaar vergeleken: geen winnaar.";
  else if (lijst.some((w) => w.winkeldekking < MIN_DEKKING))
    reden = `Niet genoeg eigen prijzen om eerlijk te vergelijken (minstens ${Math.round(MIN_DEKKING * 100)} % per winkel nodig): geen winnaar.`;
  else if (lijst.some((w) => w.menu.keuzes.length !== w.menu.dagenGevraagd))
    reden = "Niet elke winkel heeft een volledig menu: geen winnaar.";
  else if (gesorteerd[0]!.menu.totaalEur >= gesorteerd[gesorteerd.length - 1]!.menu.totaalEur)
    reden = "Even duur: geen winnaar.";
  else {
    beste = gesorteerd[0]!.winkel;
    besparingEur =
      Math.round(
        (gesorteerd[gesorteerd.length - 1]!.menu.totaalEur - gesorteerd[0]!.menu.totaalEur) * 100,
      ) / 100;
    reden = `Met de prijzen die Foodlo kent, is ${beste} het goedkoopst voor dit menu.`;
  }
  return { winkels: gesorteerd, beste, besparingEur, reden };
}
