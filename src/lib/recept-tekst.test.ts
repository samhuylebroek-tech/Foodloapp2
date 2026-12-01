import { describe, expect, it } from "vitest";
import { leesReceptTekst, soortUitNaam } from "./recept-tekst";

describe("A-014: tekst plakken leest tijd en soort", () => {
  it("tijd op dezelfde regel als het aantal personen", () => {
    const { recept } = leesReceptTekst(
      "Preisoep\nVoor 4 personen · klaar in 35 min\nIngrediënten\n3 preien\n1 l bouillon\nBereiding\nSnij de prei en kook 20 minuten.",
    );
    expect(recept.servings).toBe(4);
    expect(recept.cook_minutes).toBe(35);
    expect(recept.category).toBe("soep");
  });
  it("soort uit de naam", () => {
    expect(soortUitNaam("Griekse salade")).toBe("salade");
    expect(soortUitNaam("Appeltaart van oma")).toBe("nagerecht");
    expect(soortUitNaam("Overnight oats met frambozen")).toBe("ontbijt");
    expect(soortUitNaam("Stoofvlees met frietjes")).toBe("hoofdgerecht");
  });
});
