import { describe, expect, it } from "vitest";
import { nieuweEigenPrijs, type EigenPrijs } from "./eigen";
import { vergelijkWinkels, type VergelijkRegel } from "./vergelijk";
import { winkelStrategieen } from "./winkel-strategie";

const NU = new Date("2026-12-10T12:00:00");
const regels: VergelijkRegel[] = [
  { id: "1", name: "melk", quantity: 1, unit: "" },
  { id: "2", name: "brood", quantity: 1, unit: "" },
  { id: "3", name: "appels", quantity: 1, unit: "" },
  { id: "4", name: "kaas", quantity: 1, unit: "" },
];
/** Verzonnen eigen prijzen (zoals de gebruiker ze zou invullen), per stuk/verpakking. */
function prijzen(lijst: [string, string, number][]): EigenPrijs[] {
  return lijst.map(([product, winkel, cent], i) =>
    nieuweEigenPrijs({ product, winkel, prijs_cent: cent, waargenomen_op: "2026-12-08" }, `p${i}`)!,
  );
}
const VOL = prijzen([
  ["melk", "Colruyt", 100],
  ["brood", "Colruyt", 250],
  ["appels", "Colruyt", 300],
  ["kaas", "Colruyt", 500],
  ["melk", "Delhaize", 120],
  ["brood", "Delhaize", 200],
  ["appels", "Delhaize", 280],
  ["kaas", "Delhaize", 450],
]);

describe("M10-C 4G — meerdere winkels", () => {
  it("alle aanpakken: goedkoopste, elke winkel, verdeeld, per afdeling; levering + minimum", () => {
    const kosten = {
      Colruyt: { leveringCent: 0, minimumCent: null },
      Delhaize: { leveringCent: 595, minimumCent: 4000 },
    };
    const v = vergelijkWinkels(regels, VOL, ["Colruyt", "Delhaize"], { kosten, nu: NU });
    const s = winkelStrategieen(v, { kosten, voorkeur: "Colruyt" });
    const ids = s.map((x) => x.id);
    expect(ids).toEqual(["goedkoopste", "voorkeur", "een-winkel", "verdeeld", "per-afdeling"]);
    // Delhaize: producten 1050 + levering 595 = 1645 > Colruyt 1150 → Colruyt goedkoopste.
    const goedkoopste = s[0]!;
    expect(goedkoopste.winkels).toEqual(["Colruyt"]);
    expect(goedkoopste.totaalCent).toBe(1150);
    const delhaize = s.find((x) => x.id === "een-winkel")!;
    expect(delhaize.winkels).toEqual(["Delhaize"]);
    expect(delhaize.leveringCent).toBe(595);
    expect(delhaize.totaalCent).toBe(1050 + 595);
    expect(delhaize.waarschuwingen.join(" ")).toMatch(/Minimumbedrag bij Delhaize niet gehaald/);
    // Verdeeld: melk bij Colruyt, de rest bij Delhaize: 100 + 930 + levering 595.
    const verdeeld = s.find((x) => x.id === "verdeeld")!;
    expect(verdeeld.perWinkel).toEqual([
      { winkel: "Colruyt", producten: ["melk"], cent: 100 },
      { winkel: "Delhaize", producten: ["brood", "appels", "kaas"], cent: 930 },
    ]);
    expect(verdeeld.totaalCent).toBe(1030 + 595);
    expect(verdeeld.waarschuwingen.join(" ")).toMatch(/2 winkels/);
    // Verschil met de goedkoopste (eerlijk: overal dezelfde producten met prijs).
    expect(goedkoopste.verschilCent).toBe(0);
    expect(delhaize.verschilCent).toBe(1645 - 1150);
  });

  it("levering onbekend → niet meegeteld en gezegd (nooit € 0 verzonnen)", () => {
    const v = vergelijkWinkels(regels, VOL, ["Colruyt", "Delhaize"], { nu: NU });
    const s = winkelStrategieen(v);
    for (const x of s) {
      expect(x.leveringCent).toBeNull();
      expect(x.waarschuwingen.join(" ")).toMatch(/Leveringskosten onbekend/);
    }
  });

  it("te weinig gemeenschappelijke prijzen → geen 'goedkoopste' en geen verschil", () => {
    const weinig = prijzen([
      ["melk", "Colruyt", 100],
      ["brood", "Colruyt", 250],
      ["appels", "Colruyt", 300],
      ["kaas", "Colruyt", 500],
      ["melk", "Delhaize", 90],
    ]);
    const v = vergelijkWinkels(regels, weinig, ["Colruyt", "Delhaize"], { nu: NU });
    expect(v.voldoende).toBe(false);
    const s = winkelStrategieen(v);
    expect(s.some((x) => x.id === "goedkoopste")).toBe(false);
    expect(s.every((x) => x.verschilCent === null)).toBe(true);
    const delhaize = s.find((x) => x.titel === "Alles bij Delhaize")!;
    expect(delhaize.zonderPrijs).toBe(3);
  });

  it("één winkel of lege lijst → geen aanpakken", () => {
    expect(winkelStrategieen(vergelijkWinkels(regels, VOL, ["Colruyt"], { nu: NU }))).toEqual([]);
    expect(
      winkelStrategieen(vergelijkWinkels([], VOL, ["Colruyt", "Delhaize"], { nu: NU })),
    ).toEqual([]);
  });
});
