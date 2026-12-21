/**
 * P4 — Van opdracht naar voorstel: wat zou er veranderen?
 *
 * Elke opdracht (opdrachten.ts) wordt hier via de planner-engine (P1) een voorstel met duidelijke
 * verschillen: menu (oud → nieuw per dag), lijst (erbij / eraf), kost (± €) en wie meeëet. Alles
 * gaat door dezelfde veiligheid als overal (allergie, dieet, "liever niet", mee-eters per persoon).
 *
 * Hier wordt niets uitgevoerd. De stappen worden pas na "Doe maar" uitgevoerd (uitvoeren.ts),
 * via `wijzigMenu` (één keer ongedaan maken). "Nee" verandert niets.
 *
 * Pure functies: zelfde invoer, zelfde voorstel. Geen netwerk, geen AI.
 */
import { allergenenIn, trefferRegel } from "@/lib/allergenen";
import { bekendeKost, euro } from "@/lib/budget";
import {
  WEEK_HERKOMST,
  weekKostBron,
  weekKostKop,
  weekKostOordeel,
  type WeekKost,
} from "@/lib/budget-week";
import type { PrijsHerkomst } from "@/lib/prijzen/herkomst";
import type { HuishoudenLid, LidVoeding } from "@/lib/gezin-veiligheid";
import { toegelaten } from "@/lib/intelligentie/voorstel";
import {
  RESTJE_VOORSTEL_DAGEN,
  bewaarRichtwaarde,
  dagenOud,
  gekooktTekst,
  restjeVeilig,
  type Restje,
} from "@/lib/intelligentie/restjes";
import { etersVoorMaaltijd } from "@/lib/maaltijd-eters";
import {
  FILTER_TEKST,
  bronLabel,
  keuzeVoor,
  kostVoor,
  maakGoedkoper,
  menuUit,
  onzekerBuitenKookboek,
  rangschikDag,
  stelMenuSamen,
  type DagKeuze,
  type PlanContext,
  type PlanDag,
  type PlanKandidaat,
} from "@/lib/planner/engine";
import { canoniekeNaam } from "@/lib/product-herkenning";
import type { Recipe } from "@/lib/types";
import {
  etiketVoorEters,
  maaltijdOordeel,
  namenLijst,
  nietGeschikt,
  type EtersContext,
} from "@/lib/voorstel-eters";
import { magVoorstellen } from "@/lib/veiligheid";
import { isBasis, zitInVoorraad } from "@/lib/voorraad-match";
import { soortVan, vermijdWoorden } from "@/lib/weekmenu-voorstel";
import { normaliseerTekst } from "@/lib/zoeken";
import { maakSamengesteld, type AanpasVoorstel, type IngredientRegel } from "./aanpassen";
import { etersUit } from "./eters";
import {
  vindRecept,
  WEEKDAGEN,
  type Feedback,
  type Opdracht,
  type Soort,
  type VoorkeurWijziging,
} from "./opdrachten";

// ---------------------------------------------------------------- typen

/** Een geplande maaltijd (eigen weekmenu, geen gezinsmaaltijd). */
export type MenuRij = {
  id: string;
  datum: string;
  moment: string;
  recipeId: string | null;
  titel: string;
  personen: number | null;
  /** Bewaarde mee-eters; null = standaard (het hele huishouden). */
  eterIds: readonly string[] | null;
};

export type AssistentContext = {
  vandaag: string;
  /** Eigen maaltijden vanaf vandaag (twee weken). */
  rijen: readonly MenuRij[];
  /** Kandidaten en je regels (allergie, dieet, liever niet, keuken, budget …). */
  plan: Omit<PlanContext, "dagen">;
  leden: readonly HuishoudenLid[];
  voeding: ReadonlyMap<string, LidVoeding>;
  kijkerId: string | null | undefined;
  /** Serveroordeel voor leden waarvan je de gegevens niet mag lezen. */
  server?: Readonly<Record<string, ReadonlyMap<string, boolean>>> | undefined;
  /** Wat je in huis hebt (voorraad + basis), voor het lijstvoorstel. */
  inHuis: readonly string[];
  standaardPersonen: number;
  /** Het hoofdmoment van de dag ("avondeten"). */
  hoofdMoment: string;
  /** Restjes (toestel of account), voor "wat kan ik met mijn restjes?". */
  restjes?: readonly Restje[] | undefined;
  /** Tijdstip "nu" (ms), voor de leeftijd van restjes; standaard Date.now(). */
  nu?: number | undefined;
  /**
   * M3: recepten buiten je kookboek (Foodlo-keuken, gevolgde makers) voor zoeken, ideeën en een
   * weekmenu. Dezelfde filters; bij "Doe maar" eerst als kopie in je kookboek bewaard.
   */
  extra?: readonly PlanKandidaat[] | undefined;
  /** M3: de bereidingsstappen per eigen recept (om te waarschuwen bij aanpassen). */
  stappen?: Readonly<Record<string, readonly string[]>> | undefined;
  /**
   * M9 C-10: de geschatte kost van deze week (zelfde bron als WeekBudget: `schatWeek`), of null
   * zolang ze niet geladen is.
   */
  weekKost?: (WeekKost & { budget: number | null }) | null | undefined;
  /** M3: wat je al bewaard hebt in je voorkeuren (vermijden, weekdaggewoontes). */
  voorkeuren?:
    | {
        vermijd: string;
        perDag: Readonly<Record<string, { maxMinuten?: number | null | undefined } | undefined>>;
      }
    | undefined;
};

export type MenuVerschil = {
  datum: string;
  moment: string;
  van: string | null;
  naar: string | null;
  uitleg?: string | undefined;
};

export type Stap =
  | { soort: "vervang"; planId: string; recipeId: string }
  | { soort: "verplaats"; planId: string; datum: string; moment: string }
  | { soort: "weg"; planId: string }
  | { soort: "erbij"; datum: string; moment: string; recipeId: string; personen: number }
  | {
      soort: "eters";
      planId: string;
      lidIds: string[];
      vorige: string[] | null;
      personen: { nu: number; voorheen: number };
    }
  | { soort: "lijst"; recipeId: string; personen: number }
  /** M3: losse producten op of van je lijst. */
  | { soort: "lijst-item"; actie: "erbij" | "eraf"; producten: string[] };

export type Idee = {
  id: string;
  title: string;
  minuten: number;
  reden: string;
  /** Geen recept om te openen (bv. een restje zonder recept). */
  geenLink?: boolean | undefined;
  /** M3: niet uit je kookboek ("Nieuw voor jou", "Van Chef Ahmed"). */
  label?: string | null | undefined;
  /** M3: een recept uit de Foodlo-keuken (opent bij Ontdek). */
  catalogus?: boolean | undefined;
};

/** M3: een recept aanpassen in het gesprek; "Doe maar" bewaart een variant (kopie). */
export type ReceptAanpassing = {
  receptId: string;
  titel: string;
  aanpassing: AanpasVoorstel;
  /** Wat op je lijst komt (niet de basis, niet wat je in huis hebt), al voor het juiste aantal. */
  teKopen: IngredientRegel[];
};

/** M3: wat er in je voorkeuren verandert (pas na "Doe maar", met ongedaan maken). */
export type VoorkeurVoorstel = {
  vermijd?: string | undefined;
  perDag?: { weekdag: number; maxMinuten: number | null } | undefined;
  /** In gewone taal, voor op de kaart. */
  regels: string[];
};

export type Voorstel = {
  titel: string;
  menu: MenuVerschil[];
  lijst: { erbij: string[]; eraf: string[] };
  /** Geschatte kost van de maaltijden die veranderen (voor → na). */
  kost: { voor: number; na: number; verschil: number } | null;
  /** Wie eet mee op de dagen die veranderen. */
  eters: { datum: string; namen: string[] }[];
  waarschuwingen: string[];
  stappen: Stap[];
  ideeen?: Idee[] | undefined;
  /** A-033: de ideeën openen het recept met dit voorstel in "Pas aan" (bv. "zonder-gluten"). */
  aanpassen?: string | undefined;
  /** Er valt niets te doen (uitleg in gewone taal). Dan is er geen "Doe maar". */
  leeg?: string | undefined;
  /** M3: een recept aanpassen (variant bewaren + lijst). */
  recept?: ReceptAanpassing | undefined;
  /** M3: iets onthouden in je voorkeuren. */
  voorkeur?: VoorkeurVoorstel | undefined;
  /** M3: de ideeën krijgen een knop "Plan dit" voor deze dag. */
  plannen?: { datum: string } | undefined;
  /** M3: recepten buiten je kookboek die eerst als kopie bewaard worden. */
  kopieer?: PlanKandidaat[] | undefined;
  /** M3: een plek in de app om naartoe te gaan (bv. Mijn allergieën). */
  link?: { naar: "/mijn-voeding" | "/mijn-keuken" | "/budget"; tekst: string } | undefined;
  /** M9 C-10: het prijslabel bij een bedrag in het antwoord (zelfde label als op Week). */
  prijs?: PrijsHerkomst | undefined;
  /** M3: de veiligheidscontrole hield dit tegen (ook na een taalmodel). */
  geblokkeerd?: boolean | undefined;
};

/** Kan dit voorstel uitgevoerd worden ("Doe maar")? */
export function kanUitvoeren(v: Voorstel): boolean {
  return !v.leeg && (v.stappen.length > 0 || !!v.recept || !!v.voorkeur);
}

// ---------------------------------------------------------------- hulp

const WEEKDAG = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];

/** "vandaag", "morgen", "woensdag". */
export function dagNaam(datum: string, vandaag: string): string {
  if (datum === vandaag) return "vandaag";
  const d = new Date(`${datum}T12:00:00`);
  const v = new Date(`${vandaag}T12:00:00`);
  const verschil = Math.round((d.getTime() - v.getTime()) / 86400000);
  if (verschil === 1) return "morgen";
  const naam = WEEKDAG[(d.getDay() + 6) % 7]!;
  return verschil >= 7 ? `${naam} ${d.getDate()}/${d.getMonth() + 1}` : naam;
}

