/**
 * M9-D — Skeletten voor de open gegevensbronnen van Open Food Facts. Status G: uit, geen netwerk.
 *
 * - Open Food Facts: productinfo via streepjescode (naam, merk, inhoud, allergenen, Nutri-Score).
 *   Allergenen zijn door vrijwilligers ingegeven: ALLEEN een extra waarschuwing ("volgens Open Food
 *   Facts kan dit … bevatten"), nooit een vrijspraak. Foodlo's eigen regels (veiligheid.ts) beslissen.
 * - Open Prices: prijzen die gebruikers meldden, met datum en plaats. Altijd "Gemelde prijs van
 *   <datum>" (soort "ouder"), nooit een actuele winkelprijs.
 * Licentie ODbL (bronvermelding, gelijk delen): vóór aanzetten nalezen met een jurist
 * (SUPERMARKT-INTEGRATIES.md §3). De vorm van de antwoorden is nagebootst in fixtures/ en nog niet
 * tegen de live API nagekeken.
 */
import { waarneming, type PrijsHerkomst } from "@/lib/prijzen/herkomst";
import {
  getalOf,
  haalJson,
  magHalen,
  tekstOf,
  type AdapterInfo,
  type AdapterOpties,
} from "./contract";

const NODIG_OPEN = [
  "Akkoord van de eigenaar.",
  "Licentie nalezen (ODbL: bronvermelding en gelijk delen) met een jurist.",
  "Limieten en verplichte User-Agent van de API nakijken (generieke naam, geen persoonsgegevens).",
  "Netwerktoegang tot de API vanaf de server (niet vanuit de browser van de gebruiker).",
] as const;

export const OPEN_FOOD_FACTS: AdapterInfo = {
  id: "open-food-facts",
  naam: "Open Food Facts",
  soort: "open-bron",
  status: "G",
  kan: { producten: false, prijzen: false, mandje: false, productinfo: true },
  nodig: NODIG_OPEN,
  bron: "docs/foodlo/SUPERMARKT-INTEGRATIES.md §3.1",
};

export const OPEN_PRICES: AdapterInfo = {
  id: "open-prices",
  naam: "Open Prices",
  soort: "open-bron",
  status: "G",
  kan: { producten: false, prijzen: true, mandje: false, productinfo: false },
  nodig: NODIG_OPEN,
  bron: "docs/foodlo/SUPERMARKT-INTEGRATIES.md §3.2",
};

/** Open Food Facts-allergeen (en:…) → Foodlo-allergie-id (src/lib/allergenen.ts). */
const OFF_NAAR_FOODLO: Record<string, string> = {
  "en:gluten": "gluten",
  "en:crustaceans": "schaaldieren",
  "en:eggs": "eieren",
  "en:fish": "vis",
  "en:peanuts": "pindas",
  "en:soybeans": "soja",
  "en:milk": "melk",
  "en:nuts": "noten",
  "en:celery": "selder",
  "en:mustard": "mosterd",
  "en:sesame-seeds": "sesam",
  "en:sulphur-dioxide-and-sulphites": "sulfiet",
  "en:molluscs": "weekdieren",
};

const NAAM_NL: Record<string, string> = {
  gluten: "gluten",
  schaaldieren: "schaaldieren",
  eieren: "eieren",
  vis: "vis",
  pindas: "pinda's",
  soja: "soja",
  melk: "melk",
  noten: "noten",
  selder: "selder",
  mosterd: "mosterd",
  sesam: "sesam",
  sulfiet: "sulfiet",
  weekdieren: "weekdieren",
};

export type ProductInfo = {
  code: string;
  naam: string;
  merk: string | null;
  inhoud: string | null;
  /** Foodlo-id's; onbekende OFF-allergenen blijven als "en:…" staan (nooit weggegooid). */
  allergenen: string[];
  sporen: string[];
  nutriscore: "a" | "b" | "c" | "d" | "e" | null;
  bron: "Open Food Facts";
};

const tags = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((t): t is string => typeof t === "string").map((t) => OFF_NAAR_FOODLO[t] ?? t)
    : [];

