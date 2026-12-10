/**
 * M9-D — Skeletten voor winkelkoppelingen: Colruyt/Collect&Go, Delhaize, Carrefour, Albert Heijn,
 * Jumbo. Status G: geen van deze winkels biedt een publieke, officiële API voor apps
 * (SUPERMARKT-INTEGRATIES.md §1–2). Elke koppeling vraagt een partnercontract.
 *
 * Wat hier staat, is het CONTRACT dat Foodlo een partner zou vragen (zie `PartnerProduct`):
 * producten met naam, inhoud, prijs in cent en het tijdstip van die prijs. Zo kan de app een
 * winkelprijs eerlijk tonen ("Winkelprijs van <datum>"). Er is geen code om iets op te halen bij een
 * winkel zonder akkoord, en een adapter die uit staat, doet niets (ook geen netwerk).
 */
import type { ProductVoorstel } from "../provider";
import {
  AdapterFout,
  getalOf,
  haalJson,
  magHalen,
  tekstOf,
  type AdapterInfo,
  type AdapterOpties,
} from "./contract";

/** Wat een partner per product zou moeten leveren (voorstel; nog met niemand afgesproken). */
export type PartnerProduct = {
  naam: string;
  inhoud: string;
  prijs_cent: number | null;
  /** Wanneer de winkel deze prijs gaf (ISO). Zonder tijdstip toont Foodlo de prijs niet als actueel. */
  prijs_op: string | null;
  merk?: string | null;
  bio?: boolean | null;
  maat?: { quantity: number; unit: string } | null;
};

const NODIG_WINKEL = [
  "Een partnercontract met de winkel (of een tussenpersoon met een contract).",
  "Een sleutel die alleen op de server staat (nooit in de app).",
  "De regels van de winkel voor het tonen van prijzen en voorraad.",
  "Akkoord van de eigenaar, en een jurist voor de voorwaarden.",
] as const;

const winkel = (id: string, naam: string): AdapterInfo => ({
  id,
  naam,
  soort: "winkel",
  status: "G",
  kan: { producten: true, prijzen: true, mandje: true, productinfo: false },
  nodig: NODIG_WINKEL,
  bron: "docs/foodlo/SUPERMARKT-INTEGRATIES.md",
});

export const WINKEL_ADAPTERS: readonly AdapterInfo[] = [
  winkel("colruyt", "Colruyt / Collect&Go"),
  winkel("delhaize", "Delhaize"),
  winkel("carrefour", "Carrefour"),
  winkel("ah", "Albert Heijn"),
  winkel("jumbo", "Jumbo"),
];

/** Eén partnerproduct naar een productvoorstel voor het mandje. Onvolledig = weggelaten. */
export function naarVoorstel(r: unknown): (ProductVoorstel & { prijsOp: string | null }) | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const naam = tekstOf(o["naam"]);
  const inhoud = tekstOf(o["inhoud"]) ?? "";
  if (!naam) return null;
  const prijs = getalOf(o["prijs_cent"]);
  const prijsCent = prijs !== null && prijs > 0 && Number.isInteger(prijs) ? prijs : null;
  const maat = o["maat"] as { quantity?: unknown; unit?: unknown } | null | undefined;
  const hoeveel = getalOf(maat?.quantity);
  const eenheid = tekstOf(maat?.unit);
  return {
    naam,
    inhoud,
    prijsCent,
    // Zonder tijdstip geen actuele prijs: de app toont dan "Oudere prijs" (herkomst.ts).
    prijsOp: prijsCent === null ? null : tekstOf(o["prijs_op"]),
    label: "partner",
    ...(tekstOf(o["merk"]) ? { merk: tekstOf(o["merk"])! } : {}),
    ...(o["bio"] === true ? { bio: true } : {}),
    ...(hoeveel && hoeveel > 0 && eenheid ? { maat: { quantity: hoeveel, unit: eenheid } } : {}),
  };
}

/**
 * Productvoorstellen bij een partnerwinkel. Uit (standaard): `AdapterUit`, zonder netwerk.
 * `basisUrl` is de server van Foodlo die later met de winkel praat (nooit de winkel zelf vanuit
 * de browser).
 */
export async function partnerVoorstellen(
  info: AdapterInfo,
  ingredient: string,
  opties: AdapterOpties & { basisUrl?: string | undefined } = {},
): Promise<(ProductVoorstel & { prijsOp: string | null })[]> {
  const haal = magHalen(info, opties);
  if (!opties.basisUrl) throw new AdapterFout(info.naam, "geen server ingesteld");
  const url = `${opties.basisUrl.replace(/\/$/, "")}/winkels/${info.id}/producten?q=${encodeURIComponent(ingredient.slice(0, 80))}`;
  const data = await haalJson(info, haal, url, opties);
  const lijst = (data as { producten?: unknown } | null)?.producten;
  if (!Array.isArray(lijst)) throw new AdapterFout(info.naam, "onverwacht antwoord");
  // Gedeeltelijk antwoord: onvolledige producten vallen weg, de rest blijft (nooit stil leeg
  // door één slecht product). Maximaal 50: een bron kan de app niet overspoelen.
  return lijst
    .slice(0, 50)
    .map(naarVoorstel)
    .filter((p): p is NonNullable<typeof p> => !!p);
}