function plusDagen(datum: string, n: number) {
  const d = new Date(`${datum}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const kandidaatVan = (ctx: AssistentContext, id: string | null) =>
  id
    ? (ctx.plan.kandidaten.find((k) => k.id === id) ?? ctx.extra?.find((k) => k.id === id) ?? null)
    : null;

const isExtern = (k: PlanKandidaat) => !!k.bron && k.bron.soort !== "eigen";

function etersVan(ctx: AssistentContext, ids: readonly string[] | null): HuishoudenLid[] {
  return ctx.leden.length ? etersVoorMaaltijd(ctx.leden, ids) : [];
}

function etersContext(ctx: AssistentContext, eters: readonly HuishoudenLid[]): EtersContext | null {
  if (!eters.length) return null;
  return {
    eters,
    voeding: ctx.voeding,
    kijkerId: ctx.kijkerId,
    ...(ctx.server ? { server: ctx.server } : {}),
  };
}

function personenVan(ctx: AssistentContext, rij: MenuRij | null, eters: readonly unknown[]) {
  return rij?.personen ?? (eters.length || ctx.standaardPersonen);
}

function dagVan(
  ctx: AssistentContext,
  rij: MenuRij | null,
  datum: string,
  eters: readonly HuishoudenLid[],
  extra: Partial<PlanDag> = {},
): PlanDag {
  return {
    datum,
    moment: rij?.moment ?? ctx.hoofdMoment,
    personen: extra.personen ?? personenVan(ctx, rij, eters),
    eters: etersContext(ctx, eters),
    ...extra,
  };
}

/** Hoofdmaaltijd op een dag: eerst het hoofdmoment, anders de eerste met een recept. */
function rijOp(ctx: AssistentContext, datum: string): MenuRij | null {
  const op = ctx.rijen.filter((r) => r.datum === datum);
  return (
    op.find((r) => r.moment === ctx.hoofdMoment) ?? op.find((r) => r.recipeId) ?? op[0] ?? null
  );
}

function soortVanKandidaat(k: PlanKandidaat): Soort {
  return soortVan(
    { title: k.title, description: "", tags: k.tags } as unknown as Recipe,
    k.ingredienten,
  );
}

/** Andere maaltijden telen mee voor variatie (niet twee keer hetzelfde in 7 dagen). */
function gekozenBehalve(ctx: AssistentContext, behalve: readonly string[]) {
  return ctx.rijen
    .filter((r) => !behalve.includes(r.id) && r.recipeId)
    .map((r) => ({ datum: r.datum, kandidaat: kandidaatVan(ctx, r.recipeId) }))
    .filter((g): g is { datum: string; kandidaat: PlanKandidaat } => !!g.kandidaat);
}

function basisPlan(
  ctx: AssistentContext,
  dagen: PlanDag[],
  extra: Partial<PlanContext> = {},
): PlanContext {
  return { ...ctx.plan, dagen, ...extra };
}

/** Producten (canoniek) die je voor een recept moet kopen: niet de basis, niet wat in huis is. */
function teKopen(ctx: AssistentContext, id: string | null): Map<string, string> {
  const uit = new Map<string, string>();
  const k = kandidaatVan(ctx, id);
  if (!k) return uit;
  for (const n of k.ingredienten) {
    if (!n.trim() || isBasis(n) || zitInVoorraad(n, [...ctx.inHuis])) continue;
    const c = canoniekeNaam(n) || normaliseerTekst(n);
    // Sleutel = de herkende productnaam; tonen doen we de naam uit het recept.
    if (c && !uit.has(c)) uit.set(c, n.trim());
  }
  return uit;
}

/**
 * Lijstverschil: wat erbij komt en wat eraf kan. Wat een andere maaltijd in de komende 7 dagen
 * nog nodig heeft, blijft staan (zoals de lijst zelf rekent).
 */
function lijstVerschil(
  ctx: AssistentContext,
  wissels: readonly { van: string | null; naar: string | null }[],
  weg: readonly string[],
): { erbij: string[]; eraf: string[] } {
  const venster = plusDagen(ctx.vandaag, 6);
  const blijft = new Set<string>();
  for (const r of ctx.rijen)
    if (!weg.includes(r.id) && r.datum <= venster)
      for (const p of teKopen(ctx, r.recipeId).keys()) blijft.add(p);
  const erbij = new Set<string>();
  const eraf = new Set<string>();
  const naam = new Map<string, string>();
  for (const w of wissels) {
    const voor = teKopen(ctx, w.van);
    const na = teKopen(ctx, w.naar);
    for (const [p, n] of na)
      if (!voor.has(p) && !blijft.has(p)) {
        erbij.add(p);
        naam.set(p, n);
      }
    for (const [p, n] of voor)
      if (!na.has(p) && !blijft.has(p)) {
        eraf.add(p);
        naam.set(p, n);
      }
  }
  for (const p of erbij) eraf.delete(p);
  const toon = (x: Set<string>) =>
    [...x].map((p) => naam.get(p) ?? p).sort((a, b) => a.localeCompare(b));
  return { erbij: toon(erbij), eraf: toon(eraf) };
}

function kostVan(ctx: AssistentContext, id: string | null, personen: number): number | null {
  const k = kandidaatVan(ctx, id);
  return k ? bekendeKost(kostVoor(k, personen, ctx.plan.prijsBron)) : null;
}

function kostVerschil(
  ctx: AssistentContext,
  delen: readonly {
    van: string | null;
    naar: string | null;
    personen: number;
    personenNa?: number;
  }[],
): Voorstel["kost"] {
  let voor = 0;
  let na = 0;
  let bekend = false;
  for (const d of delen) {
    const a = d.van ? kostVan(ctx, d.van, d.personen) : 0;
    const b = d.naar ? kostVan(ctx, d.naar, d.personenNa ?? d.personen) : 0;
    if (a === null || b === null) continue;
    bekend = true;
    voor += a;
    na += b;
  }
  if (!bekend) return null;
  const r = (x: number) => Math.round(x * 100) / 100;
  return { voor: r(voor), na: r(na), verschil: r(na - voor) };
}

function leegVoorstel(titel: string, leeg: string, extra: Partial<Voorstel> = {}): Voorstel {
  return {
    titel,
    menu: [],
    lijst: { erbij: [], eraf: [] },
    kost: null,
    eters: [],
    waarschuwingen: [],
    stappen: [],
    leeg,
    ...extra,
  };
}

/**
 * M9 C-10: "Wat kost mijn week?" — dezelfde zinnen en hetzelfde label als het Week-scherm
 * (`budget-week.ts`), zodat de assistent nooit een ander getal noemt. Verandert niets.
 */
function weekKostVoorstel(ctx: AssistentContext): Voorstel {
  const titel = "Wat kost je week?";
  const link = { naar: "/budget" as const, tekst: "Open het budgetoverzicht" };
  const w = ctx.weekKost;
  if (!w)
    return leegVoorstel(
      titel,
      "De kost van je week wordt nog berekend. Probeer zo dadelijk opnieuw.",
      {
        link,
      },
    );
  if (!w.maaltijden)
    return leegVoorstel(
      titel,
      "Er staat deze week nog niets in je weekmenu, dus er is nog geen kost. Plan eerst een paar maaltijden.",
      { link },
    );
  const delen = [weekKostKop(w, w.budget) + ".", weekKostOordeel(w, w.budget), weekKostBron(w)];
  return leegVoorstel(titel, delen.filter(Boolean).join(" "), { link, prijs: WEEK_HERKOMST });
}

/** Beste veilige gerecht voor één dag (zelfde filters en score als "Stel mijn week samen"). */
function besteVoorDag(
  ctx: AssistentContext,
  dag: PlanDag,
  opties: {
    behalve: readonly string[];
    nietRecept?: string | null;
    gewenst?: Soort | undefined;
    versoepel?: PlanContext["versoepel"];
  },
): { keuze: DagKeuze | null; krapste: keyof typeof FILTER_TEKST | null; soortGevonden: boolean } {
  const plan = basisPlan(ctx, [dag], {
    alGepland: new Set(
      ctx.rijen.filter((r) => !opties.behalve.includes(r.id) && r.recipeId).map((r) => r.recipeId!),
    ),
    ...(opties.versoepel ? { versoepel: opties.versoepel } : {}),
  });
  const { lijst, krapste } = rangschikDag(plan, dag, gekozenBehalve(ctx, opties.behalve));
  const anders = lijst.filter((k) => k.id !== opties.nietRecept);
  if (opties.gewenst) {
    const vanSoort = anders.find((k) => soortVanKandidaat(k.kandidaat) === opties.gewenst);
    if (vanSoort) return { keuze: vanSoort, krapste: null, soortGevonden: true };
    return { keuze: anders[0] ?? null, krapste: anders[0] ? null : krapste, soortGevonden: false };
  }
  return {
    keuze: anders[0] ?? null,
    krapste: anders[0] ? null : (krapste ?? "herhaling"),
    soortGevonden: true,
  };
}

const SOORT_TEKST: Record<Soort, string> = { vega: "vegetarisch", vis: "vis", vlees: "vlees" };

function redenVan(k: DagKeuze, eters: readonly HuishoudenLid[]): string {
  const r = k.redenen[0]?.tekst;
  if (eters.length > 1)
    return r ? `${r} · past voor iedereen die meeëet` : "Past voor iedereen die meeëet";
  return r ?? "Uit je eigen recepten";
}

// ---------------------------------------------------------------- per opdracht

function goedkoper(ctx: AssistentContext): Voorstel {
  const titel = "Zo wordt je week goedkoper";
  const tot = plusDagen(ctx.vandaag, 6);
  const rijen = ctx.rijen
    .filter(
      (r) =>
        r.recipeId && r.datum >= ctx.vandaag && r.datum <= tot && kandidaatVan(ctx, r.recipeId),
    )
    .sort((a, b) => a.datum.localeCompare(b.datum));
  if (!rijen.length)
    return leegVoorstel(
      titel,
      "Er staan de komende 7 dagen nog geen recepten in je weekmenu. Er is niets om goedkoper te maken.",
    );
  const dagen = rijen.map((r) => dagVan(ctx, r, r.datum, etersVan(ctx, r.eterIds)));
  const plan = basisPlan(ctx, dagen, {
    versoepel: ["tijd"],
    alGepland: new Set(
      ctx.rijen.filter((r) => r.recipeId && !rijen.includes(r)).map((r) => r.recipeId!),
    ),
  });
  const huidig = menuUit(
    rijen.map((r, i) => ({
      dag: dagen[i]!,
      keuze: keuzeVoor(plan, kandidaatVan(ctx, r.recipeId)!, dagen[i]!),
    })),
    ctx.plan.budget,
  );
  const { wissels } = maakGoedkoper(plan, huidig);
  if (!wissels.length)
    return leegVoorstel(
      titel,
      "Je week is al zo goedkoop als het kan met je eigen recepten (voor iedereen die meeëet).",
    );
  const voor = wissels.reduce((s, w) => s + (bekendeKost(w.van.kost) ?? 0), 0);
  const na = wissels.reduce((s, w) => s + (bekendeKost(w.naar.kost) ?? 0), 0);
  const r = (x: number) => Math.round(x * 100) / 100;
  return {
    titel,
    menu: wissels.map((w) => ({
      datum: rijen[w.index]!.datum,
      moment: rijen[w.index]!.moment,
      van: w.van.title,
      naar: w.naar.title,
      uitleg: `≈ ${euro(w.besparing)} goedkoper`,
    })),
    lijst: lijstVerschil(
      ctx,
      wissels.map((w) => ({ van: w.van.id, naar: w.naar.id })),
      [],
    ),
    kost: { voor: r(voor), na: r(na), verschil: r(na - voor) },
    eters: wissels.map((w) => ({
      datum: rijen[w.index]!.datum,
      namen: etersVan(ctx, rijen[w.index]!.eterIds).map((e) => e.naam),
    })),
    waarschuwingen: [],
    stappen: wissels.map((w) => ({
      soort: "vervang" as const,
      planId: rijen[w.index]!.id,
      recipeId: w.naar.id,
    })),
  };
}

function vervang(
  ctx: AssistentContext,
  o: {
    datum: string;
    gewenst?: Soort | undefined;
    metEter?: string | undefined;
    maxMinuten?: number;
  },
): Voorstel {
  const dn = dagNaam(o.datum, ctx.vandaag);
  const snel = o.maxMinuten !== undefined;
  const titel = snel ? `Iets snels voor ${dn}` : `Een ander gerecht voor ${dn}`;
  if (o.datum < ctx.vandaag)
    return leegVoorstel(titel, `${dn} is al voorbij. Kies een dag vanaf vandaag.`);
  const rij = rijOp(ctx, o.datum);
  const extraLid = o.metEter
    ? ctx.leden.find((l) => normaliseerTekst(l.naam) === normaliseerTekst(o.metEter!))
    : undefined;
  const basisIds = rij?.eterIds ?? null;
  let eters = etersVan(ctx, basisIds);
  const personenVoor = personenVan(ctx, rij, eters);
  let etersStap: Stap | null = null;
  if (extraLid && rij && !eters.some((e) => e.id === extraLid.id)) {
    const nieuw = [...eters.map((e) => e.id), extraLid.id];
    eters = etersVan(ctx, nieuw);
    etersStap = {
      soort: "eters",
      planId: rij.id,
      lidIds: nieuw,
      vorige: basisIds ? [...basisIds] : null,
      personen: { nu: nieuw.length, voorheen: nieuw.length - 1 },
    };
  }
  const huidig = kandidaatVan(ctx, rij?.recipeId ?? null);
  if (snel && huidig && huidig.minuten > 0 && huidig.minuten <= o.maxMinuten!) {
    return leegVoorstel(
      titel,
      `${huidig.title} is klaar in ${huidig.minuten} minuten. Dat past al.`,
    );
  }
  const personen = etersStap ? personenVoor + 1 : personenVoor;
  const dag = dagVan(ctx, rij, o.datum, eters, {
    personen,
    ...(snel ? { maxMinuten: o.maxMinuten } : {}),
  });
  const { keuze, krapste, soortGevonden } = besteVoorDag(ctx, dag, {
    behalve: rij ? [rij.id] : [],
    nietRecept: rij?.recipeId ?? null,
    gewenst: o.gewenst,
  });
  if (!keuze) {
    const waarom = krapste
      ? FILTER_TEKST[krapste].waarom
      : "Foodlo vond geen ander gerecht dat past.";
    return leegVoorstel(
      titel,
      snel
        ? `Geen eigen recept dat past is klaar binnen ${o.maxMinuten} minuten. Tip: eet restjes of iets uit de diepvries.`
        : waarom,
    );
  }
  const waarschuwingen: string[] = [];
  if (o.gewenst && !soortGevonden)
    waarschuwingen.push(
      `Geen ${SOORT_TEKST[o.gewenst]} gerecht dat voor iedereen past; dit past wel.`,
    );
  // Geen "Klaar in 15 min · Klaar in 15 min" als de reden zelf al over de tijd gaat (A-Z-test).
  const reden = redenVan(keuze, eters);
  const uitleg =
    snel && !/^klaar in\b/i.test(reden) ? `Klaar in ${keuze.minuten} min · ${reden}` : reden;
  const menu: MenuVerschil[] = [
    {
      datum: o.datum,
      moment: rij?.moment ?? ctx.hoofdMoment,
      van: rij ? rij.titel : null,
      naar: keuze.title,
      uitleg,
    },
  ];
  const stappen: Stap[] = [];
  if (etersStap) stappen.push(etersStap);
  stappen.push(
    rij
      ? { soort: "vervang", planId: rij.id, recipeId: keuze.id }
      : { soort: "erbij", datum: o.datum, moment: ctx.hoofdMoment, recipeId: keuze.id, personen },
  );
  return {
    titel,
    menu,
    lijst: lijstVerschil(ctx, [{ van: rij?.recipeId ?? null, naar: keuze.id }], []),
    kost: kostVerschil(ctx, [
      { van: rij?.recipeId ?? null, naar: keuze.id, personen: personenVoor, personenNa: personen },
    ]),
    eters: eters.length ? [{ datum: o.datum, namen: eters.map((e) => e.naam) }] : [],
    waarschuwingen,
    stappen,
  };
}

function eter(ctx: AssistentContext, o: { datum: string; naam: string; mee: boolean }): Voorstel {
  const dn = dagNaam(o.datum, ctx.vandaag);
  const titel = `${o.naam} eet ${dn} ${o.mee ? "mee" : "niet mee"}`;
  const lid = ctx.leden.find((l) => normaliseerTekst(l.naam) === normaliseerTekst(o.naam));
  if (!lid)
    return leegVoorstel(
      titel,
      `${o.naam} staat niet in je huishouden. Voeg die persoon toe bij Gezin.`,
    );
  const rij = rijOp(ctx, o.datum);
  if (!rij)
    return leegVoorstel(
      titel,
      `Er staat ${dn} nog niets gepland. Vraag bijvoorbeeld: vervang ${dn}.`,
    );
  const nu = etersVan(ctx, rij.eterIds);
  const isMee = nu.some((e) => e.id === lid.id);
  const huidig = kandidaatVan(ctx, rij.recipeId);
  if (o.mee === isMee) {
    // Al zo, maar past het gerecht wel voor die persoon?
    if (o.mee && huidig) {
      const ec = etersContext(ctx, nu);
      if (ec && nietGeschikt(huidig, ec)) {
        const v = vervang(ctx, { datum: o.datum });
        return {
          ...v,
          titel,
          waarschuwingen: [
            `${rij.titel}: ${maaltijdOordeel(huidig, ec).titel ?? "past niet voor iedereen"}.`,
            ...v.waarschuwingen,
          ],
        };
      }
    }
    return leegVoorstel(
      titel,
      o.mee
        ? `${o.naam} eet ${dn} al mee (${rij.titel}). Er verandert niets.`
        : `${o.naam} eet ${dn} al niet mee. Er verandert niets.`,
    );
  }
  const ids = o.mee
    ? [...nu.map((e) => e.id), lid.id]
    : nu.filter((e) => e.id !== lid.id).map((e) => e.id);
  if (!ids.length)
    return leegVoorstel(
      titel,
      `Dan eet er ${dn} niemand mee. Vraag "niemand thuis ${dn}" om de maaltijd te schrappen.`,
    );
  const nieuweEters = etersVan(ctx, ids);
  const personenVoor = personenVan(ctx, rij, nu);
  const personenNa = Math.max(1, personenVoor + (o.mee ? 1 : -1));
  const stappen: Stap[] = [
    {
      soort: "eters",
      planId: rij.id,
      lidIds: ids,
      vorige: rij.eterIds ? [...rij.eterIds] : null,
      personen: { nu: ids.length, voorheen: nu.length },
    },
  ];
  const menu: MenuVerschil[] = [];
  const waarschuwingen: string[] = [];
  let naarId = rij.recipeId;
  const ec = etersContext(ctx, nieuweEters);
  if (o.mee && huidig && ec && nietGeschikt(huidig, ec)) {
    const dag = dagVan(ctx, rij, o.datum, nieuweEters, { personen: personenNa });
    const { keuze } = besteVoorDag(ctx, dag, { behalve: [rij.id], nietRecept: rij.recipeId });
    const etiket =
      etiketVoorEters(maaltijdOordeel(huidig, ec).hard) ?? `Niet geschikt voor ${o.naam}`;
    if (!keuze) {
      waarschuwingen.push(
        `${rij.titel}: ${etiket}. Foodlo vond geen ander gerecht dat voor iedereen past.`,
      );
    } else {
      naarId = keuze.id;
      stappen.push({ soort: "vervang", planId: rij.id, recipeId: keuze.id });
      menu.push({
        datum: o.datum,
        moment: rij.moment,
        van: rij.titel,
        naar: keuze.title,
        uitleg: `${etiket} · ${redenVan(keuze, nieuweEters)}`,
      });
    }
  }
  return {
    titel,
    menu,
    lijst:
      naarId !== rij.recipeId
        ? lijstVerschil(ctx, [{ van: rij.recipeId, naar: naarId }], [])
        : { erbij: [], eraf: [] },
    kost: kostVerschil(ctx, [
      { van: rij.recipeId, naar: naarId, personen: personenVoor, personenNa },
    ]),
    eters: [{ datum: o.datum, namen: nieuweEters.map((e) => e.naam) }],
    waarschuwingen,
    stappen,
  };
}

function nietThuis(ctx: AssistentContext, datum: string): Voorstel {
  const dn = dagNaam(datum, ctx.vandaag);
  const titel = `${dn.charAt(0).toUpperCase()}${dn.slice(1)}: niemand thuis`;
  const rijen = ctx.rijen.filter((r) => r.datum === datum);
  if (!rijen.length)
    return leegVoorstel(titel, `Er staat ${dn} niets gepland. Er verandert niets.`);
  return {
    titel,
    menu: rijen.map((r) => ({
      datum,
      moment: r.moment,
      van: r.titel,
      naar: null,
      uitleg: "Niemand thuis: niet koken",
    })),
    lijst: lijstVerschil(
      ctx,
      rijen.map((r) => ({ van: r.recipeId, naar: null })),
      rijen.map((r) => r.id),
    ),
    kost: kostVerschil(
      ctx,
      rijen.map((r) => ({
        van: r.recipeId,
        naar: null,
        personen: personenVan(ctx, r, etersVan(ctx, r.eterIds)),
      })),
    ),
    eters: [],
    waarschuwingen: [],
    stappen: rijen.map((r) => ({ soort: "weg" as const, planId: r.id })),
  };
}

function verplaats(ctx: AssistentContext, van: string, naar: string): Voorstel {
  const a = dagNaam(van, ctx.vandaag);
  const b = dagNaam(naar, ctx.vandaag);
  const titel = `${a.charAt(0).toUpperCase()}${a.slice(1)} naar ${b}`;
  if (naar < ctx.vandaag)
    return leegVoorstel(titel, `${b} is al voorbij. Kies een dag vanaf vandaag.`);
  const rij = rijOp(ctx, van);
  if (!rij) return leegVoorstel(titel, `Er staat ${a} niets gepland om te verplaatsen.`);
  const doel = ctx.rijen.find((r) => r.datum === naar && r.moment === rij.moment) ?? null;
  const stappen: Stap[] = [{ soort: "verplaats", planId: rij.id, datum: naar, moment: rij.moment }];
  const menu: MenuVerschil[] = [
    {
      datum: naar,
      moment: rij.moment,
      van: doel?.titel ?? null,
      naar: rij.titel,
      uitleg: `Van ${a}`,
    },
  ];
  if (doel) {
    stappen.push({ soort: "verplaats", planId: doel.id, datum: van, moment: doel.moment });
    menu.unshift({
      datum: van,
      moment: rij.moment,
      van: rij.titel,
      naar: doel.titel,
      uitleg: `Van ${b} (gewisseld)`,
    });
  } else
    menu.unshift({
      datum: van,
      moment: rij.moment,
      van: rij.titel,
      naar: null,
      uitleg: `Naar ${b}`,
    });
  return {
    titel,
    menu,
    // Zelfde gerechten, andere dag: de lijst blijft gelijk (binnen de komende 7 dagen).
    lijst: { erbij: [], eraf: [] },
    kost: null,
    eters: [],
    waarschuwingen: [],
    stappen,
  };
}

function opLijst(
  ctx: AssistentContext,
  o: { zoek: string; receptId?: string | undefined },
): Voorstel {
  const k =
    kandidaatVan(ctx, o.receptId ?? null) ??
    (() => {
      const r = vindRecept(o.zoek, ctx.plan.kandidaten);
      return r ? kandidaatVan(ctx, r.id) : null;
    })();
  const titel = `Ingrediënten op de lijst`;
  if (!k)
    return leegVoorstel(
      titel,
      `Ik vond geen eigen recept met "${o.zoek}". Kijk de naam na of zoek bij Gerechten.`,
    );
  const producten = [...teKopen(ctx, k.id).values()].sort((a, b) => a.localeCompare(b));
  const personen = ctx.standaardPersonen;
  const waarschuwingen: string[] = [];
  const ec = etersContext(ctx, etersVan(ctx, null));
  if (ec) {
    const etiket = etiketVoorEters(maaltijdOordeel(k, ec).hard);
    if (etiket) waarschuwingen.push(`${k.title}: ${etiket}.`);
  }
  if (!producten.length)
    return leegVoorstel(
      `${k.title} op de lijst`,
      `Voor ${k.title} heb je alles al in huis (of het is basis). Er hoeft niets op de lijst.`,
      { waarschuwingen },
    );
  return {
    titel: `${k.title} op de lijst`,
    menu: [],
    lijst: { erbij: producten, eraf: [] },
    kost: kostVerschil(ctx, [{ van: null, naar: k.id, personen }]),
    eters: [],
    waarschuwingen,
    stappen: [{ soort: "lijst", recipeId: k.id, personen }],
  };
}

/**
 * "Wat kan ik maken met kip en paprika?" / "… met wat ik in huis heb?": gerechten die alles (of
 * zoveel mogelijk) gebruiken, eerst uit je kookboek, daarna de Foodlo-keuken en makers. Alleen wat
 * voor iedereen past. Met "Plan dit" (eerst een voorstel, dan "Doe maar").
 */
function watMet(ctx: AssistentContext, ingredient: string, voorraad = false): Voorstel {
  const delen = voorraad
    ? [...new Set(ctx.inHuis.filter((x) => x.trim() && !isBasis(x)).map((x) => x.trim()))]
    : ingredient
        .split(/\s+en\s+|\s*,\s*/)
        .map((x) => x.trim())
        .filter(Boolean);
  const titel = voorraad ? "Met wat je in huis hebt" : `Met ${ingredient}`;
  if (voorraad && !delen.length)
    return leegVoorstel(
      titel,
      "Foodlo weet nog niet wat je in huis hebt. Zet je voorraad bij Recepten › Voorraad, of vraag: wat kan ik maken met kip en paprika?",
    );
  const sleutels = delen.map((d) => ({
    n: normaliseerTekst(d),
    c: canoniekeNaam(d) || normaliseerTekst(d),
  }));
  const telt = (k: PlanKandidaat) =>
    sleutels.filter(
      ({ n, c }) =>
        k.ingredienten.some((i) => {
          const x = normaliseerTekst(i);
          return x.includes(n) || (canoniekeNaam(i) || x) === c;
        }) || normaliseerTekst(k.title).includes(n),
    ).length;
  const eters = etersVan(ctx, null);
  const dag = dagVan(ctx, null, ctx.vandaag, eters);
  const plan = basisPlan(ctx, [dag], { versoepel: ["tijd", "herhaling"] });
  const eigen = rangschikDag(plan, dag).lijst;
  const extern = ctx.extra?.length
    ? rangschikDag(
        basisPlan(ctx, [dag], { kandidaten: ctx.extra, versoepel: ["tijd", "herhaling"] }),
        dag,
      ).lijst
    : [];
  const nodig = voorraad ? Math.min(2, sleutels.length) : sleutels.length;
  const kies = (lijst: DagKeuze[], min: number) =>
    lijst
      .map((k) => ({ k, n: telt(k.kandidaat) }))
      .filter((x) => x.n >= min)
      .sort((a, b) => b.n - a.n);
  let gevonden = [...kies(eigen, nodig), ...kies(extern, nodig)];
  let deels = false;
  if (!gevonden.length && sleutels.length > 1 && !voorraad) {
    gevonden = [...kies(eigen, 1), ...kies(extern, 1)];
    deels = gevonden.length > 0;
  }
  const ideeen = gevonden
    .slice(0, 5)
    .map(({ k, n }) =>
      ideeVan(
        k,
        [voorraad ? `gebruikt ${n} van wat je hebt` : null, redenVan(k, eters)]
          .filter(Boolean)
          .join(" · "),
      ),
    );
  if (!ideeen.length)
    return leegVoorstel(
      titel,
      voorraad
        ? "Geen recept dat genoeg gebruikt van wat je in huis hebt en voor iedereen past."
        : `Geen recept met ${ingredient} dat voor iedereen past. Zoek een idee in Ontdek.`,
    );
  const nieuw = ideeen.some((i) => i.label);
  return leegVoorstel(
    titel,
    [
      deels ? `Geen recept met alles samen; deze gebruiken een deel.` : null,
      nieuw
        ? eters.length > 1
          ? "Uit je recepten en nieuwe ideeën, voor iedereen die meeëet:"
          : "Uit je recepten en nieuwe ideeën:"
        : eters.length > 1
          ? "Uit je eigen recepten, voor iedereen die meeëet:"
          : "Uit je eigen recepten:",
    ]
      .filter(Boolean)
      .join(" "),
    { ideeen, plannen: { datum: eersteVrijeDag(ctx) } },
  );
}

/**
 * "Wat kan ik met mijn restjes?": je restjes die nog goed zijn (hooguit 3 dagen), de oudste
 * eerst, en alleen als ze passen bij je allergieën en dieet (zelfde regel als Vandaag).
 * Verandert niets: plannen gebeurt met één tik op Vandaag of in Week.
 */
function restjesVoorstel(ctx: AssistentContext): Voorstel {
  const titel = "Je restjes";
  const nu = ctx.nu ?? Date.now();
  const alle = [...(ctx.restjes ?? [])].sort((a, b) => a.gekookt - b.gekookt);
  if (!alle.length)
    return leegVoorstel(
      titel,
      'Je hebt geen restjes bewaard. Na het koken vraagt Foodlo "Blijft er iets over?".',
    );
  const goed = alle.filter((r) => dagenOud(r, nu) <= RESTJE_VOORSTEL_DAGEN);
  const veilig = goed.filter((r) =>
    restjeVeilig(r, r.receptId ? kandidaatVan(ctx, r.receptId)?.ingredienten : undefined, {
      allergieen: ctx.plan.allergieen,
      dieet: ctx.plan.dieet,
    }),
  );
  const ideeen: Idee[] = veilig.slice(0, 5).map((r) => ({
    id: r.receptId ?? r.id,
    title: r.titel,
    minuten: 0,
    reden: [
      `${r.porties} ${r.porties === 1 ? "portie" : "porties"}`,
      gekooktTekst(r, nu),
      r.gepland ? "al gepland" : `richtwaarde tot ${bewaarRichtwaarde(r.gekookt, nu).tot}`,
    ].join(" · "),
    ...(r.receptId ? {} : { geenLink: true }),
  }));
  const waarschuwingen: string[] = [];
  if (goed.length > veilig.length)
    waarschuwingen.push(
      "Niet elk restje staat hier: van sommige kent Foodlo de ingrediënten niet, en met een allergie of dieet stelt het die niet voor.",
    );
  if (alle.length > goed.length)
    waarschuwingen.push(
      "Sommige restjes zijn langer dan 3 dagen geleden gekookt. Twijfel je, eet ze dan niet meer.",
    );
  if (!ideeen.length)
    return leegVoorstel(titel, "Geen restje dat Foodlo nu kan voorstellen.", { waarschuwingen });
  return leegVoorstel(
    titel,
    'Eet de oudste eerst. Op Vandaag plan je ze met "Eet vanavond restjes"; in Week met "Plan restjes". Daarna tik je bij Recepten op "Opgegeten".',
    { ideeen, waarschuwingen },
  );
}

/**
 * Fase 3 — een verzameling inplannen: de recepten in de volgorde van de verzameling, elk op de
 * eerstvolgende vrije dag (geen hoofdmaaltijd gepland, vandaag tot 13 dagen verder). Elk recept
 * gaat door dezelfde veiligheid als overal (jouw allergie/dieet/liever niet én iedereen die
 * meeëet); wat niet past, wordt overgeslagen zonder de reden te noemen. Bestaande maaltijden
 * worden nooit overschreven. Verandert niets tot "Doe maar".
 */
function collectieVoorstel(
  ctx: AssistentContext,
  o: { naam: string; receptIds: readonly string[] },
): Voorstel {
  const titel = `"${o.naam}" in je week`;
  if (!o.receptIds.length) return leegVoorstel(titel, "Deze verzameling is nog leeg.");
  const vrij: string[] = [];
  for (let i = 0; i < 14 && vrij.length < o.receptIds.length; i++) {
    const d = plusDagen(ctx.vandaag, i);
    if (!ctx.rijen.some((r) => r.datum === d && r.moment === ctx.hoofdMoment)) vrij.push(d);
  }
  const eters = etersVan(ctx, null);
  const ec = etersContext(ctx, eters);
  const personen = eters.length || ctx.standaardPersonen;
  const overgeslagen: string[] = [];
  const onbekend: string[] = [];
  const menu: MenuVerschil[] = [];
  const stappen: Stap[] = [];
  let dagIndex = 0;
  for (const id of new Set(o.receptIds)) {
    const k = kandidaatVan(ctx, id);
    if (!k) {
      onbekend.push(id);
      continue;
    }
    const eigen = toegelaten(k, {
      voorkeur: {
        maxMinuten: 0,
        soort: null,
        vermijd: ctx.plan.vermijd ?? "",
        dieet: ctx.plan.dieet,
      },
      ...(ctx.plan.allergieen ? { allergieen: [...ctx.plan.allergieen] } : {}),
    });
    if (!eigen || (ec && nietGeschikt(k, ec))) {
      overgeslagen.push(k.title);
      continue;
    }
    const datum = vrij[dagIndex];
    if (!datum) break;
    dagIndex++;
    menu.push({
      datum,
      moment: ctx.hoofdMoment,
      van: null,
      naar: k.title,
      uitleg: k.minuten ? `${k.minuten} min · uit "${o.naam}"` : `uit "${o.naam}"`,
    });
    stappen.push({ soort: "erbij", datum, moment: ctx.hoofdMoment, recipeId: k.id, personen });
  }
  const waarschuwingen: string[] = [];
  if (overgeslagen.length)
    waarschuwingen.push(
      `Niet ingepland, want het past niet voor iedereen die meeëet: ${namenLijst(overgeslagen)}.`,
    );
  if (onbekend.length)
    waarschuwingen.push(
      `${onbekend.length} ${onbekend.length === 1 ? "recept staat" : "recepten staan"} niet bij je eigen recepten (bv. van een maker). Bewaar ${onbekend.length === 1 ? "het" : "ze"} eerst als eigen recept om ${onbekend.length === 1 ? "het" : "ze"} in te plannen.`,
    );
  const nietGepland = o.receptIds.length - onbekend.length - overgeslagen.length - menu.length;
  if (nietGepland > 0)
    waarschuwingen.push(
      `Geen vrije dag meer voor ${nietGepland} ${nietGepland === 1 ? "recept" : "recepten"} in de komende twee weken. Bestaande maaltijden blijven staan.`,
    );
  if (!stappen.length)
    return leegVoorstel(titel, "Foodlo kon geen recept uit deze verzameling inplannen.", {
      waarschuwingen,
    });
  return {
    titel,
    menu,
    lijst: lijstVerschil(
      ctx,
      stappen.map((s) => ({ van: null, naar: s.soort === "erbij" ? s.recipeId : null })),
      [],
    ),
    kost: kostVerschil(
      ctx,
      stappen.map((s) => ({ van: null, naar: s.soort === "erbij" ? s.recipeId : null, personen })),
    ),
    eters: eters.length
      ? menu.map((m) => ({ datum: m.datum, namen: eters.map((e) => e.naam) }))
      : [],
    waarschuwingen,
    stappen,
  };
}

const MOMENT_NAAM: Record<string, string> = {
  ontbijt: "ontbijt",
  middageten: "middageten",
  avondeten: "avondeten",
  maaltijd: "eten",
};
const MOMENT_RANG = ["ontbijt", "middageten", "avondeten"];

/**
 * A-032 — "Wat eten we vandaag?": toont wat gepland staat (met wie meeëet en of het past).
 * Verandert niets; een vervanging pas als je erom vraagt ("vervang vandaag").
 */
function watEten(ctx: AssistentContext, datum: string): Voorstel {
  const dag = dagNaam(datum, ctx.vandaag);
  const titel = `Op het menu ${dag}`;
  const rijen = ctx.rijen
    .filter((r) => r.datum === datum)
    .sort((a, b) => MOMENT_RANG.indexOf(a.moment) - MOMENT_RANG.indexOf(b.moment));
  if (!rijen.length)
    return leegVoorstel(
      titel,
      `Voor ${dag} staat nog niets gepland. Wil je een voorstel? Vraag: "vervang ${dag}" of "ik heb ${dag} 20 minuten".`,
    );
  const waarschuwingen: string[] = [];
  const ideeen: Idee[] = rijen.map((r) => {
    const k = kandidaatVan(ctx, r.recipeId);
    const eters = etersVan(ctx, r.eterIds);
    const ec = etersContext(ctx, eters);
    const oordeel = k && ec ? maaltijdOordeel(k, ec) : null;
    if (oordeel?.titel && oordeel.niveau === "hard")
      waarschuwingen.push(`${r.titel}: ${oordeel.titel.toLowerCase()}.`);
    const delen = [
      MOMENT_NAAM[r.moment] ?? r.moment,
      r.personen ? `${r.personen} ${r.personen === 1 ? "persoon" : "personen"}` : null,
      eters.length > 1 ? `eet mee: ${namenLijst(eters.map((e) => e.naam))}` : null,
    ].filter(Boolean);
    return {
      id: r.recipeId ?? r.id,
      title: r.titel,
      minuten: k?.minuten ?? 0,
      reden: delen.join(" · "),
      ...(r.recipeId ? {} : { geenLink: true }),
    };
  });
  return leegVoorstel(
    titel,
    `${dag.charAt(0).toUpperCase()}${dag.slice(1)} eet je dit. Open het recept om te beginnen met koken. Liever iets anders? Vraag: "vervang ${dag}".`,
    { ideeen, waarschuwingen },
  );
}

/** Het gerecht waar "dit" over gaat: het genoemde recept, anders het hoofdgerecht van vandaag. */
function receptVoorVraag(
  ctx: AssistentContext,
  receptId: string | undefined,
): { k: PlanKandidaat | null; titel: string | null } {
  if (receptId) {
    const k = kandidaatVan(ctx, receptId);
    return { k, titel: k?.title ?? null };
  }
  const rij = rijOp(ctx, ctx.vandaag);
  return { k: kandidaatVan(ctx, rij?.recipeId ?? null), titel: rij?.titel ?? null };
}

/**
 * A-033 — "Past stoofvlees voor Gust?": dezelfde controle als overal, voor één gezinslid.
 * De reden alleen als dat lid ze deelt; geen gezondheidsadvies.
 */
function pastVoor(
  ctx: AssistentContext,
  o: { naam: string; zoek: string; receptId?: string | undefined },
): Voorstel {
  const lid = ctx.leden.find((l) => l.naam === o.naam);
  const { k, titel: gerecht } = receptVoorVraag(ctx, o.receptId);
  const titel = `Past het voor ${o.naam}?`;
  if (!lid)
    return leegVoorstel(titel, `${o.naam} staat niet bij je gezin. Voeg ${o.naam} toe in Gezin.`);
  if (!k)
    return leegVoorstel(
      titel,
      o.zoek
        ? `Foodlo vond geen eigen recept "${o.zoek}". Open het recept: daar staat bovenaan voor wie het niet past.`
        : 'Over welk gerecht? Bijvoorbeeld: "past stoofvlees voor Gust?"',
    );
  const ec = etersContext(ctx, [lid])!;
  const oordeel = maaltijdOordeel(k, ec);
  const regel = [...oordeel.hard, ...oordeel.zacht][0];
  const link = {
    ideeen: [{ id: k.id, title: k.title, minuten: k.minuten, reden: "Open het recept" }],
  };
  const naam = gerecht ?? k.title;
  if (oordeel.niveau === "hard")
    return leegVoorstel(
      titel,
      `${naam} is niet geschikt voor ${o.naam}${regel?.reden ? `: ${regel.reden}` : ""}. Op het recept kan je een vervanger zoeken of "${o.naam} eet niet mee" kiezen.`,
      link,
    );
  if (oordeel.niveau === "zacht")
    return leegVoorstel(
      titel,
      `${naam} eet ${o.naam} liever niet${regel?.reden ? ` (${regel.reden})` : ""}. Het mag wel.`,
      link,
    );
  if (oordeel.onbekend.length)
    return leegVoorstel(
      titel,
      `Foodlo kan ${naam} niet nakijken voor ${o.naam}: er staan geen ingrediënten bij. Kijk het zelf na.`,
      link,
    );
  return leegVoorstel(
    titel,
    `Foodlo vond niets in ${naam} dat botst met wat ${o.naam} niet mag of niet eet. Lees altijd het etiket.`,
    link,
  );
}

/** A-033 — "Maak de stoofvlees glutenvrij": naar "Pas aan" op het recept (met voorstel). */
function aanpassenVoorstel(
  ctx: AssistentContext,
  o: { zoek: string; receptId?: string | undefined; doel: string },
): Voorstel {
  const { k } = receptVoorVraag(ctx, o.receptId);
  const wat = o.doel === "vegetarisch" ? "vegetarisch" : o.doel.replace("zonder-", "zonder ");
  if (!k)
    return leegVoorstel(
      `Een recept ${wat} maken`,
      o.zoek
        ? `Foodlo vond geen eigen recept "${o.zoek}". Open het recept en tik op "Vraag Foodlo" → "Pas aan".`
        : 'Welk recept? Bijvoorbeeld: "maak de lasagne vegetarisch".',
    );
  return leegVoorstel(
    `${k.title} ${wat}`,
    `Op het recept toont Foodlo wat er verandert. Je recept blijft zoals het is tot je kiest: als kopie bewaren of aanpassen.`,
    {
      ideeen: [{ id: k.id, title: k.title, minuten: k.minuten, reden: `Toon hoe het ${wat} kan` }],
      aanpassen: o.doel,
    },
  );
}

// ---------------------------------------------------------------- M3: Vraag Foodlo

/** Alle kandidaten: eerst je kookboek, dan de Foodlo-keuken en makers (zonder dubbels). */
function alleKandidaten(ctx: AssistentContext): PlanKandidaat[] {
  const eigen = ctx.plan.kandidaten;
  const ids = new Set(eigen.map((k) => k.id));
  return [...eigen, ...(ctx.extra ?? []).filter((k) => !ids.has(k.id))];
}

function ideeVan(k: DagKeuze | PlanKandidaat, reden: string): Idee {
  const kand = "kandidaat" in k ? k.kandidaat : k;
  return {
    id: kand.id,
    title: kand.title,
    minuten: kand.minuten,
    reden,
    label: bronLabel(kand.bron),
    ...(kand.bron?.soort === "catalogus" ? { catalogus: true } : {}),
  };
}

/** Eerste dag vanaf `van` zonder hoofdmaaltijd (hooguit 13 dagen verder), anders `van`. */
function eersteVrijeDag(ctx: AssistentContext, van = ctx.vandaag): string {
  for (let i = 0; i < 14; i++) {
    const d = plusDagen(van, i);
    if (!ctx.rijen.some((r) => r.datum === d && r.moment === ctx.hoofdMoment)) return d;
  }
  return van;
}

/** Gerechten (alle bronnen) die passen voor iedereen die meeëet, beste eerst. */
function veiligeLijst(
  ctx: AssistentContext,
  datum: string,
  opties: { maxMinuten?: number; versoepel?: PlanContext["versoepel"] } = {},
): DagKeuze[] {
  const rij = rijOp(ctx, datum);
  const eters = etersVan(ctx, rij?.eterIds ?? null);
  const dag = dagVan(
    ctx,
    rij,
    datum,
    eters,
    opties.maxMinuten ? { maxMinuten: opties.maxMinuten } : {},
  );
  const plan = basisPlan(ctx, [dag], {
    kandidaten: alleKandidaten(ctx),
    versoepel: opties.versoepel ?? ["tijd", "herhaling", "apparatuur", "ervaring"],
  });
  return rangschikDag(plan, dag).lijst;
}

function receptAanpassen(
  ctx: AssistentContext,
  o: Extract<Opdracht, { soort: "recept-aanpassen" }>,
): Voorstel {
  const k = kandidaatVan(ctx, o.receptId ?? null);
  if (!k)
    return leegVoorstel(
      "Recept aanpassen",
      o.zoek
        ? `Foodlo vond geen recept "${o.zoek}". Open het recept en vraag het daar.`
        : 'Over welk recept? Open een recept en vraag bijvoorbeeld: "maak dit voor 6 personen".',
    );
  if (k.bron?.soort === "catalogus")
    return leegVoorstel(
      `${k.title} aanpassen`,
      "Dit recept komt uit de Foodlo-keuken. Bewaar het eerst bij je recepten; daarna kan Foodlo het aanpassen.",
    );
  const regels = (k.regels ?? []).map((r) => ({ ...r }));
  if (!regels.length)
    return leegVoorstel(
      `${k.title} aanpassen`,
      "Dit recept heeft nog geen ingrediënten met hoeveelheden. Vul ze eerst aan.",
    );
  const eters = etersUit(
    {
      allergieen: [...(ctx.plan.allergieen ?? [])],
      ...(ctx.plan.dieet ? { dieet: ctx.plan.dieet } : {}),
    },
    ctx.leden,
    ctx.voeding,
    ctx.kijkerId,
  );
  const aanpassing = maakSamengesteld(
    {
      title: k.title,
      servings: k.servings && k.servings > 0 ? k.servings : ctx.standaardPersonen,
      tags: k.tags ?? [],
      instructions: ctx.stappen?.[k.id] ?? [],
    },
    regels,
    {
      ...(o.personen ? { personen: o.personen } : {}),
      zonder: o.zonder,
      weglaten: o.weglaten,
      vegetarisch: o.vegetarisch,
    },
    eters,
  );
  const teKopen = aanpassing.ingredienten.filter(
    (i) => i.name.trim() && !isBasis(i.name) && !zitInVoorraad(i.name, [...ctx.inHuis]),
  );
  return {
    titel: aanpassing.titelKopie,
    menu: [],
    lijst: { erbij: teKopen.map((i) => i.name), eraf: [] },
    kost: null,
    eters: [],
    waarschuwingen: aanpassing.waarschuwingen,
    stappen: [],
    recept: { receptId: k.id, titel: k.title, aanpassing, teKopen },
  };
}

function zoekRecept(
  ctx: AssistentContext,
  o: Extract<Opdracht, { soort: "zoek-recept" }>,
): Voorstel {
  const titel = o.zoek ? `Recepten met "${o.zoek}"` : "Recepten voor jou";
  const woorden = normaliseerTekst(o.zoek)
    .split(" ")
    .filter((w) => w.length >= 3);
  const past = (k: PlanKandidaat) => {
    if (!woorden.length) return true;
    const tekst = normaliseerTekst(
      [
        k.title,
        ...k.ingredienten,
        ...(k.tags ?? []),
        k.bron?.soort === "maker" ? k.bron.maker : "",
      ].join(" "),
    );
    return woorden.every((w) => tekst.includes(w));
  };
  let lijst = veiligeLijst(ctx, ctx.vandaag).filter((k) => past(k.kandidaat));
  if (o.snel) lijst = lijst.filter((k) => k.minuten > 0 && k.minuten <= 30);
  if (o.vega) lijst = lijst.filter((k) => soortVanKandidaat(k.kandidaat) === "vega");
  if (o.goedkoop)
    lijst = [...lijst].sort((a, b) => (bekendeKost(a.kost) ?? 99) - (bekendeKost(b.kost) ?? 99));
  if (!woorden.length && !o.snel && !o.vega && !o.goedkoop)
    return leegVoorstel(
      titel,
      'Waarmee? Bijvoorbeeld: "zoek een recept met kip" of "zoek een snel vegetarisch recept".',
    );
  const ideeen = lijst
    .slice(0, 5)
    .map((k) =>
      ideeVan(
        k,
        [
          o.goedkoop && bekendeKost(k.kost) ? `≈ ${euro(bekendeKost(k.kost)!)}` : null,
          redenVan(k, []),
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
  if (!ideeen.length)
    return leegVoorstel(
      titel,
      "Foodlo vond geen recept dat past (bij je allergieën, dieet en wie meeëet). Probeer een ander woord.",
    );
  return leegVoorstel(
    titel,
    "Uit je recepten, de Foodlo-keuken en makers die je volgt. Alles past bij je allergieën en dieet en bij wie meeëet.",
    { ideeen, plannen: { datum: eersteVrijeDag(ctx) } },
  );
}

function ideeDag(ctx: AssistentContext, datum: string): Voorstel {
  const dn = dagNaam(datum, ctx.vandaag);
  const titel = `Ideeën voor ${dn}`;
  if (datum < ctx.vandaag) return leegVoorstel(titel, `${dn} is al voorbij.`);
  const rij = rijOp(ctx, datum);
  const ideeen = veiligeLijst(ctx, datum, { versoepel: ["herhaling", "apparatuur"] })
    .filter((k) => k.id !== rij?.recipeId)
    .slice(0, 3)
    .map((k) => ideeVan(k, redenVan(k, etersVan(ctx, rij?.eterIds ?? null))));
  if (!ideeen.length)
    return leegVoorstel(titel, "Foodlo vond geen gerecht dat voor iedereen past.");
  return leegVoorstel(
    titel,
    rij
      ? `Er staat al ${rij.titel} gepland. "Plan dit" vervangt het (met ongedaan maken).`
      : "Kies er een en tik op Plan dit. Je ziet eerst wat er verandert.",
    { ideeen, plannen: { datum } },
  );
}

/** Een weekmenu voor de lege dagen van..tot (zelfde engine als "Stel je week samen"). */
function weekMaken(ctx: AssistentContext, o: Extract<Opdracht, { soort: "week-maken" }>): Voorstel {
  const titel = `Weekmenu ${dagNaam(o.van, ctx.vandaag)} tot ${dagNaam(o.tot, ctx.vandaag)}${o.goedkoop ? " (goedkoop)" : ""}`;
  const dagen: PlanDag[] = [];
  const bezet: string[] = [];
  const eters = etersVan(ctx, null);
  for (let d = o.van; d <= o.tot; d = plusDagen(d, 1)) {
    if (d < ctx.vandaag) continue;
    const rij = ctx.rijen.find((r) => r.datum === d && r.moment === ctx.hoofdMoment);
    if (rij) {
      bezet.push(d);
      continue;
    }
    const wd = (new Date(`${d}T12:00:00`).getDay() + 6) % 7;
    const gewoonte = ctx.voorkeuren?.perDag[String(wd)]?.maxMinuten ?? 0;
    const max = o.snel ? 30 : gewoonte || 0;
    dagen.push(dagVan(ctx, null, d, eters, max ? { maxMinuten: max } : {}));
  }
  if (!dagen.length)
    return leegVoorstel(
      titel,
      "Alle dagen in die periode hebben al een maaltijd. Er verandert niets.",
    );
  const plan = basisPlan(ctx, dagen, {
    kandidaten: alleKandidaten(ctx),
    alGepland: new Set(ctx.rijen.filter((r) => r.recipeId).map((r) => r.recipeId!)),
    vast: ctx.rijen
      .filter((r) => r.recipeId)
      .map((r) => ({ datum: r.datum, recipeId: r.recipeId! })),
  });
  let menu = stelMenuSamen(plan);
  if (o.goedkoop) menu = maakGoedkoper(plan, menu).menu;
  const gekozen = menu.dagen.filter((d) => d.keuze);
  const leeg = menu.dagen.filter((d) => !d.keuze);
  const waarschuwingen: string[] = [];
  if (leeg.length)
    waarschuwingen.push(
      `${leeg.length} ${leeg.length === 1 ? "dag blijft" : "dagen blijven"} leeg: ${namenLijst(leeg.map((d) => dagNaam(d.datum, ctx.vandaag)))}. Foodlo vond geen gerecht dat voor iedereen past.`,
    );
  if (bezet.length)
    waarschuwingen.push(
      `Wat al gepland staat, blijft staan (${namenLijst(bezet.map((d) => dagNaam(d, ctx.vandaag)))}).`,
    );
  if (!gekozen.length)
    return leegVoorstel(titel, waarschuwingen[0] ?? "Geen voorstel.", { waarschuwingen });
  const kopieer = gekozen.map((d) => d.keuze!.kandidaat).filter(isExtern);
  if (kopieer.length)
    waarschuwingen.push(
      `${kopieer.length} ${kopieer.length === 1 ? "recept is" : "recepten zijn"} nieuw voor jou; bij "Doe maar" komen ze in je kookboek.`,
    );
  if (menu.budget)
    waarschuwingen.push(
      menu.budget.status === "over"
        ? `Schatting: ${euro(menu.kost.totaal)}, boven je weekbudget van ${euro(menu.budget.bedrag)}.`
        : `Schatting: ${euro(menu.kost.totaal)}, binnen je weekbudget van ${euro(menu.budget.bedrag)}.`,
    );
  const r = (x: number) => Math.round(x * 100) / 100;
  return {
    titel,
    menu: gekozen.map((d) => ({
      datum: d.datum,
      moment: d.moment ?? ctx.hoofdMoment,
      van: null,
      naar: d.keuze!.title,
      uitleg: [
        bronLabel(d.keuze!.kandidaat.bron),
        d.keuze!.minuten ? `${d.keuze!.minuten} min` : null,
        bekendeKost(d.keuze!.kost) ? `≈ ${euro(bekendeKost(d.keuze!.kost)!)}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    })),
    lijst: lijstVerschil(
      ctx,
      gekozen.map((d) => ({ van: null, naar: d.keuze!.id })),
      [],
    ),
    kost: { voor: 0, na: r(menu.kost.totaal), verschil: r(menu.kost.totaal) },
    eters: eters.length
      ? gekozen.map((d) => ({ datum: d.datum, namen: eters.map((e) => e.naam) }))
      : [],
    waarschuwingen,
    stappen: gekozen.map((d) => ({
      soort: "erbij" as const,
      datum: d.datum,
      moment: d.moment ?? ctx.hoofdMoment,
      recipeId: d.keuze!.id,
      personen: d.keuze!.personen,
    })),
    ...(kopieer.length ? { kopieer } : {}),
  };
}

