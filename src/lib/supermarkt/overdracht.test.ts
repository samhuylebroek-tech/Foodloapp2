import { describe, expect, it } from "vitest";
import { lijstAlsTekst, perAfdeling, regelTekst, statusTekst, zoekLinks } from "./overdracht";
import { winkelOpId } from "./winkels";

const regels = [
  { name: "melk", quantity: 1, unit: "l" },
  { name: "appels", quantity: 6, unit: "" },
  { name: "brood", quantity: null, unit: null },
];

describe("lijst overdragen (D-07)", () => {
  it("per afdeling in jouw winkelvolgorde", () => {
    const a = perAfdeling(regels, ["brood-bakkerij", "zuivel-eieren", "groenten-fruit"]);
    expect(a.map((x) => x.id)).toEqual(["brood-bakkerij", "zuivel-eieren", "groenten-fruit"]);
  });

  it("tekst om te kopiëren: geen prijzen, wel de uitleg dat je zelf bestelt", () => {
    const t = lijstAlsTekst("Boodschappen", regels);
    expect(t).toContain("- 1 l melk");
    expect(t).toContain("- brood");
    expect(t).not.toMatch(/€/);
    expect(t).toMatch(/Je bestelt en betaalt zelf bij de winkel\.$/);
    expect(lijstAlsTekst("", [])).toBe("Boodschappen\n\nNiets meer te kopen.");
  });

  it("met gekozen product uit het mandje", () => {
    expect(
      regelTekst({
        name: "melk",
        quantity: 2,
        unit: "l",
        product: "Halfvolle melk (test)",
        aantal: 2,
      }),
    ).toBe("Halfvolle melk (test), 2 stuks (voor 2 l melk)");
  });

  it("zoeklinks per product (zonder '(test)' in de zoekterm); winkel zonder zoekpagina: geen link", () => {
    const l = zoekLinks(winkelOpId("ah")!, [
      { name: "melk", quantity: 1, unit: "l", product: "Halfvolle melk (test)", aantal: 1 },
    ]);
    expect(l[0]!.link).toBe("https://www.ah.be/zoeken?query=Halfvolle%20melk");
    expect(zoekLinks(winkelOpId("lidl")!, regels).every((x) => x.link === null)).toBe(true);
  });

  it("status: nooit 'besteld'", () => {
    expect(statusTekst("testmandje")).toBe("Testmandje: niets besteld");
    expect(statusTekst("overgedragen", "Delhaize")).toMatch(/je bestelt zelf/);
    expect(`${statusTekst("testmandje")}${statusTekst("overgedragen")}`).not.toMatch(
      /\bbesteld\b(?!:)|geplaatst/i,
    );
  });
});