/** Antwoord van /api/v2/product/<code> → productinfo, of null als het product niet bestaat. */
export function naarProductInfo(json: unknown): ProductInfo | null {
  const o = json as { code?: unknown; status?: unknown; product?: Record<string, unknown> } | null;
  if (!o || o.status !== 1 || !o.product) return null;
  const p = o.product;
  const naam = tekstOf(p["product_name_nl"]) ?? tekstOf(p["product_name"]);
  if (!naam) return null;
  const ns = tekstOf(p["nutriscore_grade"])?.toLowerCase();
  return {
    code: tekstOf(o.code) ?? "",
    naam,
    merk: tekstOf(p["brands"]),
    inhoud: tekstOf(p["quantity"]),
    allergenen: tags(p["allergens_tags"]),
    sporen: tags(p["traces_tags"]),
    nutriscore: ns && /^[a-e]$/.test(ns) ? (ns as ProductInfo["nutriscore"]) : null,
    bron: "Open Food Facts",
  };
}

/**
 * EXTRA waarschuwing voor de allergieën van de gebruiker (Foodlo-id's), of null. Geeft nooit
 * "veilig" terug: zonder treffer zegt deze functie niets, en de eigen regels blijven gelden.
 */
export function extraAllergieWaarschuwing(
  info: ProductInfo,
  allergieen: readonly string[],
): string | null {
  const bevat = allergieen.filter((a) => info.allergenen.includes(a));
  const sporen = allergieen.filter((a) => !bevat.includes(a) && info.sporen.includes(a));
  if (!bevat.length && !sporen.length) return null;
  const lijst = (ids: string[]) => ids.map((a) => NAAM_NL[a] ?? a).join(", ");
  const delen = [
    bevat.length ? `kan dit product ${lijst(bevat)} bevatten` : "",
    sporen.length ? `${bevat.length ? "en " : "kan het "}sporen van ${lijst(sporen)} bevatten` : "",
  ].filter(Boolean);
  return `Volgens Open Food Facts ${delen.join(" ")}. Dat is door vrijwilligers ingegeven: kijk altijd op de verpakking.`;
}

/** Productinfo opzoeken. Uit (standaard): `AdapterUit`, zonder netwerk. */
export async function zoekProduct(
  code: string,
  opties: AdapterOpties & { basisUrl?: string | undefined } = {},
): Promise<ProductInfo | null> {
  const haal = magHalen(OPEN_FOOD_FACTS, opties);
  if (!/^\d{8,14}$/.test(code)) return null;
  const basis = (opties.basisUrl ?? "").replace(/\/$/, "");
  return naarProductInfo(await haalJson(OPEN_FOOD_FACTS, haal, `${basis}/api/v2/product/${code}`));
}

export type GemeldePrijs = {
  product: string | null;
  code: string;
  winkel: string | null;
  prijsCent: number;
  datum: string;
  herkomst: PrijsHerkomst;
};

/** Antwoord van Open Prices → gemelde prijzen in euro, met datum. De rest wordt weggelaten. */
export function naarGemeldePrijzen(json: unknown, nu: Date = new Date()): GemeldePrijs[] {
  const items = (json as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  const uit: GemeldePrijs[] = [];
  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    if (o["currency"] !== "EUR") continue;
    const prijs = getalOf(o["price"]);
    const datum = tekstOf(o["date"]);
    if (prijs === null || prijs <= 0 || prijs > 1000) continue;
    if (!datum || !/^\d{4}-\d{2}-\d{2}/.test(datum) || Number.isNaN(Date.parse(datum))) continue;
    const plaats = o["location"] as Record<string, unknown> | undefined;
    const winkel = tekstOf(plaats?.["osm_name"]);
    uit.push({
      product: tekstOf((o["product"] as Record<string, unknown> | undefined)?.["product_name"]),
      code: tekstOf(o["product_code"]) ?? "",
      winkel,
      prijsCent: Math.round(prijs * 100),
      datum: datum.slice(0, 10),
      herkomst: waarneming({ bron: "gemeld", tijdstip: datum.slice(0, 10), winkel }, nu),
    });
  }
  return uit.sort((a, b) => b.datum.localeCompare(a.datum));
}

/** Gemelde prijzen opzoeken. Uit (standaard): `AdapterUit`, zonder netwerk. */
export async function zoekGemeldePrijzen(
  code: string,
  opties: AdapterOpties & { basisUrl?: string | undefined } = {},
): Promise<GemeldePrijs[]> {
  const haal = magHalen(OPEN_PRICES, opties);
  if (!/^\d{8,14}$/.test(code)) return [];
  const basis = (opties.basisUrl ?? "").replace(/\/$/, "");
  return naarGemeldePrijzen(
    await haalJson(OPEN_PRICES, haal, `${basis}/api/v1/prices?product_code=${code}`),
  );
}
