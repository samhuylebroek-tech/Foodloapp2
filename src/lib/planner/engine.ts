/**
 * Slimme planner (P1) — de ene planning-engine van Foodlo.
 *
 * Vanavond-voorstellen (`beveelAan`), "Vul aan met voorstellen" (`vulAan`) en "Stel mijn week
 * samen" (`stelMenuSamen`) gebruiken dezelfde stappen:
 *
 *   harde filters → score → porties uit het aantal eters → kost → budgetcontrole → redenen
 *
 * Harde filters, in deze volgorde (de eerste twee worden nooit versoepeld):
 *  1. veiligheid: allergie, dieet, "liever niet", "Niet nu" (één regel voor heel Foodlo);
 *  2. eters: past voor iedereen die die dag meeëet (allergie en dieet per persoon);
 *  3. moment: ontbijt bij ontbijt, geen ontbijtgerecht als avondeten;
 *  4. apparatuur: je hebt wat het recept vraagt;
 *  5. tijd: klaar binnen de tijd van die dag ("Weinig tijd" = hooguit 30 min);
 *  6. ervaring: beginners krijgen geen moeilijke recepten;
 *  7. herhaling: geen gerecht twee keer binnen 7 dagen, niets wat al gepland staat.
 * Blijft er niets over, dan zegt de uitkomst welke filter het krapst was en of je die mag
 * versoepelen (nooit veiligheid of eters).
 *
 * Score: de bestaande beoordeling (`beoordeel`: voorraad en restjes alleen als ze geregistreerd
 * zijn, seizoen, weer, gewoonte, sterren, favorieten, Niet nu) plus variatie over de week (soort,
 * hoofdingrediënt, keuken), ingrediëntoverlap met de rest van de week, kost tegenover het budget
 * en "Feestelijk".
 *
 * Deterministisch: dezelfde invoer en dezelfde `seed` geven hetzelfde menu. Geen AI, geen
 * netwerk; allergieën en dieet blijven op het toestel.
 */
import {
  bekendeKost,
  budgetOordeel,
  kostMaaltijd,
  SCHATTING,
  type GerechtKost,
  type PrijsBron,
} from "@/lib/budget";
import type { Dieet } from "@/lib/kennismaking";
import { canoniekeNaam } from "@/lib/product-herkenning";
import { nietGeschikt, type EtersContext } from "@/lib/voorstel-eters";
import { isBasis } from "@/lib/voorraad-match";
import { soortVan, type Soortkeuze } from "@/lib/weekmenu-voorstel";
import type { Recipe } from "@/lib/types";
import { normaliseerTekst } from "@/lib/zoeken";
import { euro } from "@/lib/budget";
import { bepaalContext, type Context, type Weer } from "@/lib/intelligentie/context";
import type { OudInHuis } from "@/lib/intelligentie/gebruik-eerst";
import { dagenTussen, type Geschiedenis } from "@/lib/intelligentie/geschiedenis";
import {
  beoordeel,
  koudInDeKou,
  toegelaten,
  type Aanbeveling,
  type Invoer,
  type Kandidaat,
  type Reden,
} from "@/lib/intelligentie/voorstel";
import { kanMaken, type Apparaat, type Moeilijkheid, type Vereiste } from "./apparatuur";
import type { Kookervaring } from "./profiel";

// ---------------------------------------------------------------- typen

/**
 * A-001 — waar een kandidaat vandaan komt. Eigen recepten (en die van je gezin) krijgen voorrang;
 * de Foodlo-keuken en recepten van makers die je volgt vullen aan, met een label. Dezelfde harde
 * filters (allergie, dieet, mee-eters, apparatuur, tijd) gelden voor elke bron.
 */
export type KandidaatBron =
  | { soort: "eigen" }
  | { soort: "catalogus" }
  | { soort: "maker"; maker: string; handle?: string | undefined };

/** Voorrang voor je eigen recepten; een gevolgde maker een beetje boven de catalogus. */
export const BRON_VOORRANG: Record<KandidaatBron["soort"], number> = {
  eigen: 3,
  maker: 1,
  catalogus: 0,
};

/** Het label bij een voorstel dat niet uit je eigen kookboek komt (null = eigen recept). */
export function bronLabel(bron: KandidaatBron | undefined): string | null {
  if (!bron || bron.soort === "eigen") return null;
  if (bron.soort === "maker") return `Van ${bron.maker}`;
  return "Nieuw voor jou";
}

export type PlanKandidaat = Kandidaat & {
  /** Waar het recept vandaan komt; weggelaten = je eigen kookboek. */
  bron?: KandidaatBron | undefined;
  /** Voor hoeveel personen het recept geschreven is. */
  servings?: number | null | undefined;
  /** Ingrediënten met hoeveelheden (voor kost en porties). */
  regels?: readonly { name: string; quantity: number | null; unit: string }[] | undefined;
  /** Apparatuur (groepen "één van"); leeg = niets bijzonders. */
  vereist?: readonly Vereiste[] | undefined;
  moeilijkheid?: Moeilijkheid | undefined;
};

export type DagChip = "weinig-tijd" | "niet-thuis" | "feestelijk" | "restjes";

export const CHIPS: { id: DagChip; label: string }[] = [
  { id: "weinig-tijd", label: "Weinig tijd" },
  { id: "niet-thuis", label: "Niet thuis" },
  { id: "feestelijk", label: "Feestelijk" },
  { id: "restjes", label: "Restjesdag" },
];

/** "Weinig tijd" betekent: hooguit zoveel minuten. */
export const WEINIG_TIJD = 30;

export type PlanDag = {
  datum: string;
  /** "avondeten", "ontbijt", "middageten" … Weggelaten = elk maaltijdgerecht. */
  moment?: string | undefined;
  /** Porties: het aantal mensen dat meeëet (plus gasten). */
  personen?: number | undefined;
  /** Wie eet mee (veiligheid per persoon). Weggelaten = alleen jouw eigen regels. */
  eters?: EtersContext | null | undefined;
  /** 0 = maakt niet uit. */
  maxMinuten?: number | undefined;
  chips?: readonly DagChip[] | undefined;
  soort?: Soortkeuze | undefined;
  weer?: Weer | null | undefined;
  /** Een eigen context (Vanavond: het echte uur). Anders: die dag om 17 u. */
  context?: Context | undefined;
};