function lijstItem(ctx: AssistentContext, o: Extract<Opdracht, { soort: "lijst-item" }>): Voorstel {
  const erbij = o.actie === "erbij";
  const titel = erbij ? "Op je lijst" : "Van je lijst";
  const waarschuwingen: string[] = [];
  if (erbij && ctx.plan.allergieen?.length) {
    const t = allergenenIn(o.producten, [...ctx.plan.allergieen]);
    if (t.length) waarschuwingen.push(`Let op: ${t.map(trefferRegel).join(", ")} (jouw allergie).`);
  }
  return {
    titel,
    menu: [],
    lijst: erbij ? { erbij: o.producten, eraf: [] } : { erbij: [], eraf: o.producten },
    kost: null,
    eters: [],
    waarschuwingen,
    stappen: [{ soort: "lijst-item", actie: o.actie, producten: o.producten }],
  };
}

/**
 * Eén recept inplannen. Altijd opnieuw gecontroleerd (ook als een taalmodel het noemde): je
 * allergie, dieet en "liever niet", en iedereen die die dag meeëet.
 */
function planRecept(ctx: AssistentContext, o: { receptId: string; datum: string }): Voorstel {
  const k = kandidaatVan(ctx, o.receptId);
  const dn = dagNaam(o.datum, ctx.vandaag);
  const titel = `${k?.title ?? "Recept"} op ${dn}`;
  if (!k) return leegVoorstel(titel, "Foodlo vond dat recept niet (meer). Kies een ander idee.");
  if (o.datum < ctx.vandaag)
    return leegVoorstel(titel, `${dn} is al voorbij. Kies een dag vanaf vandaag.`);
  const rij = rijOp(ctx, o.datum);
  const eters = etersVan(ctx, rij?.eterIds ?? null);
  const ec = etersContext(ctx, eters);
  const eigen =
    magVoorstellen(k, { allergieen: ctx.plan.allergieen, dieet: ctx.plan.dieet }) &&
    !vermijdWoorden(ctx.plan.vermijd ?? "").some((w) =>
      normaliseerTekst([k.title, ...k.ingredienten].join(" ")).includes(normaliseerTekst(w)),
    );
  if (!eigen || (ec && (nietGeschikt(k, ec) || (isExtern(k) && onzekerBuitenKookboek(k, ec)))))
    return leegVoorstel(
      `Niet ingepland: ${k.title}`,
      "Foodlo plant dit niet in: het past niet bij de allergieën, het dieet of de voorkeuren van iedereen die meeëet. Er is niets veranderd.",
      { geblokkeerd: true },
    );
  if (rij?.recipeId === k.id)
    return leegVoorstel(titel, `${k.title} staat ${dn} al gepland. Er verandert niets.`);
  const personen = personenVan(ctx, rij, eters);
  return {
    titel,
    menu: [
      {
        datum: o.datum,
        moment: rij?.moment ?? ctx.hoofdMoment,
        van: rij?.titel ?? null,
        naar: k.title,
        uitleg: [
          bronLabel(k.bron),
          redenVan(keuzeVoor(basisPlan(ctx, []), k, dagVan(ctx, rij, o.datum, eters)), eters),
        ]
          .filter(Boolean)
          .join(" · "),
      },
    ],
    lijst: lijstVerschil(ctx, [{ van: rij?.recipeId ?? null, naar: k.id }], []),
    kost: kostVerschil(ctx, [{ van: rij?.recipeId ?? null, naar: k.id, personen }]),
    eters: eters.length ? [{ datum: o.datum, namen: eters.map((e) => e.naam) }] : [],
    waarschuwingen: isExtern(k)
      ? [`Nieuw voor jou: bij "Doe maar" komt ${k.title} in je kookboek.`]
      : [],
    stappen: [
      rij
        ? { soort: "vervang", planId: rij.id, recipeId: k.id }
        : { soort: "erbij", datum: o.datum, moment: ctx.hoofdMoment, recipeId: k.id, personen },
    ],
    ...(isExtern(k) ? { kopieer: [k] } : {}),
  };
}

