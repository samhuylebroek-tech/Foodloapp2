/**
 * M9-D — Overzicht van alle externe koppelingen. Allemaal status G (uit, geen netwerk) tot de
 * eigenaar er een goedkeurt; zie CONFIGURATIE-HANDLEIDING.md ("Winkelkoppelingen").
 */
import type { AdapterInfo } from "./contract";
import { OPEN_FOOD_FACTS, OPEN_PRICES } from "./open-food-facts";
import { WINKEL_ADAPTERS } from "./winkels";

export const ALLE_ADAPTERS: readonly AdapterInfo[] = [
  ...WINKEL_ADAPTERS,
  OPEN_FOOD_FACTS,
  OPEN_PRICES,
];

/** Staat een koppeling aan? Nu altijd nee (er is geen schakelaar zonder akkoord). */
export function adapterAan(_id: string): false {
  return false;
}