export type Filter =
  "veiligheid" | "eters" | "moment" | "apparatuur" | "tijd" | "ervaring" | "herhaling";

/** Deze filters mag je versoepelen; veiligheid en eters nooit. */
export const VERSOEPELBAAR: readonly Filter[] = ["apparatuur", "tijd", "ervaring", "herhaling"];

export const FILTER_TEKST: Record<Filter, { waarom: string; versoepel: string | null }> = {
  veiligheid: {
    waarom: "Geen van je recepten past bij je allergieën, dieet of 'liever niet'.",
    versoepel: null,
  },
  eters: {
    waarom: "Geen van je recepten past voor iedereen die meeëet.",
    versoepel: null,
  },
  moment: { waarom: "Je hebt geen recepten voor dit moment van de dag.", versoepel: null },
  apparatuur: {
    waarom: "De recepten die passen, vragen een toestel dat je niet hebt.",
    versoepel: "Toon ook recepten voor andere toestellen",
  },
  tijd: {
    waarom: "Geen recept dat past, is op tijd klaar.",
    versoepel: "Mag het wat langer duren",
  },
  ervaring: {
    waarom: "De recepten die passen, zijn moeilijk voor een beginner.",
    versoepel: "Toon ook moeilijkere recepten",
  },
  herhaling: {
    waarom: "Alle passende recepten staan deze week al op het menu.",
    versoepel: "Mag een gerecht twee keer in de week",
  },
};

export type PlanContext = {
  dagen: readonly PlanDag[];
  kandidaten: readonly PlanKandidaat[];
  /** Je eigen regels (toestel + account). */
  allergieen?: readonly string[] | undefined;
  dieet?: Dieet | undefined;
  vermijd?: string | undefined;
  nietNu?: readonly string[] | undefined;
  /** Wat je hebt. Weggelaten = geen apparatuurfilter. */
  apparatuur?: readonly Apparaat[] | null | undefined;
  kookervaring?: Kookervaring | null | undefined;
  /** Alleen wat geregistreerd is; onbekend = niet in huis. */
  voorraad?: readonly string[] | undefined;
  oudInHuis?: OudInHuis[] | undefined;
  onlangsGekocht?: string[] | undefined;
  geschiedenis?: Geschiedenis | undefined;
  sterren?: Record<string, number> | undefined;
  favorieten?: string[] | undefined;
  /** Weekbudget in euro (schatting). Bij meerdere weken geldt het per 7 dagen. */
  budget?: number | null | undefined;
  /** Recept-ids die al gepland staan (komen niet opnieuw). */
  alGepland?: ReadonlySet<string> | undefined;
  /** Wat al vastligt in de periode (bestaande maaltijden): telt mee voor variatie. */
  vast?: readonly { datum: string; recipeId: string }[] | undefined;
  /**
   * A-010 — wat in de weken vóór deze periode op het menu stond (je weekmenu, hoogstens
   * `VARIATIE_DAGEN` terug): niet steeds hetzelfde gerecht of eiwit over 2 à 3 weken.
   */
  verleden?: readonly { datum: string; recipeId: string }[] | undefined;
  /** Per slot (datum|moment): recepten die niet (meer) mogen (al getoond, weggeklikt). */
  uitgesloten?: Readonly<Record<string, readonly string[]>> | undefined;
  versoepel?: readonly Filter[] | undefined;
  /**
   * "Ander voorstel": per slot wat al eens voorgesteld werd. Zachte regel (lager, niet verboden),
   * zodat de week echt anders wordt zonder lege dagen.
   */
  eerderGetoond?: Readonly<Record<string, readonly string[]>> | undefined;
  /** Met een seed: kleine vaste variatie tussen gelijkwaardige gerechten ("Opnieuw"). */
  seed?: number | undefined;
  prijsBron?: PrijsBron | undefined;
};

export type DagKeuze = Aanbeveling & {
  kandidaat: PlanKandidaat;
  personen: number;
  kost: GerechtKost | null;
  minuten: number;
};

export type DagUitkomst = {
  datum: string;
  moment: string | undefined;
  status: "gekozen" | "niet-thuis" | "restjes" | "leeg";
  keuze?: DagKeuze | undefined;
  /** Bij "leeg": de filter waarna niets overbleef. */
  krapste?: Filter | undefined;
};

export type MenuVoorstel = {
  dagen: DagUitkomst[];
  kost: { totaal: number; geschat: number; nietGeschat: number };
  /** Per 7 dagen, als er een budget is. */
  budget: { bedrag: number; status: "binnen" | "bijna" | "over"; verschil: number } | null;
};

// ---------------------------------------------------------------- hulp

export const sleutelVan = (d: Pick<PlanDag, "datum" | "moment">) => `${d.datum}|${d.moment ?? ""}`;

const ONTBIJT = /ontbijt|brunch/;
const isOntbijtMoment = (m: string | undefined) => !!m && ONTBIJT.test(m);
const isOntbijtGerecht = (k: Kandidaat) =>
  k.category === "ontbijt" || k.tags.some((t) => ONTBIJT.test(normaliseerTekst(t)));

const FEEST = ["feest", "feestelijk", "kerst", "verjaardag", "gourmet", "fondue", "luxe", "wild"];
const KEUKENS = [
  "belgisch",
  "italiaans",
  "frans",
  "grieks",
  "spaans",
  "aziatisch",
  "indisch",
  "thais",
  "japans",
  "chinees",
  "mexicaans",
  "marokkaans",
];
const WEEKDAG = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];

function soortVanKandidaat(k: Kandidaat) {
  return soortVan(
    { title: k.title, description: "", tags: k.tags } as unknown as Recipe,
    k.ingredienten,
  );
}

function hoofdingredient(k: Kandidaat): string | null {
  for (const n of k.ingredienten) if (n.trim() && !isBasis(n)) return canoniekeNaam(n) || null;
  return null;
}

function keukenVan(k: Kandidaat): string | null {
  const tags = k.tags.map((t) => normaliseerTekst(t));
  return KEUKENS.find((w) => tags.includes(w)) ?? null;
}

