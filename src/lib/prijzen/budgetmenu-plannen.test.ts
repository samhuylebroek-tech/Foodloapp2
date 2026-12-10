import { describe, expect, it } from "vitest";
import { planUitleg, planVoorstel, plusDag, vrijeAvonden, ZOEK_DAGEN } from "./budgetmenu-plannen";

const R = (n: number) => ({ id: `r${n}`, title: `Gerecht ${n}`, bron: "catalogus" as const });

describe("budgetmenu in je weekmenu (M10-B)", () => {
  it("plusDag rekent over maand- en jaargrenzen, zonder tijdzoneverschuiving", () => {
    expect(plusDag("2026-12-30", 3)).toBe("2027-01-02");
    expect(plusDag("2026-03-28", 2)).toBe("2026-03-30"); // zomeruur
    expect(plusDag("2026-10-24", 2)).toBe("2026-10-26"); // winteruur
  });
  it("vrije avonden: bezette avonden worden overgeslagen, nooit overschreven", () => {
    const bezet = new Set(["2026-12-11", "2026-12-13"]);
    expect(vrijeAvonden("2026-12-10", 4, bezet)).toEqual([
      "2026-12-10",
      "2026-12-12",
      "2026-12-14",
      "2026-12-15",
    ]);
  });
  it("niet meer dan ZOEK_DAGEN ver: wat geen plaats krijgt, wordt eerlijk gemeld", () => {
    const bezet = new Set(Array.from({ length: ZOEK_DAGEN }, (_, i) => plusDag("2026-12-10", i)));
    bezet.delete("2026-12-20");
    const v = planVoorstel([R(1), R(2), R(3)], "2026-12-10", bezet);
    expect(v.gepland).toEqual([{ recept: R(1), datum: "2026-12-20" }]);
    expect(v.geenPlaats.map((r) => r.id)).toEqual(["r2", "r3"]);
  });
  it("volgorde van het menu blijft behouden", () => {
    const v = planVoorstel([R(1), R(2), R(3)], "2026-12-10", new Set());
    expect(v.gepland.map((g) => `${g.recept.id}@${g.datum}`)).toEqual([
      "r1@2026-12-10",
      "r2@2026-12-11",
      "r3@2026-12-12",
    ]);
  });
  it("uitleg in gewone taal: gepland, overgeslagen, geen plaats, kookboek en lijst", () => {
    const t = planUitleg({
      gepland: 5,
      geenPlaats: 1,
      overgeslagen: 2,
      nieuw: 3,
      effect: { erbij: 7, minder: 0, weg: 0 },
    });
    expect(t).toContain("5 gerechten staan in je weekmenu");
    expect(t).toContain("2 avonden waren al gepland en bleven zoals ze waren");
    expect(t).toContain("1 gerecht kreeg geen vrije avond");
    expect(t).toContain("3 recepten uit de Foodlo-keuken in je kookboek gezet");
    expect(t).toMatch(/· lijst: 7 erbij$/);
    expect(t).not.toContain("lijst: lijst");
    expect(planUitleg({ gepland: 1, geenPlaats: 0, overgeslagen: 0, nieuw: 0, effect: null })).toBe(
      "1 gerecht staat in je weekmenu · lijst: niets veranderd",
    );
  });
});
