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
    if (rest > 1e-6) overschot = toonbaar({ familie: passend.nodig.familie, waarde: rest });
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