/** Het eiwit van een gerecht (variatie: niet twee avonden na elkaar hetzelfde). */
const EIWITTEN: [string, string[]][] = [
  ["kip", ["kip", "kippen", "kalkoen"]],
  ["rund", ["rund", "gehakt", "stoofvlees", "stoverij", "biefstuk", "steak"]],
  ["varken", ["varken", "spek", "hesp", "ham", "worst", "braadworst"]],
  ["vis", ["vis", "zalm", "kabeljauw", "tonijn", "makreel", "scampi", "garnaal", "witvis"]],
  ["peulvrucht", ["linzen", "kikkererwten", "bonen", "erwten"]],
  ["tofu", ["tofu", "tempeh"]],
  ["ei", ["eieren", "ei", "omelet", "shakshuka"]],
];
export function eiwitVan(k: Kandidaat): string | null {
  const tekst = ` ${normaliseerTekst([k.title, ...k.ingredienten].join(" "))} `;
  for (const [eiwit, woorden] of EIWITTEN)
    if (woorden.some((w) => tekst.includes(` ${w}`))) return eiwit;
  return null;
}

function productenVan(k: Kandidaat): Set<string> {
  return new Set(
    k.ingredienten
      .filter((n) => n.trim() && !isBasis(n))
      .map((n) => canoniekeNaam(n))
      .filter(Boolean),
  );
}

// ---------------------------------------------------------------- variatie over weken (A-010)

/** Zo ver kijkt de planner terug voor variatie: drie weken. */
export const VARIATIE_DAGEN = 21;
/** Hetzelfde eiwit vaker dan dit in 14 dagen, dan zakt het (± 1,5 keer per week is gewoon). */
export const EIWIT_PER_TWEE_WEKEN = 3;

const EIWIT_NAAM: Record<string, string> = {
  kip: "kip",
  rund: "rundvlees",
  varken: "varkensvlees",
  vis: "vis",
  peulvrucht: "peulvruchten",
  tofu: "tofu",
  ei: "eiergerecht",
};

export type Variatie = { punten: number; reden: Reden | null };

/**
 * A-010 — variatie over 2 à 3 weken: hetzelfde gerecht dat de voorbije 3 weken al op het menu
 * stond, zakt (hoe recenter, hoe meer); een eiwit dat de voorbije 14 dagen al vaak op het menu
 * stond ook. Een eiwit dat al twee weken niet meer op het menu stond, krijgt een klein duwtje met
 * die reden. `eerder` = je vorige weken én wat in deze periode al gekozen is. Zachte regel: een
 * dag blijft nooit leeg door variatie.
 */
export function variatieOverWeken(
  k: Kandidaat,
  datum: string,
  eerder: readonly { datum: string; kandidaat: Kandidaat }[],
): Variatie {
  const voor = eerder
    .map((g) => ({ ...g, d: dagenTussen(g.datum, datum) }))
    .filter((g) => g.d >= 1 && g.d <= VARIATIE_DAGEN);
  if (!voor.length) return { punten: 0, reden: null };
  let punten = 0;
  const titel = normaliseerTekst(k.title);
  const zelfde = voor
    .filter((g) => g.kandidaat.id === k.id || normaliseerTekst(g.kandidaat.title) === titel)
    .sort((a, b) => a.d - b.d)[0];
  // BUG-241 (M7): ook na 15–21 dagen sterk genoeg; een gepland catalogusgerecht wordt je eigen
  // kopie (+3 voorrang) en kwam anders na 2,5 week toch terug.
  if (zelfde) punten -= zelfde.d <= 14 ? 10 : 8;
  const eiwit = eiwitVan(k);
  if (!eiwit) return { punten, reden: null };
  const veertien = voor.filter((g) => g.d <= 14);
  const n = veertien.filter((g) => eiwitVan(g.kandidaat) === eiwit).length;
  if (n >= EIWIT_PER_TWEE_WEKEN) punten -= 2 * (n - EIWIT_PER_TWEE_WEKEN + 1);
  const metEiwit = veertien.filter((g) => eiwitVan(g.kandidaat)).length;
  // Alleen "al twee weken" zeggen als je menu echt twee weken teruggaat.
  const tweeWeken = voor.some((g) => g.d >= 12);
  if (n === 0 && metEiwit >= 4 && tweeWeken && !zelfde) {
    punten += 1.5;
    return {
      punten,
      reden: {
        soort: "eigen",
        tekst: `Afwisseling: al twee weken geen ${EIWIT_NAAM[eiwit] ?? eiwit}`,
        gewicht: 1.5,
      },
    };
  }
  return { punten, reden: null };
}

const VERLEDEN = new WeakMap<object, WeakMap<object, Gekozen[]>>();

/** De vorige weken als gekozen gerechten (alleen recepten die de planner kent). */
function verledenVan(ctx: PlanContext): Gekozen[] {
  if (!ctx.verleden?.length) return [];
  let perKandidaten = VERLEDEN.get(ctx.kandidaten);
  if (!perKandidaten) VERLEDEN.set(ctx.kandidaten, (perKandidaten = new WeakMap()));
  const bewaard = perKandidaten.get(ctx.verleden);
  if (bewaard) return bewaard;
  const per = new Map(ctx.kandidaten.map((k) => [k.id, k]));
  const uit = ctx.verleden
    .map((v) => {
      const k = per.get(v.recipeId);
      return k ? { datum: v.datum, kandidaat: k } : null;
    })
    .filter((x): x is Gekozen => !!x);
  perKandidaten.set(ctx.verleden, uit);
  return uit;
}

