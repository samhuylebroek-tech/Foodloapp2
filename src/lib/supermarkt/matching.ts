/**
 * M9-D — Productmatching: ingrediënt + hoeveelheid → product van de gekozen (test)winkel.
 *
 * Per product: hoeveel verpakkingen, wat er overblijft (overschot), de eenheidsprijs (€/kg,
 * €/l of €/stuk) en het totaal. Alleen rekenen als het zonder gokken kan (eenheden en
 * stukgewichten uit `ingredient/eenheden.ts`); anders 1 verpakking en "niet te rekenen".
 * Een product zonder prijs krijgt nooit een bedrag (`totaalCent: null`).
 *
 * Alternatieven sorteren: goedkoopst, beste prijs per kilo/liter, huismerk, voorkeursmerk, bio,
 * dichtst bij wat je nodig hebt (andere inhoud).
 */
import { inFamilie, naarBasis, toonbaar, type Maat } from "@/lib/ingredient/eenheden";
import { toonBelgischeMaat } from "@/lib/ingredienten";
import type { LijstRegel } from "./mandje";
import { aantalVoor } from "./mandje";
import type { ProductVoorstel } from "./provider";

export type Eenheidsprijs = { cent: number; per: "kg" | "l" | "stuk" };

export type ProductMatch = {
  product: ProductVoorstel;
  aantal: number;
  /** Kon Foodlo het aantal echt rekenen (eenheden passen)? */
  gerekend: boolean;
  /** Wat over blijft na gebruik, in een toonbare eenheid ("200 g"), of null. */
  overschot: { quantity: number; unit: string } | null;
  eenheidsprijs: Eenheidsprijs | null;
  /** Aankoopprijs (aantal × verpakking) in eurocent; null = geen prijs van de winkel. */
  totaalCent: number | null;
  /**
   * Wat je ervan GEBRUIKT, in eurocent (prijs × nodig/verpakking). Null als het niet te rekenen
   * valt of er geen prijs is. Het verschil met `totaalCent` is het verpakkingsoverschot.
   */
  gebruiktCent: number | null;
};

function pakInFamilie(
  regel: LijstRegel,
  product: ProductVoorstel,
): { nodig: Maat; pak: Maat } | null {
  if (!product.maat) return null;
  const nodig = naarBasis(regel.quantity, regel.unit);
  const pak = naarBasis(product.maat.quantity, product.maat.unit);
  if (!nodig || !pak || nodig.waarde <= 0 || pak.waarde <= 0) return null;
  const zelfde = pak.familie === nodig.familie ? pak : inFamilie(pak, nodig.familie, regel.name);
  if (!zelfde || zelfde.waarde <= 0) return null;
  return { nodig, pak: zelfde };
}

/** €/kg, €/l of €/stuk van één verpakking (alleen als de inhoud een getal is). */
export function eenheidsprijs(product: ProductVoorstel): Eenheidsprijs | null {
  if (product.prijsCent === null || !product.maat) return null;
  const m = naarBasis(product.maat.quantity, product.maat.unit);
  if (!m || m.waarde <= 0) return null;
  if (m.familie === "g")
    return { cent: Math.round((product.prijsCent * 1000) / m.waarde), per: "kg" };
  if (m.familie === "ml")
    return { cent: Math.round((product.prijsCent * 1000) / m.waarde), per: "l" };
  if (m.familie === "stuk") return { cent: Math.round(product.prijsCent / m.waarde), per: "stuk" };
  return null;
}

/**
 * M10-C (BUG-268): het overschot in de maat van de VERPAKKING. "2 uien" uit een net van 1 kg
 * gaf "6,33 over" (stuks met decimalen); nu "760 g over". Valt het niet om te rekenen, dan de
 * maat van de lijst, afgerond op hele stuks.
 */
function overschotInPakmaat(
  regel: LijstRegel,
  product: ProductVoorstel,
  n: number,
  passend: { nodig: Maat; pak: Maat },
  rest: number,
): ProductMatch["overschot"] {
  const pakEigen = product.maat ? naarBasis(product.maat.quantity, product.maat.unit) : null;
  if (pakEigen && pakEigen.familie !== passend.nodig.familie) {
    const nodigInPak = inFamilie(passend.nodig, pakEigen.familie, regel.name);
    if (nodigInPak) {
      const r = pakEigen.waarde * n - nodigInPak.waarde;
      return r > 1e-6 ? toonbaar({ familie: pakEigen.familie, waarde: Math.round(r) }) : null;
    }
  }
  if (passend.nodig.familie === "stuk") {
    const heel = Math.floor(rest + 1e-6);
    return heel >= 1 ? toonbaar({ familie: "stuk", waarde: heel }) : null;
  }
  return toonbaar({ familie: passend.nodig.familie, waarde: rest });
}

