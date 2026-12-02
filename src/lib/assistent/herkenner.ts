/**
 * P4 — Wie herkent de opdracht? Eerst altijd de vaste regels (opdrachten.ts, gratis, op het
 * toestel). Alleen wat de regels niet herkennen, mag naar een terugval:
 *
 * - `test`: TestHerkenner, vaste voorbeelden voor demo en tests ("Testmodus, geen echte AI");
 * - `ai`: een echte AI-dienst. Er is er nu geen aangesloten: zonder sleutel bestaat deze bron
 *   niet en werkt alles op regels.
 *
 * Een terugval herkent alleen. Hij voert nooit iets uit: zijn uitkomst wordt een gewone opdracht
 * die door hetzelfde voorstel, dezelfde veiligheid en dezelfde bevestiging gaat. Wat naar een AI
 * zou gaan, gaat eerst door `bereidVoorAI` (geen allergieën, dieet of namen). Elke slimme vraag
 * telt mee voor de daglimiet (gebruik.ts).
 */
import { voorAI } from "@/lib/ai/privacy";
import { normaliseerTekst } from "@/lib/zoeken";
import type { Dieet } from "@/lib/kennismaking";
import { herkenVraag, type VraagContext, type VraagHerkenning } from "./intentie";
import { herkenOpdracht, VOORBEELDEN, type Herkenning, type HerkenContext } from "./opdrachten";
import {
  filterAntwoord,
  leesAiUitkomst,
  naarOpdracht,
  type AiUitkomst,
  type TaalInvoer,
  type TaalModelProvider,
} from "./taalmodel";

export type HerkenBron = "regels" | "test" | "ai";

export interface OpdrachtHerkenner {
  readonly bron: Exclude<HerkenBron, "regels">;
  /** Krijgt alleen de opgeschoonde zin (bereidVoorAI), nooit gezondheids- of gezinsgegevens. */
  herken(opgeschoond: string, ctx: Pick<HerkenContext, "vandaag">): Promise<Herkenning>;
}

/**
 * Wat een AI te zien zou krijgen: alleen neutrale delen van de zin (voorAI laat allergie, dieet
 * en gezondheid weg) en geen namen van gezinsleden.
 */
export function bereidVoorAI(zin: string, namen: readonly string[]): string {
  let tekst = voorAI(zin).tekst;
  for (const naam of namen) {
    const n = naam.trim();
    if (n.length < 2) continue;
    tekst = tekst.replace(
      new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"),
      "iemand",
    );
  }
  return tekst.slice(0, 200);
}

/** Vaste voorbeelden voor de demo: zo is te zien hoe een terugval werkt, zonder echte AI. */
export class TestHerkenner implements OpdrachtHerkenner {
  readonly bron = "test" as const;
  async herken(opgeschoond: string, ctx: Pick<HerkenContext, "vandaag">): Promise<Herkenning> {
    const t = normaliseerTekst(opgeschoond);
    // A-032: "wat eten we" is een vraag (vaste regel), geen opdracht om te vervangen.
    if (/\bverras\b|\biets lekkers\b/.test(t))
      return { ok: true, opdracht: { soort: "vervang", datum: ctx.vandaag } };
    return { ok: false, reden: "Ook de testmodus herkent dit niet.", voorbeelden: VOORBEELDEN };
  }
}

export type HerkenUitkomst = { herkenning: Herkenning; bron: HerkenBron; teldMee: boolean };

/**
 * Regels eerst; daarna (als er een terugval is en de daglimiet het toelaat) de terugval.
 * Een uitkomst van de terugval met een naam die niet in het gezin zit, telt niet.
 */
export async function herken(
  zin: string,
  ctx: HerkenContext,
  opties: { terugval?: OpdrachtHerkenner | null | undefined; resterend: number },
): Promise<HerkenUitkomst> {
  const regels = herkenOpdracht(zin, ctx);
  if (regels.ok || !opties.terugval) return { herkenning: regels, bron: "regels", teldMee: false };
  if (opties.resterend <= 0)
    return {
      herkenning: {
        ok: false,
        reden: `${regels.reden} De slimme hulp is voor vandaag op; de vaste vragen werken wel.`,
        voorbeelden: regels.voorbeelden,
      },
      bron: "regels",
      teldMee: false,
    };
  try {
    const h = await opties.terugval.herken(bereidVoorAI(zin, ctx.namen ?? []), ctx);
    if (h.ok && h.opdracht.soort === "eter" && !(ctx.namen ?? []).includes(h.opdracht.naam))
      return { herkenning: regels, bron: "regels", teldMee: true };
    return {
      herkenning: h.ok ? h : regels,
      bron: h.ok ? opties.terugval.bron : "regels",
      teldMee: true,
    };
  } catch {
    return { herkenning: regels, bron: "regels", teldMee: false };
  }
}