function goedkoperAlternatief(
  ctx: AssistentContext,
  o: { zoek: string; receptId?: string | undefined },
): Voorstel {
  const k = kandidaatVan(ctx, o.receptId ?? null);
  const titel = `Goedkoper dan ${k?.title ?? o.zoek ?? "dit"}`;
  if (!k) return leegVoorstel(titel, "Over welk recept? Open een recept en vraag het daar.");
  const personen = ctx.standaardPersonen;
  const eigen = bekendeKost(kostVoor(k, personen, ctx.plan.prijsBron));
  if (eigen === null)
    return leegVoorstel(
      titel,
      `Foodlo kan de kost van ${k.title} niet schatten (geen hoeveelheden).`,
    );
  const gepland = ctx.rijen.find((r) => r.recipeId === k.id && r.datum >= ctx.vandaag);
  const ideeen = veiligeLijst(ctx, gepland?.datum ?? ctx.vandaag)
    .filter((x) => x.id !== k.id)
    .map((x) => ({ x, kost: bekendeKost(kostVoor(x.kandidaat, personen, ctx.plan.prijsBron)) }))
    .filter((x): x is { x: DagKeuze; kost: number } => x.kost !== null && x.kost < eigen - 0.5)
    .sort((a, b) => a.kost - b.kost)
    .slice(0, 3)
    .map(({ x, kost }) =>
      ideeVan(x, `≈ ${euro(kost)} voor ${personen} (${euro(eigen - kost)} goedkoper)`),
    );
  if (!ideeen.length)
    return leegVoorstel(
      titel,
      `${k.title} kost ≈ ${euro(eigen)} voor ${personen}. Foodlo vond niets goedkopers dat voor iedereen past.`,
    );
  return leegVoorstel(
    titel,
    `${k.title} kost ≈ ${euro(eigen)} voor ${personen} (schatting). Deze passen ook voor iedereen:`,
    { ideeen, plannen: { datum: gepland?.datum ?? eersteVrijeDag(ctx) } },
  );
}

