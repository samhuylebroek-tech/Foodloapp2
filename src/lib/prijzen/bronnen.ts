/**
 * M9-D — Prijsbronnen combineren, met herkomst per ingrediënt.
 *
 * Volgorde = voorrang: bv. [jouw prijzen bij Colruyt, testwinkel, Foodlo-richtprijzen]. De
 * eerste bron die een prijs kent, levert prijs én label. Zo zegt elk getal waar het vandaan komt;
 * een totaal met gemengde bronnen heet "Schatting" (zie herkomstVanTotaal).
 */
import { herkomstVanBron, type Prijs, type PrijsBron } from "@/lib/budget";
import type { PrijsHerkomst } from "./herkomst";

export function samengesteldeBron(bronnen: readonly PrijsBron[], naam?: string): PrijsBron {
  const eerste = (ingredient: string) => bronnen.find((b) => !!b.prijsVoor(ingredient)) ?? null;
  const echt = bronnen.some((b) => b.soort === "echt");
  const test = bronnen.some((b) => b.soort === "testgegevens");
  return {
    naam: naam ?? bronnen.map((b) => b.naam).join(" + "),
    soort: echt ? "echt" : test ? "testgegevens" : "schatting",
    prijsVoor(ingredient: string): Prijs | null {
      return eerste(ingredient)?.prijsVoor(ingredient) ?? null;
    },
    herkomstVoor(ingredient: string): PrijsHerkomst | null {
      const b = eerste(ingredient);
      return b ? herkomstVanBron(b, ingredient) : null;
    },
  };
}
