/**
 * BUG-276 (M10-D): samenstellingen die op een vlees- of viswoord eindigen, gingen door de
 * vegetarische regel ("boerenkip", "hoevevarken"). Nu streng; plantaardige samenstellingen niet.
 */
import { describe, expect, it } from "vitest";
import { magVoorstellen, pastBijDieet, samenstellingSoort } from "@/lib/veiligheid";
import { magGesponsordTonen } from "@/lib/partners";

const g = (naam: string) => ({ title: naam, tags: [], ingredienten: [naam] });

describe("BUG-276: samenstellingen met vlees of vis", () => {
  it.each([
    "boerenkip",
    "Scharrelkip",
    "hoevevarken",
    "Hoevevarkens",
    "leverworst",
    "lamsgehakt",
    "wildeend",
    "hoeverund",
    "Ardeens hoevevlees",
  ])("%s is niet vegetarisch", (naam) => {
    expect(pastBijDieet(g(naam), "vegetarisch")).toBe(false);
    expect(pastBijDieet(g(naam), "pescotarisch")).toBe(false);
    expect(magVoorstellen(g(naam), { dieet: "veganistisch" })).toBe(false);
  });

  it.each(["wildzalm", "Noordzeevis", "Zeeuwse mosselen", "Hollandse nieuwe haring"])(
    "%s is vis: niet vegetarisch, wel pescotarisch",
    (naam) => {
      expect(pastBijDieet(g(naam), "vegetarisch")).toBe(false);
      expect(pastBijDieet(g(naam), "pescotarisch")).toBe(true);
    },
  );

  it.each([
    "vegaburger",
    "veggieburger",
    "tofuworst",
    "groenteburger",
    "bonenburger",
    "vegagehakt",
    "vruchtvlees van mango",
    "kokosvlees",
    "sojaworst",
  ])("%s blijft vegetarisch", (naam) => {
    expect(pastBijDieet(g(naam), "vegetarisch")).toBe(true);
  });

  it("losse woorden en gewone groenten veranderen niet", () => {
    expect(samenstellingSoort("champignons met ui")).toBeNull();
    expect(samenstellingSoort("groentebouillon, wortelen, sinaasappel")).toBeNull();
    expect(samenstellingSoort("kip")).toBeNull(); // het losse woord vangt de soortregel al
    expect(pastBijDieet(g("kip"), "vegetarisch")).toBe(false);
    expect(pastBijDieet(g("Bloemkool uit de Kempen"), "veganistisch")).toBe(true);
  });

  it("geldt ook voor gesponsorde inhoud: een betaalde plek koopt geen uitzondering", () => {
    expect(
      magGesponsordTonen(g("Hoevekip van de boerderij"), { allergieen: [], dieet: "vegetarisch" }),
    ).toBe(false);
  });
});