function pastGezin(
  ctx: AssistentContext,
  o: { zoek: string; receptId?: string | undefined },
): Voorstel {
  const { k, titel: gerecht } = receptVoorVraag(ctx, o.receptId);
  const titel = "Past het voor iedereen?";
  if (!k)
    return leegVoorstel(titel, 'Over welk gerecht? Bijvoorbeeld: "past stoofvlees voor iedereen?"');
  const eters = etersVan(ctx, null);
  const ec = etersContext(ctx, eters);
  const naam = gerecht ?? k.title;
  const link = {
    ideeen: [{ id: k.id, title: k.title, minuten: k.minuten, reden: "Open het recept" }],
  };
  if (!ec) {
    const ok = magVoorstellen(k, { allergieen: ctx.plan.allergieen, dieet: ctx.plan.dieet });
    return leegVoorstel(
      titel,
      ok
        ? `${naam} past bij jouw allergieën en dieet. Je hebt nog geen gezin ingesteld. Lees altijd het etiket.`
        : `${naam} past niet bij jouw allergieën of dieet.`,
      link,
    );
  }
  const oordeel = maaltijdOordeel(k, ec);
  if (oordeel.niveau === "hard")
    return leegVoorstel(
      titel,
      `${naam}: ${etiketVoorEters(oordeel.hard) ?? "past niet voor iedereen"}. Vraag "maak dit vegetarisch" of "zonder …", of kies iets anders.`,
      link,
    );
  if (oordeel.onbekend.length)
    return leegVoorstel(
      titel,
      `Foodlo kan ${naam} niet helemaal nakijken: er ontbreken ingrediënten.`,
      link,
    );
  return leegVoorstel(
    titel,
    `Foodlo vond niets in ${naam} dat botst met wie meeëet (${namenLijst(eters.map((e) => e.naam))}). Lees altijd het etiket.`,
    link,
  );
}

