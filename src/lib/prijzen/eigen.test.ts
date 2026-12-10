import { describe, expect, it } from "vitest";
import { kostMetHerkomst, kostVan } from "@/lib/budget";
import { prijsLabel } from "./herkomst";
import {
  besteEigenPrijs,
  eigenBron,
  leesEigenPrijs,
  leesPrijsCent,
  nieuweEigenPrijs,
  prijsVanEigen,
} from "./eigen";

const NU = new Date("2026-12-08T12:00:00");
const p = (o: Partial<Parameters<typeof nieuweEigenPrijs>[0]>, id = "x") =>
  nieuweEigenPrijs(
    {
      product: "halfvolle melk",
      prijs_cent: 109,
      hoeveelheid: 1,
      eenheid: "l",
      winkel: "Colruyt",
      waargenomen_op: "2026-12-05",
      ...o,
    },
    id,
  )!;

describe("eigen prijzen (D-09)", () => {
  it("valideert: geen leeg product, geen 0 of negatieve prijs, geen onzin-hoeveelheid", () => {
    expect(nieuweEigenPrijs({ product: " ", prijs_cent: 100 })).toBeNull();
    expect(nieuweEigenPrijs({ product: "melk", prijs_cent: 0 })).toBeNull();
    expect(nieuweEigenPrijs({ product: "melk", prijs_cent: 1.5 })).toBeNull();
    expect(nieuweEigenPrijs({ product: "melk", prijs_cent: 100, hoeveelheid: -1 })).toBeNull();
    expect(
      nieuweEigenPrijs({ product: "melk", prijs_cent: 100, waargenomen_op: "gisteren" }),
    ).toBeNull();
    expect(p({}).sleutel).toBeTruthy();
  });

  it("bedrag lezen in Belgische notatie", () => {
    expect(leesPrijsCent("2,49")).toBe(249);
    expect(leesPrijsCent("€ 12")).toBe(1200);
    expect(leesPrijsCent("2.5")).toBe(250);
    expect(leesPrijsCent("twee")).toBeNull();
    expect(leesPrijsCent("0")).toBeNull();
  });

  it("prijs per kilo/liter of per stuk; stukgewicht voor uien", () => {
    expect(prijsVanEigen(p({ hoeveelheid: 500, eenheid: "g", prijs_cent: 250 }))).toEqual({
      perKg: 5,
    });
    expect(
      prijsVanEigen(p({ product: "eieren", hoeveelheid: 10, eenheid: "", prijs_cent: 300 }))
        ?.perStuk,
    ).toBeCloseTo(0.3);
    const ui = prijsVanEigen(
      p({ product: "uien", hoeveelheid: 1, eenheid: "kg", prijs_cent: 150 }),
    )!;
    expect(ui.perKg).toBe(1.5);
    expect(ui.kgPerStuk).toBeCloseTo(0.12);
  });

  it("de nieuwste prijs wint; per winkel apart; synoniemen tellen", () => {
    const oud = p({ waargenomen_op: "2026-10-01", prijs_cent: 99 }, "a");
    const nieuw = p({ waargenomen_op: "2026-12-01", prijs_cent: 119 }, "b");
    const ander = p({ winkel: "Delhaize", waargenomen_op: "2026-12-07", prijs_cent: 129 }, "c");
    expect(besteEigenPrijs([oud, nieuw, ander], "halfvolle melk", "Colruyt")?.id).toBe("b");
    expect(besteEigenPrijs([oud, nieuw, ander], "halfvolle melk")?.id).toBe("c");
    const ajuin = p({ product: "ajuin", hoeveelheid: 1, eenheid: "kg", prijs_cent: 150 }, "d");
    expect(besteEigenPrijs([ajuin], "uien")?.id).toBe("d");
  });

  it("eigen bron: telt in het budget met het label 'Jouw prijs'; ouder dan 60 dagen = oudere prijs", () => {
    const bron = eigenBron([p({ waargenomen_op: "2026-12-05" })], {
      winkel: "Colruyt",
      winkelNaam: "Colruyt",
      nu: NU,
    });
    expect(kostVan({ name: "halfvolle melk", quantity: 2, unit: "l" }, 1, bron)).toBeCloseTo(2.18);
    const k = kostMetHerkomst({ name: "halfvolle melk", quantity: 2, unit: "l" }, 1, bron);
    expect(prijsLabel(k.herkomst, NU)).toBe("Jouw prijs van 5 dec.");
    const oud = eigenBron([p({ waargenomen_op: "2026-08-05" })], { nu: NU });
    expect(
      prijsLabel(
        kostMetHerkomst({ name: "halfvolle melk", quantity: 1, unit: "l" }, 1, oud).herkomst,
        NU,
      ),
    ).toMatch(/^Oudere prijs/);
    // Onbekend product: geen bedrag, label onbekend.
    const leeg = kostMetHerkomst({ name: "saffraan", quantity: 1, unit: "g" }, 1, bron);
    expect(leeg.eur).toBeNull();
    expect(leeg.herkomst.soort).toBe("onbekend");
  });

  it("ruwe rijen uit databank of toestel worden gecontroleerd", () => {
    expect(
      leesEigenPrijs({
        id: "z",
        product: "melk",
        prijs_cent: "109",
        waargenomen_op: "2026-12-01T00:00:00Z",
        user_id: "u",
      })?.prijs_cent,
    ).toBe(109);
    expect(leesEigenPrijs({ id: "z", product: "melk", prijs_cent: -1 })).toBeNull();
    expect(leesEigenPrijs(null)).toBeNull();
  });
});
