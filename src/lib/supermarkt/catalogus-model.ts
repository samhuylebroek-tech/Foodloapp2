/**
 * M10-C (DEEL 4B) — Productcatalogus-model, los van de testwinkel.
 *
 * Eén vorm voor elk product dat een (latere, officiële) bron levert: een winkelpartner, Open Food
 * Facts (alleen productinfo), de testwinkel of jouw eigen prijzen. Alle velden uit het masterplan:
 * naam, merk, huismerk, afbeelding, verpakking/inhoud, prijs, prijs per eenheid, promotieprijs,
 * beschikbaarheid, allergenen, voeding, alternatieven, winkel en regio, bron, laatste controle.
 *
 * Prijzen hergebruiken het bestaande herkomstmodel (`prijzen/herkomst.ts`, M9-D): er is geen
 * tweede labelsysteem. `prijsBronSoort` is alleen een benaming bovenop dat model in de woorden van
 * het masterplan (actueel/oud/richt/eigen/schatting/onbekend):
 * - een schatting wordt NOOIT als actuele winkelprijs getoond;
 * - een prijs zonder datum is nooit "actueel";
 * - testgegevens blijven altijd TEST (label "Testprijs (verzonnen)").
 * Allergenen van een bron zijn alleen een EXTRA waarschuwing: Foodlo's eigen regels
 * (`src/lib/veiligheid.ts`) blijven de enige beslissing.
 */
import {
  soortVanWaarneming,
  type PrijsBronSoort,
  type PrijsHerkomst,
} from "@/lib/prijzen/herkomst";
import { naarBasis } from "@/lib/ingredient/eenheden";
import { eenheidsprijs, type Eenheidsprijs } from "./matching";
import type { ProductVoorstel } from "./provider";
import { getalOf, tekstOf } from "./adapters/contract";

export type Beschikbaarheid = "op-voorraad" | "beperkt" | "niet-beschikbaar" | "onbekend";

/** Waar komt het product (en de prijs) vandaan? */
export type CatalogusBron = "partner" | "open-bron" | "testgegevens" | "eigen";

export type Promotie = {
  /** Promotieprijs per verpakking, in eurocent. */
  cent: number;
  /** Tot wanneer (ISO-datum), of null als de bron het niet zegt. */
  tot: string | null;
  /** "2 + 1 gratis", "−30 %" … zoals de bron het zegt (alleen tekst, Foodlo rekent er niet mee). */
  voorwaarde: string | null;
};

/** Voeding per 100 g of 100 ml, als de bron het levert. */
export type Voeding100 = {
  kcal: number | null;
  eiwit: number | null;
  koolhydraten: number | null;
  vet: number | null;
  zout: number | null;
};

export type CatalogusProduct = {
  id: string;
  naam: string;
  merk: string | null;
  huismerk: boolean;
  /** Alleen een https-adres; anders null. */
  afbeelding: string | null;
  /** Inhoud als tekst zoals op de verpakking ("6 × 1 l", "500 g"). */
  inhoud: string;
  /** Inhoud als getal (om verpakkingen te rekenen), of null als de bron het niet geeft. */
  maat: { quantity: number; unit: string } | null;
  /** Prijs per verpakking in eurocent; null = geen prijs (nooit als bedrag tonen). */
  prijsCent: number | null;
  /** Herkomst van die prijs (bron, datum, winkel, test). */
  prijsHerkomst: PrijsHerkomst;
  promotie: Promotie | null;
  beschikbaarheid: Beschikbaarheid;
  allergenen: { bevat: string[]; kanBevatten: string[] } | null;
  voeding: Voeding100 | null;
  /** Id's van alternatieven bij dezelfde winkel (zelfde soort product). */
  alternatieven: string[];
  /** Keten-id uit `winkels.ts` ("colruyt"), of null. */
  winkel: string | null;
  /** Regio of land ("BE", "NL", "BE-VOV"), of null. */
  regio: string | null;
  bron: CatalogusBron;
  /** Wanneer de bron dit product laatst controleerde (ISO), of null. */
  laatsteControle: string | null;
};