/** Woorden die je al vermijdt (zoals de planner ze leest). */
function bekendVermeden(ctx: AssistentContext): string[] {
  return vermijdWoorden(ctx.voorkeuren?.vermijd ?? ctx.plan.vermijd ?? "");
}

function voorkeurVoorstel(ctx: AssistentContext, w: VoorkeurWijziging): Voorstel {
  const huidig = ctx.voorkeuren?.vermijd ?? ctx.plan.vermijd ?? "";
  const uitleg =
    "Foodlo bewaart dit in je voorkeuren (Mijn kookprofiel), niet als vrije tekst bij de AI. Daar kan je het altijd zien en wissen.";
  if (w.soort === "dag-tijd") {
    const dag = WEEKDAGEN[w.weekdag]![0];
    const nu = ctx.voorkeuren?.perDag[String(w.weekdag)]?.maxMinuten ?? 0;
    if (nu === w.minuten)
      return leegVoorstel(
        "Dat wist Foodlo al",
        `Op ${dag} kookt Foodlo al hooguit ${w.minuten} minuten.`,
      );
    return {
      ...leegVoorstel("Onthouden?", ""),
      leeg: undefined,
      voorkeur: {
        perDag: { weekdag: w.weekdag, maxMinuten: w.minuten },
        regels: [`Op ${dag}: weinig tijd (hooguit ${w.minuten} minuten koken)`],
      },
      waarschuwingen: [uitleg],
    };
  }
  const bekend = bekendVermeden(ctx).map(normaliseerTekst);
  if (w.soort === "vermijd") {
    const nieuw = w.woorden.filter((x) => !bekend.includes(normaliseerTekst(x)));
    if (!nieuw.length)
      return leegVoorstel("Dat wist Foodlo al", `Foodlo vermijdt al: ${namenLijst(w.woorden)}.`);
    const vermijd = [huidig.trim(), ...nieuw].filter(Boolean).join(", ").slice(0, 300);
    return {
      ...leegVoorstel("Onthouden?", ""),
      leeg: undefined,
      voorkeur: { vermijd, regels: nieuw.map((x) => `Liever geen ${x}`) },
      waarschuwingen: [uitleg],
    };
  }
  const weg = w.woorden.map(normaliseerTekst);
  const blijft = vermijdWoorden(huidig).filter((x) => !weg.includes(normaliseerTekst(x)));
  if (blijft.length === vermijdWoorden(huidig).length)
    return leegVoorstel("Niets te vergeten", `Foodlo had ${namenLijst(w.woorden)} niet bewaard.`);
  return {
    ...leegVoorstel("Vergeten?", ""),
    leeg: undefined,
    voorkeur: {
      vermijd: blijft.join(", "),
      regels: w.woorden.map((x) => `${x} mag weer`),
    },
    waarschuwingen: [uitleg],
  };
}