/** Kleine vaste variatie (0 … 0,6) per recept en dag: geen Math.random, dus herhaalbaar. */
function ruis(seed: number, id: string, datum: string): number {
  let h = 2166136261 ^ seed;
  for (const c of `${id}|${datum}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (((h >>> 0) % 1000) / 1000) * 0.6;
}

function grensVoor(dag: PlanDag): number {
  const max = dag.maxMinuten ?? 0;
  if (dag.chips?.includes("weinig-tijd")) return max > 0 ? Math.min(max, WEINIG_TIJD) : WEINIG_TIJD;
  return max;
}

function personenVan(dag: PlanDag): number {
  const p = dag.personen ?? (dag.eters?.eters.length || 0);
  return p > 0 ? Math.min(50, Math.round(p)) : 1;
}

export function kostVoor(
  k: PlanKandidaat,
  personen: number,
  bron: PrijsBron = SCHATTING,
): GerechtKost | null {
  // Eén kostenbron (budget.ts): zelfde schaalregel als de budgetkaart en de lijst.
  return kostMaaltijd(k.regels, k.servings, personen, bron);
}

/** Zelfde regel als de budgetkaart: zie `budget.ts`. */
export { bekendeKost };

// ---------------------------------------------------------------- harde filters

type Gekozen = { datum: string; kandidaat: PlanKandidaat };

const FILTERS: Filter[] = [
  "veiligheid",
  "eters",
  "moment",
  "apparatuur",
  "tijd",
  "ervaring",
  "herhaling",
];

function slaagt(
  f: Filter,
  k: PlanKandidaat,
  dag: PlanDag,
  ctx: PlanContext,
  gekozen: readonly Gekozen[],
): boolean {
  switch (f) {
    case "veiligheid":
      return toegelaten(k, {
        voorkeur: { maxMinuten: 0, soort: null, vermijd: ctx.vermijd ?? "", dieet: ctx.dieet },
        ...(ctx.allergieen ? { allergieen: [...ctx.allergieen] } : {}),
        ...(ctx.nietNu ? { nietNu: [...ctx.nietNu] } : {}),
      });
    case "eters":
      return !dag.eters || (!nietGeschikt(k, dag.eters) && !onzekerBuitenKookboek(k, dag.eters));
    case "moment":
      if (!dag.moment) return true;
      return isOntbijtMoment(dag.moment) ? isOntbijtGerecht(k) : k.category !== "ontbijt";
    case "apparatuur":
      return !ctx.apparatuur || kanMaken(k.vereist ?? [], ctx.apparatuur);
    case "tijd": {
      const grens = grensVoor(dag);
      // Onbekende tijd telt niet als snel.
      return grens <= 0 || (k.minuten > 0 && k.minuten <= grens);
    }
    case "ervaring":
      return ctx.kookervaring !== "beginner" || k.moeilijkheid !== "moeilijk";
    case "herhaling": {
      if (ctx.alGepland?.has(k.id)) return false;
      if (ctx.uitgesloten?.[sleutelVan(dag)]?.includes(k.id)) return false;
      return !gekozen.some(
        (g) => g.kandidaat.id === k.id && Math.abs(dagenTussen(g.datum, dag.datum)) < 7,
      );
    }
  }
}

/**
 * A-001 — veilig met nieuwe recepten: een mee-eter wiens voorkeuren je niet mag lezen, wordt voor
 * je eigen recepten door de server beoordeeld (per recept-id). Voor een recept buiten je kookboek
 * (catalogus, maker) bestaat dat oordeel nog niet: dan stelt Foodlo het die dag niet voor. Liever
 * een eigen recept dan een gok. M3 (A-053): ook voor een gezinslid zónder account dat door iemand
 * anders beheerd wordt en niet deelt (vroeger telde alleen een lid met account).
 */
export function onzekerBuitenKookboek(k: PlanKandidaat, eters: EtersContext): boolean {
  if (!k.bron || k.bron.soort === "eigen") return false;
  return eters.eters.some(
    (e) =>
      // Met account, of beheerd door iemand anders: "geen gegevens" betekent "niet te lezen".
      // Een lid dat je zelf beheert zonder voorkeuren heeft gewoon geen regels.
      (!!e.user_id || (!!e.beheerder_id && e.beheerder_id !== eters.kijkerId)) &&
      e.user_id !== eters.kijkerId &&
      !eters.voeding.get(e.id) &&
      eters.server?.[k.id]?.get(e.id) === undefined,
  );
}

/**
 * De keukenfilters van de engine (apparatuur, kookervaring), voor voorstellen buiten "Stel mijn
 * week samen" ("Laat Foodlo kiezen"): zelfde regel, één plek.
 */
export function pastInKeuken(
  k: PlanKandidaat,
  ctx: Pick<PlanContext, "apparatuur" | "kookervaring">,
): boolean {
  const c = ctx as PlanContext;
  const dag = { datum: "" } as PlanDag;
  return slaagt("apparatuur", k, dag, c, []) && slaagt("ervaring", k, dag, c, []);
}

/**
 * A-003 — waarom een dag leeg bleef, in getallen: hoeveel recepten er (zonder de regel "niet
 * twee keer") passen, en voor wie van de mee-eters het krapst is. Alleen namen en aantallen,
 * nooit de reden (allergie of dieet blijft privé).
 */
export type LegeDagUitleg = {
  totaal: number;
  passend: number;
  krapsteEter: { naam: string; passend: number } | null;
};

export function legeDagUitleg(ctx: PlanContext, dag: PlanDag): LegeDagUitleg {
  const totaal = ctx.kandidaten.length;
  const passend = filterVoorDag(
    { ...ctx, versoepel: [...new Set([...(ctx.versoepel ?? []), "herhaling" as const])] },
    dag,
  ).over.length;
  let krapsteEter: { naam: string; passend: number } | null = null;
  const eters = dag.eters?.eters ?? [];
  if (eters.length > 1) {
    for (const e of eters) {
      const alleen = { ...dag.eters!, eters: [e] };
      const n = ctx.kandidaten.filter((k) => !nietGeschikt(k, alleen)).length;
      if (n < totaal && (!krapsteEter || n < krapsteEter.passend))
        krapsteEter = { naam: e.naam, passend: n };
    }
  }
  return { totaal, passend, krapsteEter };
}

/** Wat de harde filters overlaten, en anders de filter waarna niets overbleef. */
export function filterVoorDag(
  ctx: PlanContext,
  dag: PlanDag,
  gekozen: readonly Gekozen[] = [],
): { over: PlanKandidaat[]; krapste: Filter | null } {
  let over = [...ctx.kandidaten];
  for (const f of FILTERS) {
    if (ctx.versoepel?.includes(f) && VERSOEPELBAAR.includes(f)) continue;
    const na = over.filter((k) => slaagt(f, k, dag, ctx, gekozen));
    if (!na.length) return { over: [], krapste: f };
    over = na;
  }
  return { over, krapste: null };
}

// ---------------------------------------------------------------- score

function contextVan(dag: PlanDag): Context {
  return dag.context ?? bepaalContext(new Date(`${dag.datum}T17:00:00`), dag.weer ?? null);
}

const GEEN_GESCHIEDENIS: Geschiedenis = { laatst: {}, komend: new Set(), minutenPerWeekdag: {} };

function invoerVoor(ctx: PlanContext, dag: PlanDag): Invoer {
  return {
    kandidaten: [],
    context: contextVan(dag),
    voorraad: [...(ctx.voorraad ?? [])],
    ...(ctx.oudInHuis ? { oudInHuis: ctx.oudInHuis } : {}),
    ...(ctx.onlangsGekocht ? { onlangsGekocht: ctx.onlangsGekocht } : {}),
    geschiedenis: ctx.geschiedenis ?? GEEN_GESCHIEDENIS,
    ...(ctx.sterren ? { sterren: ctx.sterren } : {}),
    ...(ctx.favorieten ? { favorieten: ctx.favorieten } : {}),
    voorkeur: {
      // "Feestelijk": geen haast, de gewone kooktijd van die weekdag telt niet.
      maxMinuten: dag.chips?.includes("feestelijk") ? 0 : grensVoor(dag),
      soort: dag.soort ?? null,
      vermijd: ctx.vermijd ?? "",
      dieet: ctx.dieet,
    },
  };
}

type Gescoord = DagKeuze;

function scoor(
  k: PlanKandidaat,
  dag: PlanDag,
  ctx: PlanContext,
  gekozen: readonly Gekozen[],
  doelPerMaaltijd: number | null,
): Gescoord {
  const a = beoordeel(k, invoerVoor(ctx, dag));
  let score = a.score;
  const extra: Reden[] = [];
  const c = contextVan(dag);

  // Variatie over de week: niet twee dagen na elkaar dezelfde soort, niet steeds hetzelfde
  // hoofdingrediënt of dezelfde keuken.
  const dichtbij = gekozen.filter((g) => Math.abs(dagenTussen(g.datum, dag.datum)) <= 6);
  if (dichtbij.length) {
    const soort = soortVanKandidaat(k);
    const gisteren = gekozen.find((g) => dagenTussen(g.datum, dag.datum) === 1);
    if (gisteren && soortVanKandidaat(gisteren.kandidaat) === soort) score -= 3;
    // Niet twee dagen na elkaar hetzelfde eiwit of dezelfde keuken (M1).
    const eiwit = eiwitVan(k);
    if (gisteren && eiwit && eiwitVan(gisteren.kandidaat) === eiwit) score -= 3;
    const keukenNu = keukenVan(k);
    if (gisteren && keukenNu && keukenVan(gisteren.kandidaat) === keukenNu) score -= 2;
    // Niet de hele week soep of salade: hoogstens twee per week zonder straf.
    if (k.category && k.category !== "hoofdgerecht") {
      const zelfdeSoort = dichtbij.filter((g) => g.kandidaat.category === k.category).length;
      if (zelfdeSoort >= 2) score -= 4 * (zelfdeSoort - 1);
      if (gisteren?.kandidaat.category === k.category) score -= 3;
    }
    const hoofd = hoofdingredient(k);
    if (hoofd && dichtbij.some((g) => hoofdingredient(g.kandidaat) === hoofd)) score -= 4;
    const keuken = keukenVan(k);
    if (keuken && dichtbij.filter((g) => keukenVan(g.kandidaat) === keuken).length >= 2) score -= 2;
    // Ingrediëntoverlap: wat je toch koopt, twee keer gebruiken (minder verspilling).
    const eigen = productenVan(k);
    const gedeeld = new Map<string, string>();
    for (const g of dichtbij)
      for (const p of productenVan(g.kandidaat))
        if (eigen.has(p) && !gedeeld.has(p)) gedeeld.set(p, g.datum);
    if (gedeeld.size) {
      const punten = Math.min(gedeeld.size * 1.5, 4.5);
      score += punten;
      const [product, datum] = [...gedeeld.entries()][0]!;
      const wd = WEEKDAG[(new Date(`${datum}T12:00:00`).getDay() + 6) % 7];
      extra.push({
        soort: "voorraad",
        tekst: `Gebruikt ook de ${product} van ${wd}`,
        gewicht: punten,
      });
    }
  }

  // A-010: variatie over 2 à 3 weken (je vorige weken en wat deze periode al gekozen is).
  if (ctx.verleden?.length) {
    const v = variatieOverWeken(k, dag.datum, [...verledenVan(ctx), ...gekozen]);
    score += v.punten;
    if (v.reden) extra.push(v.reden);
  }

  // A-001: je eigen recepten eerst; de catalogus en makers vullen aan.
  score += BRON_VOORRANG[k.bron?.soort ?? "eigen"];
  // Lunchgerechten passen beter 's middags dan als avondeten.
  const lunch = k.tags.some((t) => normaliseerTekst(t) === "lunch");
  if (lunch && dag.moment && /middag|lunch/.test(dag.moment)) score += 3;
  else if (lunch && (!dag.moment || dag.moment === "avondeten")) score -= 1;

  // Porties en kost.
  const personen = personenVan(dag);
  const kost = kostVoor(k, personen, ctx.prijsBron);
  const bekend = bekendeKost(kost);
  if (doelPerMaaltijd !== null) {
    if (bekend === null) score -= 1;
    else if (bekend > doelPerMaaltijd)
      score -= Math.min(10, ((bekend - doelPerMaaltijd) / doelPerMaaltijd) * 6);
    else if (bekend <= doelPerMaaltijd * 0.8) {
      score += 2;
      extra.push({ soort: "eigen", tekst: `Past in je budget (≈ ${euro(bekend)})`, gewicht: 2 });
    }
  }

  // Feestelijk.
  if (dag.chips?.includes("feestelijk")) {
    const tekst = normaliseerTekst([k.title, ...k.tags].join(" "));
    if (FEEST.some((w) => tekst.includes(w))) {
      score += 6;
      extra.push({
        soort: "feest",
        tekst: `Iets feestelijks voor ${WEEKDAG[c.weekdag]}`,
        gewicht: 6,
      });
    } else if (k.minuten >= 45) score += 1;
  }

  // Ervaring: een beginner liever iets eenvoudigs.
  if (ctx.kookervaring === "beginner" && k.moeilijkheid === "gemiddeld") score -= 2;
  if (ctx.kookervaring === "beginner" && k.moeilijkheid === "makkelijk")
    extra.push({ soort: "eigen", tekst: "Eenvoudig om te maken", gewicht: 1 });

  // Tijd binnen de grens van die dag zeggen (de reden "Klaar in … min" komt uit beoordeel).
  if (ctx.seed !== undefined) score += ruis(ctx.seed, k.id, dag.datum);
  if (ctx.eerderGetoond?.[sleutelVan(dag)]?.includes(k.id)) score -= 8;

  const redenen = [...a.redenen, ...extra].sort((x, y) => y.gewicht - x.gewicht);
  // Dezelfde soort reden niet twee keer (bv. twee keer voorraad).
  const uniek: Reden[] = [];
  for (const r of redenen) if (!uniek.some((u) => u.tekst === r.tekst)) uniek.push(r);
  return {
    ...a,
    score,
    redenen: uniek.slice(0, 3),
    kandidaat: k,
    personen,
    kost,
    minuten: k.minuten,
  };
}

function metReden(a: Gescoord): Gescoord {
  if (a.redenen.length) return a;
  const bron = a.kandidaat.bron;
  const tekst =
    !bron || bron.soort === "eigen"
      ? "Uit je eigen recepten"
      : bron.soort === "maker"
        ? `Een recept van ${bron.maker}, die je volgt`
        : "Nieuw voor jou, uit de Foodlo-keuken";
  return { ...a, redenen: [{ soort: "eigen", tekst, gewicht: 0 }] };
}

/** Alle toegelaten gerechten voor één dag, beste eerst. */
export function rangschikDag(
  ctx: PlanContext,
  dag: PlanDag,
  gekozen: readonly Gekozen[] = [],
  doelPerMaaltijd: number | null = null,
): { lijst: Gescoord[]; krapste: Filter | null } {
  const { over, krapste } = filterVoorDag(ctx, dag, gekozen);
  const lijst = over
    .map((k) => metReden(scoor(k, dag, ctx, gekozen, doelPerMaaltijd)))
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return { lijst, krapste };
}

/**
 * Een gerecht dat al vastligt (bv. al gepland) als keuze: porties, kost en redenen, zonder de
 * filters (die bepalen alleen wat Foodlo zélf voorstelt).
 */
export function keuzeVoor(ctx: PlanContext, k: PlanKandidaat, dag: PlanDag): DagKeuze {
  return metReden(scoor(k, dag, ctx, [], null));
}

/** Een menu uit vaste keuzes (bv. je huidige week), met totalen. */
export function menuUit(
  dagen: readonly { dag: PlanDag; keuze: DagKeuze }[],
  budget: number | null | undefined,
): MenuVoorstel {
  const uit: DagUitkomst[] = dagen.map((d) => ({
    datum: d.dag.datum,
    moment: d.dag.moment,
    status: "gekozen",
    keuze: d.keuze,
  }));
  return { dagen: uit, ...totalen(uit, budget) };
}

// ---------------------------------------------------------------- het menu

function telBareDagen(dagen: readonly PlanDag[]) {
  return dagen.filter((d) => !d.chips?.includes("niet-thuis") && !d.chips?.includes("restjes"))
    .length;
}

function doelVoor(ctx: PlanContext): number | null {
  if (!ctx.budget || ctx.budget <= 0) return null;
  const n = telBareDagen(ctx.dagen);
  if (!n) return null;
  // Budget per 7 dagen; bij één maaltijd per dag is dat budget / 7 per maaltijd. Meer momenten
  // per dag (ontbijt, lunch) delen hetzelfde budget.
  const perDag = new Map<string, number>();
  for (const d of ctx.dagen) perDag.set(d.datum, (perDag.get(d.datum) ?? 0) + 1);
  const gemiddeldPerDag = n / Math.max(1, perDag.size);
  return ctx.budget / 7 / Math.max(1, gemiddeldPerDag);
}

/** Totale kost en budgetoordeel van een menu (opnieuw te berekenen na elke wissel). */
export function totalen(
  dagen: readonly DagUitkomst[],
  budget: number | null | undefined,
): Pick<MenuVoorstel, "kost" | "budget"> {
  let totaal = 0;
  let geschat = 0;
  let nietGeschat = 0;
  for (const d of dagen) {
    if (!d.keuze) continue;
    const b = bekendeKost(d.keuze.kost);
    if (b === null) nietGeschat++;
    else {
      geschat++;
      totaal += b;
    }
  }
  totaal = Math.round(totaal * 100) / 100;
  if (!budget || budget <= 0) return { kost: { totaal, geschat, nietGeschat }, budget: null };
  // Meerdere weken: vergelijk met het budget voor die periode.
  const datums = dagen.map((d) => d.datum).sort();
  const periode =
    datums.length > 1
      ? Math.max(1, Math.ceil((dagenTussen(datums[0]!, datums.at(-1)!) + 1) / 7))
      : 1;
  const o = budgetOordeel(totaal, budget * periode);
  return {
    kost: { totaal, geschat, nietGeschat },
    budget: { bedrag: budget * periode, status: o.status, verschil: o.verschil },
  };
}

/**
 * Stelt het menu samen: per dag (en moment) één gerecht, in datumvolgorde. Wat al vastligt
 * (`vast`) telt mee voor variatie en overlap.
 */
export function stelMenuSamen(ctx: PlanContext): MenuVoorstel {
  const doel = doelVoor(ctx);
  const gekozen: Gekozen[] = (ctx.vast ?? [])
    .map((v) => {
      const k = ctx.kandidaten.find((x) => x.id === v.recipeId);
      return k ? { datum: v.datum, kandidaat: k } : null;
    })
    .filter((x): x is Gekozen => !!x);
  const volgorde = [...ctx.dagen].sort(
    (a, b) => a.datum.localeCompare(b.datum) || momentRang(a.moment) - momentRang(b.moment),
  );
  const uit = new Map<string, DagUitkomst>();
  for (const dag of volgorde) {
    const basis = { datum: dag.datum, moment: dag.moment };
    if (dag.chips?.includes("niet-thuis")) {
      uit.set(sleutelVan(dag), { ...basis, status: "niet-thuis" });
      continue;
    }
    if (dag.chips?.includes("restjes")) {
      uit.set(sleutelVan(dag), { ...basis, status: "restjes" });
      continue;
    }
    const { lijst, krapste } = rangschikDag(ctx, dag, gekozen, doel);
    const keuze = lijst[0];
    if (!keuze) {
      uit.set(sleutelVan(dag), { ...basis, status: "leeg", krapste: krapste ?? "herhaling" });
      continue;
    }
    gekozen.push({ datum: dag.datum, kandidaat: keuze.kandidaat });
    uit.set(sleutelVan(dag), { ...basis, status: "gekozen", keuze });
  }
  const dagen = ctx.dagen.map((d) => uit.get(sleutelVan(d))!);
  return { dagen, ...totalen(dagen, ctx.budget) };
}

const MOMENTEN = ["ontbijt", "middageten", "lunch", "tussendoor", "avondeten"];
function momentRang(m: string | undefined) {
  const i = MOMENTEN.indexOf(m ?? "avondeten");
  return i < 0 ? 9 : i;
}

// ---------------------------------------------------------------- alternatieven

export type AlternatiefSoort = "goedkoper" | "sneller" | "past-beter";

export const ALTERNATIEF_LABEL: Record<AlternatiefSoort, string> = {
  goedkoper: "Goedkoper",
  sneller: "Sneller",
  "past-beter": "Past beter",
};

/** Waarom er geen alternatief is (in gewone taal). */
export const GEEN_ALTERNATIEF: Record<AlternatiefSoort, string> = {
  goedkoper: "Geen goedkoper gerecht dat voor iedereen past.",
  sneller: "Geen sneller gerecht dat voor iedereen past.",
  "past-beter": "Dit gerecht past al het best.",
};

/**
 * Eén alternatief voor één dag, via dezelfde filters (dus dezelfde veiligheid) en dezelfde score.
 * De andere dagen van het menu tellen mee voor variatie. `getoond`: al bekeken voor deze dag.
 */
export function alternatief(
  ctx: PlanContext,
  menu: MenuVoorstel,
  index: number,
  soort: AlternatiefSoort,
  getoond: readonly string[] = [],
): DagKeuze | null {
  const huidig = menu.dagen[index];
  const dag = ctx.dagen[index];
  if (!huidig || !dag || huidig.status === "niet-thuis" || huidig.status === "restjes") return null;
  const gekozen: Gekozen[] = menu.dagen
    .filter((d, i) => i !== index && d.keuze)
    .map((d) => ({ datum: d.datum, kandidaat: d.keuze!.kandidaat }));
  const { lijst } = rangschikDag(ctx, dag, gekozen, doelVoor(ctx));
  const nu = huidig.keuze;
  const anders = lijst.filter((k) => k.id !== nu?.id && !getoond.includes(k.id));
  if (!nu) return anders[0] ?? null;
  if (soort === "goedkoper") {
    const prijs = bekendeKost(nu.kost);
    if (prijs === null) return null;
    const goedkoper = anders.filter((k) => {
      const p = bekendeKost(k.kost);
      return p !== null && p < prijs - 0.005;
    });
    // A-009: liever geen koude salade op een koude dag, als er een warm goedkoper gerecht is.
    const c = contextVan(dag);
    return goedkoper.find((k) => !koudInDeKou(k.kandidaat, c)) ?? goedkoper[0] ?? null;
  }
  if (soort === "sneller") {
    if (nu.minuten <= 0) return null;
    return anders.find((k) => k.minuten > 0 && k.minuten < nu.minuten) ?? null;
  }
  return anders[0] ?? null;
}

/** Het menu met op één dag een ander gerecht (totalen opnieuw berekend). */
export function vervangDag(
  menu: MenuVoorstel,
  index: number,
  keuze: DagKeuze,
  budget: number | null | undefined,
): MenuVoorstel {
  const dagen = menu.dagen.map((d, i) =>
    i === index ? { ...d, status: "gekozen" as const, keuze, krapste: undefined } : d,
  );
  return { dagen, ...totalen(dagen, budget) };
}

/**
 * "Maak mijn week goedkoper": per dag het beste goedkopere gerecht (zelfde veiligheid). Alleen
 * dagen die echt goedkoper worden, veranderen. Geeft het nieuwe menu en de verschillen.
 */
export function maakGoedkoper(
  ctx: PlanContext,
  menu: MenuVoorstel,
): {
  menu: MenuVoorstel;
  wissels: { index: number; van: DagKeuze; naar: DagKeuze; besparing: number }[];
} {
  let nu = menu;
  const wissels: { index: number; van: DagKeuze; naar: DagKeuze; besparing: number }[] = [];
  menu.dagen.forEach((d, index) => {
    if (!d.keuze) return;
    const alt = alternatief(ctx, nu, index, "goedkoper");
    if (!alt) return;
    const besparing = (bekendeKost(d.keuze.kost) ?? 0) - (bekendeKost(alt.kost) ?? 0);
    if (besparing < 0.5) return;
    wissels.push({ index, van: d.keuze, naar: alt, besparing: Math.round(besparing * 100) / 100 });
    nu = vervangDag(nu, index, alt, ctx.budget);
  });
  return { menu: nu, wissels };
}

/**
 * M10-B — het weekbudget als **harde grens** in de planner (open punt uit M10-C: tot nu was het
 * budget alleen een zachte voorkeur in de score). Zolang het menu boven het budget zit, wisselt
 * Foodlo telkens de dag met de grootste besparing naar het goedkoopste gerecht dat óók door alle
 * harde filters komt (allergie, dieet, liever niet, apparatuur …): veiligheid wint altijd van prijs.
 *
 * - Geen budget of al binnen het budget: niets verandert (`binnen: true`, geen wissels).
 * - Lukt het niet: het goedkoopste menu dat Foodlo vond, met `binnen: false` en `teVeel` (eerlijk,
 *   geen verzonnen gerecht). Gerechten met een onbekende prijs tellen niet mee (zoals in `totalen`).
 * - Alleen richtprijzen/schattingen — de oproeper toont dat label.
 */
export function houdBinnenBudget(
  ctx: PlanContext,
  menu: MenuVoorstel,
): {
  menu: MenuVoorstel;
  wissels: { index: number; van: DagKeuze; naar: DagKeuze; besparing: number }[];
  binnen: boolean;
  teVeel: number;
} {
  if (!menu.budget || menu.kost.totaal <= menu.budget.bedrag + 0.005)
    return { menu, wissels: [], binnen: true, teVeel: 0 };
  // Vier vertrekpunten (het menu zelf, "Maak goedkoper" en twee menu's die per dag het
  // goedkoopste toegelaten gerecht kiezen), telkens gretig de grootste besparing; het goedkoopste resultaat
  // wint. Eén vertrekpunt kan vastlopen op "niet twee keer in 7 dagen".
  const pogingen = [
    goedkoperTotGrens(ctx, menu),
    goedkoperTotGrens(ctx, maakGoedkoper(ctx, menu).menu),
    goedkoperTotGrens(ctx, goedkoopsteOpbouw(ctx, menu, false)),
    goedkoperTotGrens(ctx, goedkoopsteOpbouw(ctx, menu, true)),
  ];
  const nu = pogingen.reduce((a, b) => (b.kost.totaal < a.kost.totaal - 0.005 ? b : a));
  const wissels = nu.dagen
    .map((d, index) => ({ index, van: menu.dagen[index]?.keuze, naar: d.keuze }))
    .filter(
      (w): w is { index: number; van: DagKeuze; naar: DagKeuze } =>
        !!w.van && !!w.naar && w.van.id !== w.naar.id,
    )
    .map((w) => ({
      ...w,
      besparing:
        Math.round(((bekendeKost(w.van.kost) ?? 0) - (bekendeKost(w.naar.kost) ?? 0)) * 100) / 100,
    }));
  const teVeel = Math.max(0, Math.round((nu.kost.totaal - nu.budget!.bedrag) * 100) / 100);
  return { menu: nu, wissels, binnen: teVeel === 0, teVeel };
}

/** Zelfde dagen als `stelMenuSamen`, maar per dag het goedkoopste toegelaten gerecht. */
function goedkoopsteOpbouw(
  ctx: PlanContext,
  menu: MenuVoorstel,
  krapsteEerst: boolean,
): MenuVoorstel {
  const doel = doelVoor(ctx);
  const gekozen: Gekozen[] = [];
  // In datumvolgorde, of de krapste dagen eerst (bv. de dag dat een vegetariër meeëet), zodat
  // hun goedkope gerechten niet al op een andere dag gebruikt zijn.
  const volgorde = ctx.dagen
    .map((dag, index) => ({
      dag,
      index,
      ruimte: krapsteEerst ? filterVoorDag(ctx, dag).over.length : 0,
    }))
    .sort(
      (a, b) =>
        a.ruimte - b.ruimte ||
        a.dag.datum.localeCompare(b.dag.datum) ||
        momentRang(a.dag.moment) - momentRang(b.dag.moment),
    );
  const uit = [...menu.dagen];
  for (const { dag, index } of volgorde) {
    const huidig = menu.dagen[index];
    if (!huidig?.keuze) continue; // niet thuis, restjes of leeg: blijft zoals het was
    const { lijst } = rangschikDag(ctx, dag, gekozen, doel);
    const metPrijs = lijst.filter((k) => bekendeKost(k.kost) !== null);
    const keuze = metPrijs.length
      ? metPrijs.reduce((a, b) => (bekendeKost(b.kost)! < bekendeKost(a.kost)! - 0.005 ? b : a))
      : (lijst[0] ?? huidig.keuze);
    gekozen.push({ datum: dag.datum, kandidaat: keuze.kandidaat });
    uit[index] = { ...huidig, status: "gekozen", keuze };
  }
  return { dagen: uit, ...totalen(uit, ctx.budget) };
}

function goedkoperTotGrens(ctx: PlanContext, start: MenuVoorstel): MenuVoorstel {
  let nu = start;
  // Elke wissel verlaagt het totaal strikt, dus dit eindigt; de grens is een extra vangnet.
  for (let ronde = 0; ronde < start.dagen.length * 4; ronde++) {
    if (!nu.budget || nu.kost.totaal <= nu.budget.bedrag + 0.005) break;
    let beste: { index: number; naar: DagKeuze; besparing: number } | null = null;
    nu.dagen.forEach((d, index) => {
      const dag = ctx.dagen[index];
      if (!d.keuze || !dag) return;
      const prijs = bekendeKost(d.keuze.kost);
      if (prijs === null) return;
      const gekozen: Gekozen[] = nu.dagen
        .filter((x, i) => i !== index && x.keuze)
        .map((x) => ({ datum: x.datum, kandidaat: x.keuze!.kandidaat }));
      for (const k of rangschikDag(ctx, dag, gekozen, doelVoor(ctx)).lijst) {
        if (k.id === d.keuze.id) continue;
        const p = bekendeKost(k.kost);
        if (p === null) continue;
        const besparing = prijs - p;
        if (besparing > 0.005 && (!beste || besparing > beste.besparing + 0.005))
          beste = { index, naar: k, besparing };
      }
    });
    if (!beste) break;
    const b: { index: number; naar: DagKeuze } = beste;
    nu = vervangDag(nu, b.index, b.naar, ctx.budget);
  }
  return nu;
}

// ---------------------------------------------------------------- Vanavond (één dag)

/**
 * Vanavond / Waarom nu: de beste voorstellen voor één moment, elk met 1 à 2 redenen.
 * Zelfde engine; zonder weekgegevens doen variatie, kost en apparatuur niets.
 */
export function beveelAan(
  i: Omit<Invoer, "kandidaten"> & {
    kandidaten: readonly PlanKandidaat[];
    apparatuur?: readonly Apparaat[] | null | undefined;
  },
): Aanbeveling[] {
  const ctx: PlanContext = {
    dagen: [],
    kandidaten: i.kandidaten,
    allergieen: i.allergieen,
    dieet: i.voorkeur.dieet,
    vermijd: i.voorkeur.vermijd,
    nietNu: i.nietNu,
    apparatuur: i.apparatuur,
    voorraad: i.voorraad,
    oudInHuis: i.oudInHuis,
    onlangsGekocht: i.onlangsGekocht,
    geschiedenis: i.geschiedenis,
    sterren: i.sterren,
    favorieten: i.favorieten,
  };
  const dag: PlanDag = {
    datum: i.context.datum,
    context: i.context,
    maxMinuten: i.voorkeur.maxMinuten,
    soort: i.voorkeur.soort,
  };
  // Vanavond kent de tijd als zachte regel (te lang = lager), niet als filter.
  const { lijst } = rangschikDag({ ...ctx, versoepel: ["tijd"] }, dag);
  return lijst.slice(0, i.max ?? 3).map((a) => ({
    id: a.id,
    title: a.title,
    score: a.score,
    redenen: a.redenen.slice(0, 2),
    aanwezig: a.aanwezig,
    ontbreekt: a.ontbreekt,
  }));
}