/** Prijsbron in de woorden van het masterplan. Afgeleid van het herkomstmodel, nooit opgeslagen. */
export type PrijsBronSoortMasterplan =
  "actueel" | "oud" | "richt" | "eigen" | "schatting" | "onbekend";

export function prijsBronSoort(h: PrijsHerkomst): PrijsBronSoortMasterplan {
  switch (h.soort) {
    case "geverifieerd":
      return h.bron === "eigen" ? "eigen" : "actueel";
    case "ouder":
      return "oud";
    case "richtprijs":
      return "richt";
    case "geschat":
      return "schatting";
    case "onbekend":
      return "onbekend";
  }
}

/** Mag deze prijs als "actuele winkelprijs" getoond worden? Alleen een recente winkelprijs. */
export function isActueleWinkelprijs(h: PrijsHerkomst): boolean {
  return !h.test && h.soort === "geverifieerd" && h.bron === "winkel";
}

/** Prijs per kilo/liter/stuk van de gewone prijs (niet de promotie). */
export function prijsPerEenheid(p: CatalogusProduct): Eenheidsprijs | null {
  return eenheidsprijs(naarProductVoorstel(p));
}

/** Geldt de promotie op `dag` (YYYY-MM-DD)? Zonder einddatum: alleen als de bron het vandaag gaf. */
export function promotieGeldt(p: CatalogusProduct, dag: string): boolean {
  if (!p.promotie) return false;
  if (p.promotie.tot) return p.promotie.tot >= dag;
  return (p.laatsteControle ?? "").slice(0, 10) === dag;
}

/** De prijs die je betaalt: promotie als die geldt en lager is, anders de gewone prijs. */
export function teBetalenCent(p: CatalogusProduct, dag: string): number | null {
  if (p.prijsCent === null) return null;
  if (promotieGeldt(p, dag) && p.promotie!.cent < p.prijsCent) return p.promotie!.cent;
  return p.prijsCent;
}

/** Brug naar de bestaande matching (`matching.ts`, `mandje.ts`): zelfde rekenregels. */
export function naarProductVoorstel(p: CatalogusProduct): ProductVoorstel {
  return {
    naam: p.naam,
    prijsCent: p.beschikbaarheid === "niet-beschikbaar" ? null : p.prijsCent,
    inhoud: p.inhoud,
    label: p.bron === "partner" ? "partner" : "testgegevens",
    ...(p.merk ? { merk: p.merk } : {}),
    ...(p.maat ? { maat: p.maat } : {}),
  };
}

const ISO = /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;
const isoOf = (v: unknown): string | null => {
  const t = tekstOf(v);
  return t && ISO.test(t) && !Number.isNaN(Date.parse(t)) ? t : null;
};
const lijstOf = (v: unknown): string[] =>
  Array.isArray(v)
    ? v
        .map(tekstOf)
        .filter((x): x is string => !!x)
        .slice(0, 30)
    : [];
const centOf = (v: unknown): number | null => {
  const n = getalOf(v);
  return n !== null && Number.isInteger(n) && n > 0 && n < 1_000_000 ? n : null;
};

const BESCHIKBAAR: readonly Beschikbaarheid[] = ["op-voorraad", "beperkt", "niet-beschikbaar"];

/**
 * Leest één product uit een (onbetrouwbare) bron. Onvolledig (geen id of naam) = null.
 * Twijfel = de voorzichtige keuze: geen datum → prijs "oud"; onbekende beschikbaarheid →
 * "onbekend"; geen https-afbeelding → geen afbeelding; testbron → altijd test.
 */
