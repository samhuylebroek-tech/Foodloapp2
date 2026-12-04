/**
 * A-028 (M5): "2 el boter" of "een snufje zout" op de boodschappenlijst. Niemand koopt twee
 * eetlepels boter. Voor gewone basisproducten in een keukenmaat zegt de lijst daarom
 * "Heb je meestal al — kijk even na". Het product blijft op de lijst (nooit stil weghalen).
 */
const BASISPRODUCTEN = [
  "boter",
  "olie",
  "olijfolie",
  "zonnebloemolie",
  "arachideolie",
  "zout",
  "zeezout",
  "peper",
  "zwarte peper",
  "suiker",
  "bloem",
  "azijn",
  "mosterd",
  "bakpoeder",
  "paprikapoeder",
  "kaneel",
  "nootmuskaat",
  "komijn",
  "kerriepoeder",
  "oregano",
  "tijm",
  "laurier",
  "sojasaus",
  "bouillonblokje",
  "honing",
  "water",
];

const KEUKENMATEN = [
  "el",
  "eetlepel",
  "eetlepels",
  "tl",
  "theelepel",
  "theelepels",
  "kl",
  "koffielepel",
  "snufje",
  "snuifje",
  "mespunt",
  "scheutje",
  "scheut",
  "beetje",
  "takje",
  "blaadje",
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Basisproduct dat je meestal in huis hebt (op naam, zonder bijvoeglijke woorden als "zachte"). */
export function isBasisproduct(naam: string): boolean {
  const n = norm(naam);
  if (!n) return false;
  return BASISPRODUCTEN.some((b) => n === b || n.endsWith(` ${b}`) || n === `${b}en`);
}

/** Een keukenmaat (el, tl, snufje …) in plaats van iets dat je in de winkel koopt. */
export function isKeukenmaat(eenheid: string | null | undefined): boolean {
  const e = norm(eenheid ?? "");
  return KEUKENMATEN.includes(e);
}

/**
 * Moet de lijst "heb je meestal al" zeggen? Alleen voor een basisproduct in een keukenmaat
 * of zonder hoeveelheid ("zout", "peper naar smaak"). "500 g bloem" of "1 pakje boter" blijft
 * een gewone aankoop.
 */
export function hebJeMeestal(item: {
  name: string;
  quantity: number | null;
  unit: string | null;
}): boolean {
  if (!isBasisproduct(item.name)) return false;
  if (isKeukenmaat(item.unit)) return true;
  return item.quantity === null && !norm(item.unit ?? "");
}