export function matchProduct(
  regel: LijstRegel,
  product: ProductVoorstel,
  aantal?: number,
): ProductMatch {
  const passend = pakInFamilie(regel, product);
  const n = aantal ?? aantalVoor(regel, product);
  let overschot: ProductMatch["overschot"] = null;
  if (passend) {
    const rest = passend.pak.waarde * n - passend.nodig.waarde;
    if (rest > 1e-6) overschot = overschotInPakmaat(regel, product, n, passend, rest);
  }
  return {
    product,
    aantal: n,
    gerekend: !!passend,
    overschot,
    eenheidsprijs: eenheidsprijs(product),
    totaalCent: product.prijsCent === null ? null : product.prijsCent * n,
    gebruiktCent:
      product.prijsCent === null || !passend
        ? null
        : Math.round((product.prijsCent * passend.nodig.waarde) / passend.pak.waarde),
  };
}

export type Voorkeur =
  "winkel" | "goedkoopst" | "eenheidsprijs" | "huismerk" | "merk" | "bio" | "inhoud";

export const VOORKEUREN: readonly { id: Voorkeur; label: string }[] = [
  { id: "winkel", label: "Zoals de winkel het toont" },
  { id: "goedkoopst", label: "Goedkoopst" },
  { id: "eenheidsprijs", label: "Beste prijs per kilo of liter" },
  { id: "huismerk", label: "Huismerk" },
  { id: "merk", label: "Mijn merk" },
  { id: "bio", label: "Bio" },
  { id: "inhoud", label: "Minst over" },
];

const isHuismerk = (p: ProductVoorstel) => /huismerk|everyday|boni|365/i.test(p.merk ?? "");

/**
 * Indexen van de voorstellen, beste eerst volgens de voorkeur. Producten zonder prijs komen
 * bij prijsvoorkeuren altijd achteraan (een onbekende prijs is nooit "goedkoopst").
 */
export function sorteerVoorstellen(
  regel: LijstRegel,
  voorstellen: readonly ProductVoorstel[],
  voorkeur: Voorkeur,
  mijnMerk?: string | null,
): number[] {
  const m = voorstellen.map((p, i) => ({ i, p, match: matchProduct(regel, p) }));
  const geenPrijs = (x: (typeof m)[number]) => (x.match.totaalCent === null ? 1 : 0);
  const cmp: Record<Voorkeur, (a: (typeof m)[number], b: (typeof m)[number]) => number> = {
    winkel: (a, b) => a.i - b.i,
    goedkoopst: (a, b) =>
      geenPrijs(a) - geenPrijs(b) ||
      (a.match.totaalCent ?? 0) - (b.match.totaalCent ?? 0) ||
      a.i - b.i,
    eenheidsprijs: (a, b) =>
      (a.match.eenheidsprijs ? 0 : 1) - (b.match.eenheidsprijs ? 0 : 1) ||
      (a.match.eenheidsprijs?.cent ?? 0) - (b.match.eenheidsprijs?.cent ?? 0) ||
      a.i - b.i,
    huismerk: (a, b) => Number(isHuismerk(b.p)) - Number(isHuismerk(a.p)) || a.i - b.i,
    merk: (a, b) => {
      const w = (mijnMerk ?? "").trim().toLowerCase();
      const treft = (p: ProductVoorstel) => (w && (p.merk ?? "").toLowerCase().includes(w) ? 1 : 0);
      return treft(b.p) - treft(a.p) || a.i - b.i;
    },
    bio: (a, b) => Number(!!b.p.bio) - Number(!!a.p.bio) || a.i - b.i,
    inhoud: (a, b) => restWaarde(regel, a.p) - restWaarde(regel, b.p) || a.i - b.i,
  };
  return [...m].sort(cmp[voorkeur]).map((x) => x.i);
}