const PIKANT = ["chili", "sambal", "cayennepeper", "harissa"];

function feedbackVoorstel(ctx: AssistentContext, gevoel: Feedback, receptId?: string): Voorstel {
  const { k } = receptVoorVraag(ctx, receptId);
  const link = k
    ? { ideeen: [{ id: k.id, title: k.title, minuten: k.minuten, reden: "Open het recept" }] }
    : {};
  switch (gevoel) {
    case "pittig": {
      const v = voorkeurVoorstel(ctx, { soort: "vermijd", woorden: PIKANT });
      return {
        ...v,
        titel: v.voorkeur ? "Voortaan minder pikant?" : v.titel,
        waarschuwingen: v.voorkeur
          ? [
              "Foodlo stelt dan geen gerechten meer voor met chili, sambal, cayennepeper of harissa. Tip: doe de pikante saus apart op tafel.",
              ...v.waarschuwingen,
            ]
          : v.waarschuwingen,
      };
    }
    case "zout":
      return leegVoorstel(
        "Te zout",
        "Tip: zout pas op het einde en proef eerst. Is het al te zout? Voeg wat ongezouten aardappel, room of water toe.",
        link,
      );
    case "flauw":
      return leegVoorstel(
        "Te flauw",
        "Tip: een scheutje citroensap of azijn, wat extra zout of verse kruiden op het einde maakt veel goed.",
        link,
      );
    case "lekker":
      return leegVoorstel(
        "Fijn dat het smaakte!",
        "Geef het sterren op het recept: dan stelt Foodlo het vaker voor.",
        link,
      );
    case "niet-lekker":
      return leegVoorstel(
        "Jammer",
        "Geef het 1 of 2 sterren op het recept: dan stelt Foodlo het minder vaak voor. Er is niets veranderd.",
        link,
      );
  }
}

