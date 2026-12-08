import { describe, expect, it } from "vitest";
import { nieuweEigenPrijs, type EigenPrijs } from "./eigen";
import { MIN_DEKKING, vergelijkWinkels, winkelsMetPrijzen } from "./vergelijk";

const NU = new Date("2026-12-08T12:00:00");
let n = 0;
const prijs = (
  winkel: string,
  product: string,
  cent: number,
  q: number | null = 1,
  e = "",
  dag = "2026-12-05",
): EigenPrijs =>
  nieuweEigenPrijs(
    { product, winkel, prijs_cent: cent, hoeveelheid: q, eenheid: e, waargenomen_op: dag },
    `p${n++}`,
  )!;
const regel = (id: string, name: string, quantity: number | null = 1, unit = "") => ({
  id,
  name,
  quantity,
  unit,
});

const LIJST = [
  regel("1", "melk", 1, "l"),
  regel("2", "brood"),
  regel("3", "citroen"),
  regel("4", "kaas", 200, "g"),
];

describe("winkels vergelijken (D-10)", () => {
  it("geen winnaar onder 70 % gemeenschappelijke prijzen", () => {
    const prijzen = [
      prijs("A", "melk", 100, 1, "l"),
      prijs("A", "brood", 200),
      prijs("B", "melk", 120, 1, "l"),
    ];
    const v = vergelijkWinkels(LIJST, prijzen, ["A", "B"], { nu: NU });
    expect(v.gemeenschappelijk).toBe(1);
    expect(v.voldoende).toBe(false);
    expect(v.beste).toBeNull();
    expect(v.winkels[0]!.metPrijs).toBe(2);
    expect(v.winkels[0]!.ontbrekend).toEqual(["citroen", "kaas"]);
    expect(MIN_DEKKING).toBe(0.7);
  });

  it("winnaar alleen over gemeenschappelijke producten (ontbrekende prijzen maken een winkel niet goedkoper)", () => {
    const prijzen = [
      prijs("A", "melk", 100, 1, "l"),
      prijs("A", "brood", 200),
      prijs("A", "citroen", 50),
      prijs("B", "melk", 110, 1, "l"),
      prijs("B", "brood", 210),
      prijs("B", "citroen", 60),
      prijs("B", "kaas", 1000, 1, "kg"),
    ];
    const v = vergelijkWinkels(LIJST, prijzen, ["A", "B"], { nu: NU });
    expect(v.gemeenschappelijk).toBe(3);
    expect(v.voldoende).toBe(true);
    // A heeft een lager "totaal van gekende prijzen" (geen kaas), maar de besparing telt alleen melk+brood+citroen.
    expect(v.beste).toBe("A");
    expect(v.besparingCent).toBe(30);
    expect(v.winkels.find((w) => w.winkel === "B")!.totaalCent).toBe(110 + 210 + 60 + 200);
  });

  it("levering (zelf ingevuld) telt mee en kan de winnaar omdraaien; minimumbedrag wordt gemeld", () => {
    const prijzen = ["melk|100|110", "brood|200|210", "citroen|50|60", "kaas|300|310"].flatMap(
      (r) => {
        const [p, a, b] = r.split("|");
        return [
          prijs(
            "A",
            p!,
            Number(a),
            p === "melk" ? 1 : p === "kaas" ? 200 : 1,
            p === "melk" ? "l" : p === "kaas" ? "g" : "",
          ),
          prijs(
            "B",
            p!,
            Number(b),
            p === "melk" ? 1 : p === "kaas" ? 200 : 1,
            p === "melk" ? "l" : p === "kaas" ? "g" : "",
          ),
        ];
      },
    );
    const v = vergelijkWinkels(LIJST, prijzen, ["A", "B"], {
      nu: NU,
      kosten: { A: { leveringCent: 595, minimumCent: 5000 } },
    });
    expect(v.beste).toBe("B");
    expect(v.winkels[0]!.onderMinimum).toBe(true);
  });

  it("gelijk = geen winnaar; één winkel = niets te vergelijken", () => {
    const prijzen = [prijs("A", "melk", 100, 1, "l"), prijs("B", "melk", 100, 1, "l")];
    const v = vergelijkWinkels([regel("1", "melk", 1, "l")], prijzen, ["A", "B"], { nu: NU });
    expect(v.voldoende).toBe(true);
    expect(v.beste).toBeNull();
    expect(
      vergelijkWinkels([regel("1", "melk", 1, "l")], prijzen, ["A"], { nu: NU }).voldoende,
    ).toBe(false);
  });

  it("verdelen: per product de goedkoopste winkel, alleen waar 2+ winkels een prijs hebben", () => {
    const prijzen = [
      prijs("A", "melk", 100, 1, "l"),
      prijs("B", "melk", 90, 1, "l"),
      prijs("A", "brood", 200),
      prijs("A", "citroen", 50),
      prijs("B", "citroen", 70),
    ];
    const v = vergelijkWinkels(LIJST, prijzen, ["A", "B"], { nu: NU });
    expect(v.verdeling.map((x) => [x.regel.name, x.winkel])).toEqual([
      ["melk", "B"],
      ["citroen", "A"],
    ]);
    expect(v.verdeeldCent).toBe(140);
  });

  it("winkels met de meeste eigen prijzen eerst", () => {
    expect(winkelsMetPrijzen([prijs("B", "x", 1), prijs("A", "x", 1), prijs("A", "y", 1)])).toEqual(
      ["A", "B"],
    );
  });
});
