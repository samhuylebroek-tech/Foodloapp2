import { describe, expect, it } from "vitest";
import {
  isActueleWinkelprijs,
  leesCatalogusProduct,
  naarProductVoorstel,
  prijsBronSoort,
  prijsPerEenheid,
  promotieGeldt,
  teBetalenCent,
} from "./catalogus-model";
import { prijsLabel } from "@/lib/prijzen/herkomst";

const NU = new Date("2026-12-10T12:00:00");
const VOLLEDIG = {
  id: "p-1",
  naam: "Halfvolle melk",
  merk: "Boni",
  huismerk: true,
  afbeelding: "https://cdn.voorbeeld.test/melk.jpg",
  inhoud: "1 l",
  maat: { quantity: 1, unit: "l" },
  prijs_cent: 109,
  prijs_op: "2026-12-09",
  promotie: { cent: 89, tot: "2026-12-12", voorwaarde: "−20 %" },
  beschikbaarheid: "op-voorraad",
  allergenen: { bevat: ["melk"], kan_bevatten: [] },
  voeding: { kcal: 46, eiwit: 3.4, koolhydraten: 4.8, vet: 1.5, zout: 0.1 },
  alternatieven: ["p-2"],
  regio: "BE",
  laatste_controle: "2026-12-09T08:00:00Z",
};

describe("M10-C 4B — productcatalogus-model", () => {
  it("leest alle velden van een volledig partnerproduct", () => {
    const p = leesCatalogusProduct(VOLLEDIG, {
      bron: "partner",
      winkel: "colruyt",
      winkelNaam: "Colruyt",
      nu: NU,
    })!;
    expect(p).toMatchObject({
      id: "p-1",
      naam: "Halfvolle melk",
      merk: "Boni",
      huismerk: true,
      afbeelding: "https://cdn.voorbeeld.test/melk.jpg",
      maat: { quantity: 1, unit: "l" },
      prijsCent: 109,
      beschikbaarheid: "op-voorraad",
      allergenen: { bevat: ["melk"], kanBevatten: [] },
      alternatieven: ["p-2"],
      winkel: "colruyt",
      regio: "BE",
      bron: "partner",
      laatsteControle: "2026-12-09T08:00:00Z",
    });
    expect(p.voeding?.kcal).toBe(46);
    expect(prijsBronSoort(p.prijsHerkomst)).toBe("actueel");
    expect(isActueleWinkelprijs(p.prijsHerkomst)).toBe(true);
    expect(prijsLabel(p.prijsHerkomst, NU)).toBe("Winkelprijs van 9 dec.");
    expect(prijsPerEenheid(p)).toEqual({ cent: 109, per: "l" });
  });

  it("promotie geldt tot de einddatum en alleen als ze lager is", () => {
    const p = leesCatalogusProduct(VOLLEDIG, { bron: "partner", nu: NU })!;
    expect(promotieGeldt(p, "2026-12-10")).toBe(true);
    expect(teBetalenCent(p, "2026-12-10")).toBe(89);
    expect(teBetalenCent(p, "2026-12-13")).toBe(109);
    const duurder = leesCatalogusProduct(
      { ...VOLLEDIG, promotie: { cent: 150, tot: "2026-12-31" } },
      { bron: "partner", nu: NU },
    )!;
    expect(teBetalenCent(duurder, "2026-12-10")).toBe(109);
  });

  it("prijs zonder datum is nooit actueel ('oud'); oude datum ook", () => {
    const zonder = leesCatalogusProduct(
      { ...VOLLEDIG, prijs_op: null },
      { bron: "partner", nu: NU },
    )!;
    expect(prijsBronSoort(zonder.prijsHerkomst)).toBe("oud");
    expect(isActueleWinkelprijs(zonder.prijsHerkomst)).toBe(false);
    const oud = leesCatalogusProduct(
      { ...VOLLEDIG, prijs_op: "2026-08-01" },
      { bron: "partner", nu: NU },
    )!;
    expect(prijsBronSoort(oud.prijsHerkomst)).toBe("oud");
    const rommel = leesCatalogusProduct(
      { ...VOLLEDIG, prijs_op: "gisteren" },
      { bron: "partner", nu: NU },
    )!;
    expect(prijsBronSoort(rommel.prijsHerkomst)).toBe("oud");
  });

  it("testgegevens zijn altijd TEST, open bron altijd 'gemeld' (oud), eigen = eigen", () => {
    const t = leesCatalogusProduct(VOLLEDIG, { bron: "testgegevens", nu: NU })!;
    expect(t.prijsHerkomst.test).toBe(true);
    expect(isActueleWinkelprijs(t.prijsHerkomst)).toBe(false);
    expect(prijsLabel(t.prijsHerkomst, NU)).toBe("Testprijs (verzonnen)");
    expect(naarProductVoorstel(t).label).toBe("testgegevens");
    const o = leesCatalogusProduct(VOLLEDIG, { bron: "open-bron", nu: NU })!;
    expect(prijsBronSoort(o.prijsHerkomst)).toBe("oud");
    const e = leesCatalogusProduct(VOLLEDIG, { bron: "eigen", nu: NU })!;
    expect(prijsBronSoort(e.prijsHerkomst)).toBe("eigen");
  });

  it("geen prijs → onbekend, nooit een bedrag; niet beschikbaar → geen prijs in het mandje", () => {
    const g = leesCatalogusProduct({ ...VOLLEDIG, prijs_cent: null }, { bron: "partner", nu: NU })!;
    expect(g.prijsCent).toBeNull();
    expect(prijsBronSoort(g.prijsHerkomst)).toBe("onbekend");
    expect(g.promotie).toBeNull();
    const n = leesCatalogusProduct(
      { ...VOLLEDIG, beschikbaarheid: "niet-beschikbaar" },
      { bron: "partner", nu: NU },
    )!;
    expect(naarProductVoorstel(n).prijsCent).toBeNull();
  });

  it("onbetrouwbare invoer: voorzichtige keuzes", () => {
    expect(leesCatalogusProduct(null, { bron: "partner" })).toBeNull();
    expect(leesCatalogusProduct({ naam: "x" }, { bron: "partner" })).toBeNull();
    const p = leesCatalogusProduct(
      {
        id: "x",
        naam: "X",
        afbeelding: "http://onveilig.test/x.jpg",
        prijs_cent: -5,
        beschikbaarheid: "misschien",
        maat: { quantity: 2, unit: "kisten" },
      },
      { bron: "partner", nu: NU },
    )!;
    expect(p.afbeelding).toBeNull();
    expect(p.prijsCent).toBeNull();
    expect(p.beschikbaarheid).toBe("onbekend");
    expect(p.maat).toBeNull();
    expect(prijsBronSoort({ soort: "richtprijs", bron: "richtprijs" })).toBe("richt");
    expect(prijsBronSoort({ soort: "geschat", bron: "richtprijs" })).toBe("schatting");
    expect(isActueleWinkelprijs({ soort: "geschat", bron: "richtprijs" })).toBe(false);
  });
});