export function leesCatalogusProduct(
  ruw: unknown,
  context: { bron: CatalogusBron; winkel?: string | null; winkelNaam?: string | null; nu?: Date },
): CatalogusProduct | null {
  if (!ruw || typeof ruw !== "object") return null;
  const o = ruw as Record<string, unknown>;
  const id = tekstOf(o["id"]);
  const naam = tekstOf(o["naam"]);
  if (!id || !naam) return null;
  const prijsCent = centOf(o["prijs_cent"]);
  const prijsOp = isoOf(o["prijs_op"]);
  const bronSoort: PrijsBronSoort =
    context.bron === "testgegevens"
      ? "test"
      : context.bron === "eigen"
        ? "eigen"
        : context.bron === "open-bron"
          ? "gemeld"
          : "winkel";
  const herkomst: PrijsHerkomst =
    prijsCent === null
      ? { soort: "onbekend", bron: "richtprijs" }
      : {
          bron: bronSoort,
          tijdstip: prijsOp,
          winkel: context.winkelNaam ?? null,
          soort: soortVanWaarneming({ bron: bronSoort, tijdstip: prijsOp }, context.nu),
          ...(context.bron === "testgegevens" ? { test: true } : {}),
        };
  const maatRuw = o["maat"] as { quantity?: unknown; unit?: unknown } | null | undefined;
  const q = getalOf(maatRuw?.quantity);
  const u = typeof maatRuw?.unit === "string" ? maatRuw.unit.trim() : null;
  const basis = q && q > 0 && u !== null ? naarBasis(q, u) : null;
  const maat =
    basis && ["g", "ml", "stuk"].includes(basis.familie) ? { quantity: q!, unit: u! } : null;
  const promoRuw = o["promotie"] as Record<string, unknown> | null | undefined;
  const promoCent = centOf(promoRuw?.["cent"]);
  const afbeelding = tekstOf(o["afbeelding"]);
  const besch = tekstOf(o["beschikbaarheid"]);
  const allerg = o["allergenen"] as Record<string, unknown> | null | undefined;
  const voed = o["voeding"] as Record<string, unknown> | null | undefined;
  const merk = tekstOf(o["merk"]);
  return {
    id,
    naam: naam.slice(0, 120),
    merk,
    huismerk: o["huismerk"] === true,
    afbeelding: afbeelding && /^https:\/\//i.test(afbeelding) ? afbeelding : null,
    inhoud: tekstOf(o["inhoud"]) ?? "",
    maat,
    prijsCent,
    prijsHerkomst: herkomst,
    promotie:
      promoCent !== null && prijsCent !== null
        ? {
            cent: promoCent,
            tot: isoOf(promoRuw?.["tot"]),
            voorwaarde: tekstOf(promoRuw?.["voorwaarde"]),
          }
        : null,
    beschikbaarheid: BESCHIKBAAR.includes(besch as Beschikbaarheid)
      ? (besch as Beschikbaarheid)
      : "onbekend",
    allergenen: allerg
      ? { bevat: lijstOf(allerg["bevat"]), kanBevatten: lijstOf(allerg["kan_bevatten"]) }
      : null,
    voeding: voed
      ? {
          kcal: getalOf(voed["kcal"]),
          eiwit: getalOf(voed["eiwit"]),
          koolhydraten: getalOf(voed["koolhydraten"]),
          vet: getalOf(voed["vet"]),
          zout: getalOf(voed["zout"]),
        }
      : null,
    alternatieven: lijstOf(o["alternatieven"]),
    winkel: context.winkel ?? null,
    regio: tekstOf(o["regio"]),
    bron: context.bron,
    laatsteControle: isoOf(o["laatste_controle"]),
  };
}

/**
 * Adapter voor een productcatalogus (één per bron). Draait later op de SERVER, met de sleutel
 * op de server; in deze build staat elke echte adapter uit (status G, zie adapters/winkels.ts).
 */
export interface CatalogusAdapter {
  readonly id: string;
  readonly naam: string;
  readonly bron: CatalogusBron;
  zoek(term: string): Promise<CatalogusProduct[]>;
}