function restWaarde(regel: LijstRegel, p: ProductVoorstel): number {
  const passend = pakInFamilie(regel, p);
  if (!passend) return Number.POSITIVE_INFINITY;
  const n = aantalVoor(regel, p);
  return passend.pak.waarde * n - passend.nodig.waarde;
}

/** "€ 2,38 per kilo" (Belgische notatie). */
export function eenheidsprijsTekst(e: Eenheidsprijs): string {
  const bedrag = (e.cent / 100).toLocaleString("nl-BE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const per = e.per === "kg" ? "kilo" : e.per === "l" ? "liter" : "stuk";
  return `€\u00a0${bedrag} per ${per}`;
}

/** "200 g over" of "" als er niets (of niets te rekenen) over blijft. */
export function overschotTekst(m: ProductMatch): string {
  if (!m.overschot) return "";
  const maat = toonBelgischeMaat(m.overschot.quantity, m.overschot.unit);
  return maat ? `${maat} over` : "";
}

/**
 * M10-C (DEEL 4C) — De beste verpakking voor wat je nodig hebt.
 * Regel: de laagste AANKOOPprijs (aantal × verpakking) die genoeg dekt; bij gelijke prijs de
 * minste overschot, dan de volgorde van de winkel. Producten zonder prijs komen alleen in
 * aanmerking als geen enkel product een prijs heeft (dan: de kleinste verpakking die genoeg is).
 * Niet beschikbaar (`prijsCent === null` én niet te rekenen) telt als laatste keuze.
 */
export function kiesVerpakking(
  regel: LijstRegel,
  voorstellen: readonly ProductVoorstel[],
): ProductMatch | null {
  if (!voorstellen.length) return null;
  const m = voorstellen.map((p, i) => ({ i, match: matchProduct(regel, p) }));
  const rest = (x: (typeof m)[number]) =>
    x.match.gerekend ? restWaarde(regel, x.match.product) : Number.POSITIVE_INFINITY;
  const metPrijs = m.filter((x) => x.match.totaalCent !== null);
  const kandidaten = metPrijs.length ? metPrijs : m;
  const beste = [...kandidaten].sort(
    (a, b) =>
      (a.match.totaalCent ?? 0) - (b.match.totaalCent ?? 0) ||
      Number(b.match.gerekend) - Number(a.match.gerekend) ||
      rest(a) - rest(b) ||
      a.i - b.i,
  )[0]!;
  return beste.match;
}

/** Alternatieven voor een gekozen product: de andere voorstellen, goedkoopste eerst. */
export function alternatievenVoor(
  regel: LijstRegel,
  voorstellen: readonly ProductVoorstel[],
  gekozen: ProductVoorstel | null,
): ProductMatch[] {
  return sorteerVoorstellen(regel, voorstellen, "goedkoopst")
    .map((i) => voorstellen[i]!)
    .filter((p) => p !== gekozen)
    .map((p) => matchProduct(regel, p));
}

export type MatchTotaal = {
  /** Wat je aan de kassa betaalt (som van de verpakkingen met prijs), in eurocent. */
  aankoopCent: number;
  /** Wat je ervan gebruikt (alleen regels die te rekenen zijn), in eurocent. */
  gebruiktCent: number;
  /** Waarde van wat overblijft = aankoop − gebruikt, over de te rekenen regels. */
  overschotCent: number;
  /** Producten zonder prijs: tellen nergens mee (nooit € 0). */
  zonderPrijs: string[];
  /** Regels waarvan het gebruik niet te rekenen viel (eenheden passen niet). */
  nietGerekend: string[];
};

export function matchTotaal(matches: readonly ProductMatch[]): MatchTotaal {
  let aankoop = 0;
  let gebruikt = 0;
  let aankoopGerekend = 0;
  const zonderPrijs: string[] = [];
  const nietGerekend: string[] = [];
  for (const m of matches) {
    if (m.totaalCent === null) {
      zonderPrijs.push(m.product.naam);
      continue;
    }
    aankoop += m.totaalCent;
    if (m.gebruiktCent === null) nietGerekend.push(m.product.naam);
    else {
      gebruikt += m.gebruiktCent;
      aankoopGerekend += m.totaalCent;
    }
  }
  return {
    aankoopCent: aankoop,
    gebruiktCent: gebruikt,
    overschotCent: Math.max(0, aankoopGerekend - gebruikt),
    zonderPrijs,
    nietGerekend,
  };
}
