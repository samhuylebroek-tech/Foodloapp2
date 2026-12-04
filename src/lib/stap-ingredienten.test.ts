import { describe, expect, it } from "vitest";
import { koppelStappen } from "./stap-ingredienten";

const ing = (name: string) => ({ name, quantity: 1, unit: "" });
const namen = (stappen: string[], lijst: string[]) =>
  koppelStappen(stappen, lijst.map(ing)).map((t) => t.map((x) => lijst[x.idx]));

describe("koppelStappen", () => {
  it("A-023: 'Snij het vlees' toont het rundvlees", () => {
    const r = namen(
      ["Snij het vlees in blokjes en dep het droog.", "Stoof de uien glazig."],
      ["rundvlees (stoofvlees)", "uien", "donker bier"],
    );
    expect(r[0]).toEqual(["rundvlees (stoofvlees)"]);
    expect(r[1]).toEqual(["uien"]);
  });
  it("hoofdwoord van een samenstelling: saus, olie", () => {
    const r = namen(
      ["Warm de saus op.", "Besprenkel met olie."],
      ["tomatensaus", "olijfolie", "zout"],
    );
    expect(r[0]).toEqual(["tomatensaus"]);
    expect(r[1]).toEqual(["olijfolie"]);
  });
  it("geen valse treffers op korte woorden of stopwoorden", () => {
    const r = namen(["Doe alles in een pot en roer."], ["uien", "eieren", "potgrond"]);
    expect(r[0]).toEqual([]);
  });
  it("gewone treffers en herhaling blijven werken", () => {
    const t = koppelStappen(["Fruit de uien.", "Voeg de rest van de uien toe."], [ing("uien")]);
    expect(t[0]).toEqual([{ idx: 0, herhaling: false }]);
    expect(t[1]).toEqual([{ idx: 0, herhaling: true }]);
  });
});