/** Het voorstel voor een opdracht. Verandert niets. */
export function maakActieVoorstel(o: Opdracht, ctx: AssistentContext): Voorstel {
  switch (o.soort) {
    case "goedkoper":
      return goedkoper(ctx);
    case "vervang":
      return vervang(ctx, o);
    case "weinig-tijd":
      return vervang(ctx, { datum: o.datum, maxMinuten: o.minuten });
    case "eter":
      return eter(ctx, o);
    case "niet-thuis":
      return nietThuis(ctx, o.datum);
    case "verplaats":
      return verplaats(ctx, o.van, o.naar);
    case "op-lijst":
      return opLijst(ctx, o);
    case "wat-met":
      return watMet(ctx, o.ingredient, o.voorraad);
    case "restjes":
      return restjesVoorstel(ctx);
    case "collectie":
      return collectieVoorstel(ctx, o);
    case "wat-eten":
      return watEten(ctx, o.datum);
    case "past-voor":
      return pastVoor(ctx, o);
    case "aanpassen":
      return aanpassenVoorstel(ctx, o);
    case "kookvraag":
      return leegVoorstel("Kookvraag", o.antwoord);
    case "recept-aanpassen":
      return receptAanpassen(ctx, o);
    case "zoek-recept":
      return zoekRecept(ctx, o);
    case "idee-dag":
      return ideeDag(ctx, o.datum);
    case "week-maken":
      return weekMaken(ctx, o);
    case "lijst-item":
      return lijstItem(ctx, o);
    case "plan-recept":
      return planRecept(ctx, o);
    case "goedkoper-alternatief":
      return goedkoperAlternatief(ctx, o);
    case "week-kost":
      return weekKostVoorstel(ctx);
    case "past-gezin":
      return pastGezin(ctx, o);
    case "voorkeur":
      return voorkeurVoorstel(ctx, o.wijziging);
    case "allergie-melding":
      return leegVoorstel(
        "Allergieën en dieet",
        "Een allergie of dieet bewaart Foodlo niet uit een gesprek. Zet het in Mijn allergieën: daar vraagt Foodlo eerst je toestemming, en het gaat nooit naar de AI.",
        { link: { naar: "/mijn-voeding", tekst: "Open Mijn allergieën" } },
      );
    case "feedback":
      return feedbackVoorstel(ctx, o.gevoel, o.receptId);
  }
}

/**
 * Laatste controle vóór "Doe maar": elk gerecht dat erbij komt, past bij je eigen regels én bij
 * iedereen die die dag meeëet. Geeft de titels die niet passen (leeg = in orde). Dubbel met de
 * engine, bewust: een voorstel met een allergeen mag nooit uitgevoerd worden.
 */
export function onveiligInVoorstel(v: Voorstel, ctx: AssistentContext): string[] {
  const uit: string[] = [];
  const etersPerPlan = new Map<string, string[] | null>();
  for (const s of v.stappen) if (s.soort === "eters") etersPerPlan.set(s.planId, s.lidIds);
  if (v.recept) {
    // Je eigen allergie blijft een harde grens, ook voor een variant.
    const k = kandidaatVan(ctx, v.recept.receptId);
    const namen = v.recept.aanpassing.ingredienten.map((i) => i.name);
    if (
      !k ||
      !magVoorstellen(
        { title: v.recept.aanpassing.titelKopie, ingredienten: namen },
        { allergieen: ctx.plan.allergieen, dieet: null },
      )
    )
      uit.push(v.recept.titel);
  }
  for (const s of v.stappen) {
    if (s.soort !== "vervang" && s.soort !== "erbij" && s.soort !== "lijst") continue;
    const k = kandidaatVan(ctx, s.recipeId);
    if (!k) {
      uit.push(s.recipeId);
      continue;
    }
    const eigen = toegelaten(k, {
      voorkeur: {
        maxMinuten: 0,
        soort: null,
        vermijd: ctx.plan.vermijd ?? "",
        dieet: ctx.plan.dieet,
      },
      ...(ctx.plan.allergieen ? { allergieen: [...ctx.plan.allergieen] } : {}),
    });
    if (s.soort === "lijst") {
      // Op de lijst zetten is jouw keuze; je eigen allergie blijft wel een harde grens.
      if (!eigen) uit.push(k.title);
      continue;
    }
    const rij = s.soort === "vervang" ? ctx.rijen.find((r) => r.id === s.planId) : null;
    const ids = (rij && etersPerPlan.get(rij.id)) ?? rij?.eterIds ?? null;
    const ec = etersContext(ctx, etersVan(ctx, ids));
    if (!eigen || (ec && nietGeschikt(k, ec))) uit.push(k.title);
  }
  return uit;
}

/** Recepten die door dit voorstel nieuw op tafel komen (voor de servercontrole). */
export function nieuweRecepten(v: Voorstel): string[] {
  return [
    ...new Set(
      v.stappen.flatMap((s) => (s.soort === "vervang" || s.soort === "erbij" ? [s.recipeId] : [])),
    ),
  ];
}

/** "Marie, Jan en Gust" voor de verschillen. */
export const wieTekst = (namen: readonly string[]) => namenLijst(namen);
