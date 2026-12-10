/**
 * M9-D (D-03) — Eén bron voor de winkels in Foodlo.
 *
 * Vroeger stonden er drie lijsten naast elkaar: `WINKELS` (wie haalt wat), `WINKELS_MET_INDELING`
 * (voorbeeldindelingen) en de klantenkaartwinkels (`loyalty_stores`, beheerd in de databank).
 * Nu lezen de eerste twee uit deze lijst; `loyaltySlug` legt de brug naar de klantenkaarten.
 *
 * Webwinkel-links: alleen gewone, publieke adressen van de winkel (startpagina en, waar de
 * winkel een gewone zoekpagina heeft, een zoeklink). Geen scraping, geen login, geen mandje:
 * Foodlo bestelt nooit zelf. `zoekNagekeken` zegt of het zoekadres door een mens nagekeken is
 * (vanuit de bouwomgeving is geen netwerk naar winkels toegestaan; zie
 * docs/foodlo/CONFIGURATIE-HANDLEIDING.md › Winkellinks nakijken). Niet nagekeken = de app zegt
 * "werkt de link niet, zoek dan zelf".
 */
import { normaliseerTekst } from "@/lib/zoeken";

export type WinkelSoort = "supermarkt" | "speciaalzaak";

export type Winkel = {
  /** Vaste sleutel (ook in de databank, voorstel 0029: `stores.keten`). */
  id: string;
  naam: string;
  soort: WinkelSoort;
  /** Heeft Foodlo een (verzonnen) voorbeeldindeling van de afdelingen? */
  indeling: boolean;
  /** Slug in `loyalty_stores` (klantenkaarten), als die bestaat. */
  loyaltySlug?: string;
  /** Publieke startpagina van de webwinkel (alleen als de winkel online boodschappen verkoopt). */
  webwinkel?: string;
  /** Publieke zoekpagina: `{q}` wordt de productnaam. */
  zoekpagina?: string;
  /** Is het zoekadres door een mens nagekeken? Zo niet: de app zegt dat het kan mislukken. */
  zoekNagekeken?: boolean;
  /** Land van de webwinkel (BE/NL). Een NL-webshop levert niet altijd in België. */
  webwinkelLand?: "BE" | "NL";
  /** Gewone-taalwaarschuwing bij de webwinkel (bv. Jumbo: Nederlandse webshop). */
  waarschuwing?: string;
};

export const WINKEL_KETENS: readonly Winkel[] = [
  {
    id: "colruyt",
    naam: "Colruyt",
    soort: "supermarkt",
    indeling: true,
    loyaltySlug: "colruyt",
    webwinkel: "https://www.collectandgo.be/",
    zoekpagina: "https://www.collectandgo.be/nl/zoeken?searchTerm={q}",
    zoekNagekeken: false,
  },
  {
    id: "delhaize",
    naam: "Delhaize",
    soort: "supermarkt",
    indeling: true,
    loyaltySlug: "delhaize",
    webwinkel: "https://www.delhaize.be/",
    zoekpagina: "https://www.delhaize.be/nl/search?text={q}",
    zoekNagekeken: false,
  },
  {
    id: "ah",
    naam: "Albert Heijn",
    soort: "supermarkt",
    indeling: true,
    loyaltySlug: "ah",
    webwinkel: "https://www.ah.be/",
    zoekpagina: "https://www.ah.be/zoeken?query={q}",
    zoekNagekeken: false,
  },
  { id: "aldi", naam: "Aldi", soort: "supermarkt", indeling: true, loyaltySlug: "aldi" },
  { id: "lidl", naam: "Lidl", soort: "supermarkt", indeling: true },
  {
    id: "carrefour",
    naam: "Carrefour",
    soort: "supermarkt",
    indeling: false,
    webwinkel: "https://www.carrefour.be/",
    zoekpagina: "https://www.carrefour.be/nl/search?q={q}",
    zoekNagekeken: false,
  },
  {
    id: "jumbo",
    naam: "Jumbo",
    soort: "supermarkt",
    indeling: false,
    webwinkel: "https://www.jumbo.com/",
    zoekpagina: "https://www.jumbo.com/producten/?searchTerms={q}",
    zoekNagekeken: false,
    // M10-A/C (C-08): jumbo.com is de Nederlandse webshop. Prijzen, aanbod en levering kunnen
    // anders zijn dan in een Belgische Jumbo (stand SUPERMARKT-INTEGRATIES §7, 10 dec 2026).
    webwinkelLand: "NL",
    waarschuwing:
      "Let op: dit is de Nederlandse webshop van Jumbo. Prijzen, aanbod en levering kunnen anders zijn dan in een Belgische Jumbo-winkel.",
  },
  { id: "bakker", naam: "Bakker", soort: "speciaalzaak", indeling: false },
  { id: "slager", naam: "Slager", soort: "speciaalzaak", indeling: false },
  { id: "markt", naam: "Markt", soort: "speciaalzaak", indeling: false },
];

/**
 * Winkels om uit te kiezen bij "Wie haalt wat?": de ketens met een voorbeeldindeling en de
 * speciaalzaken (exact de vroegere lijst `WINKELS`, zelfde volgorde). Vrije tekst blijft kunnen.
 */
export const KIESBARE_WINKELS: readonly string[] = WINKEL_KETENS.filter(
  (w) => w.indeling || w.soort === "speciaalzaak",
).map((w) => w.naam);

/** Ketens met een voorbeeldindeling (vroeger `WINKELS_MET_INDELING`). */
export const KETENS_MET_INDELING: readonly string[] = WINKEL_KETENS.filter((w) => w.indeling).map(
  (w) => w.naam,
);

export function winkelOpId(id: string | null | undefined): Winkel | null {
  return WINKEL_KETENS.find((w) => w.id === id) ?? null;
}

/** Leest een vrije winkelnaam ruim ("colruyt", "Colruyt Gent", "AH") naar een keten, of null. */
export function winkelVanNaam(naam: string | null | undefined): Winkel | null {
  const n = normaliseerTekst(naam ?? "");
  if (!n) return null;
  if (n === "ah" || n.startsWith("ah ")) return winkelOpId("ah");
  return WINKEL_KETENS.find((w) => n.includes(normaliseerTekst(w.naam))) ?? null;
}

/** Zoeklink bij deze winkel voor een product, of null (geen publieke zoekpagina). */
export function zoekLink(winkel: Winkel, product: string): string | null {
  if (!winkel.zoekpagina) return null;
  const q = product.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!q) return null;
  return winkel.zoekpagina.replace("{q}", encodeURIComponent(q));
}

/** Supermarkten met een webwinkel (voor "Open de webwinkel"). */
export function winkelsMetWebwinkel(): Winkel[] {
  return WINKEL_KETENS.filter((w) => !!w.webwinkel);
}