// ---------------------------------------------------------------- M3: Vraag Foodlo

/** Wat de server (of een test) teruggeeft voor één vraag aan het taalmodel. */
export type KlantAntwoord =
  | { bron: "ai" | "test"; omgeving: "test" | "staging" | "productie"; uitkomst: AiUitkomst }
  | { bron: "geen"; reden: string };

export interface TaalModelKlant {
  vraag(invoer: TaalInvoer): Promise<KlantAntwoord>;
}

/** Een aanbieder rechtstreeks als klant (tests; in de app loopt het via de server). */
export function klantVan(p: TaalModelProvider): TaalModelKlant {
  return {
    async vraag(invoer) {
      const u = leesAiUitkomst((await p.interpreteer(invoer)).tekst);
      if (!u) return { bron: "geen", reden: "onleesbaar" };
      return {
        bron: p.naam === "test" ? "test" : "ai",
        omgeving: p.naam === "test" ? "test" : p.naam === "staging" ? "staging" : "productie",
        uitkomst: u,
      };
    },
  };
}

export type VraagUitkomst = {
  herkenning: VraagHerkenning;
  bron: HerkenBron;
  /** Telt mee voor de daglimiet (er was een slimme vraag). */
  teldMee: boolean;
  omgeving?: "test" | "staging" | "productie" | undefined;
};

/**
 * M3 — Regels eerst (intentie.ts); daarna, als er een taalmodel is en de daglimiet het toelaat,
 * het taalmodel. Het model krijgt alleen de opgeschoonde zin. Zijn uitkomst wordt dezelfde
 * opdracht (naarOpdracht) en gaat door hetzelfde voorstel en dezelfde veiligheid; een
 * antwoordtekst wordt nagekeken op je allergieën en dieet (filterAntwoord).
 */
export async function herkenMetHulp(
  zin: string,
  ctx: VraagContext & {
    regels?: { allergieen?: readonly string[] | undefined; dieet?: Dieet | null | undefined };
  },
  opties: { taalmodel?: TaalModelKlant | null | undefined; resterend: number; scherm: string },
): Promise<VraagUitkomst> {
  const regels = herkenVraag(zin, ctx);
  if (regels.ok || !opties.taalmodel) return { herkenning: regels, bron: "regels", teldMee: false };
  if (opties.resterend <= 0)
    return {
      herkenning: {
        ok: false,
        reden: `${regels.reden} De slimme hulp is voor vandaag op; de vaste vragen werken wel.`,
        voorbeelden: regels.voorbeelden,
      },
      bron: "regels",
      teldMee: false,
    };
  let a: KlantAntwoord;
  try {
    a = await opties.taalmodel.vraag({
      zin: bereidVoorAI(zin, ctx.namen ?? []),
      scherm: opties.scherm,
      recept: ctx.recept ? voorAI(ctx.recept.title).tekst || null : null,
    });
  } catch {
    return { herkenning: regels, bron: "regels", teldMee: false };
  }
  if (a.bron === "geen") return { herkenning: regels, bron: "regels", teldMee: false };
  const bron: HerkenBron = a.bron === "test" ? "test" : "ai";
  const n = naarOpdracht(a.uitkomst, ctx);
  if (!n) return { herkenning: regels, bron: "regels", teldMee: true, omgeving: a.omgeving };
  if ("antwoord" in n) {
    const f = filterAntwoord(n.antwoord, ctx.regels ?? {});
    return {
      herkenning: { ok: true, opdracht: { soort: "kookvraag", antwoord: f.tekst } },
      bron,
      teldMee: true,
      omgeving: a.omgeving,
    };
  }
  return {
    herkenning: { ok: true, opdracht: n.opdracht },
    bron,
    teldMee: true,
    omgeving: a.omgeving,
  };
}
