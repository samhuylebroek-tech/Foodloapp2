import { describe, expect, it } from "vitest";
import { partnerAanbod, productMagTonen } from "@/lib/partners";

const DAG = "2026-12-10";
const P = { id: "p1", verificatie_status: "geverifieerd" as const };
const C = (id: string, partner_id: string, status: string, start: string, einde: string) =>
  ({ id, partner_id, status, start, einde }) as const;
const I = (id: string, campagne_id: string) => ({ id, campagne_id });

describe("partnerpagina voor consumenten (M10-D, DEEL 7)", () => {
  const campagnes = [
    C("c-later", "p1", "actief", "2026-12-01", "2026-12-31"),
    C("c-vroeg", "p1", "goedgekeurd", "2026-11-01", "2026-12-31"),
    C("c-concept", "p1", "concept", "2026-11-01", "2026-12-31"),
    C("c-ingediend", "p1", "ingediend", "2026-11-01", "2026-12-31"),
    C("c-voorbij", "p1", "actief", "2026-10-01", "2026-11-30"),
    C("c-ander", "p2", "actief", "2026-11-01", "2026-12-31"),
  ] as never[];
  const items = [
    I("1", "c-later"),
    I("2", "c-vroeg"),
    I("3", "c-concept"),
    I("4", "c-ingediend"),
    I("5", "c-voorbij"),
    I("6", "c-ander"),
  ];

  it("alleen lopende, goedgekeurde campagnes van DEZE partner, oudste start eerst", () => {
    expect(partnerAanbod(P, campagnes, items, DAG).map((i) => i.id)).toEqual(["2", "1"]);
  });

  it("geen aanbod voor een niet-geverifieerde of onbekende partner", () => {
    expect(
      partnerAanbod({ id: "p1", verificatie_status: "aangevraagd" }, campagnes, items, DAG),
    ).toEqual([]);
    expect(
      partnerAanbod({ id: "p1", verificatie_status: "geweigerd" }, campagnes, items, DAG),
    ).toEqual([]);
    expect(partnerAanbod(null, campagnes, items, DAG)).toEqual([]);
  });

  it("product: bij allergieën nooit (niet te controleren), dieet op naam", () => {
    expect(productMagTonen("Butternut van Hoeve Groen", { allergieen: [] })).toBe(true);
    expect(productMagTonen("Butternut van Hoeve Groen", { allergieen: ["noten"] })).toBe(false);
    expect(productMagTonen("Hoevekip", { allergieen: [], dieet: "vegetarisch" })).toBe(false);
    expect(productMagTonen("Jonge kaas", { allergieen: [], dieet: "veganistisch" })).toBe(false);
    expect(
      productMagTonen("Bloemkool uit de Kempen", { allergieen: [], dieet: "veganistisch" }),
    ).toBe(true);
    expect(productMagTonen("  ", { allergieen: [] })).toBe(false);
  });
});
