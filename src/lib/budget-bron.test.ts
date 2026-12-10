// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { beslisWeekbudget, budgetVerdeling, leesBudgetBasis, zetBudgetBasis } from "./budget-bron";

const b = (account: number | null, toestel: number | null, basis: number | null | undefined) =>
  beslisWeekbudget({ opslag: "account", account, toestel, basis });

describe("weekbudget: één bron, nooit stil overschrijven (D-12)", () => {
  it("toestelopslag: het toestel is de bron", () => {
    expect(beslisWeekbudget({ opslag: "toestel", account: 50, toestel: 70, basis: 50 })).toEqual({
      budget: 70,
      actie: "geen",
    });
  });
  it("gelijk: niets te doen (alleen basis vastleggen als die nog ontbrak)", () => {
    expect(b(60, 60, 60)).toEqual({ budget: 60, actie: "geen" });
    expect(b(60, 60, undefined).actie).toBe("naarToestel");
  });
  it("account veranderde elders: account wint, toestel wordt bijgewerkt", () => {
    expect(b(45, 60, 60)).toEqual({ budget: 45, actie: "naarToestel" });
    expect(b(null, 60, 60)).toEqual({ budget: null, actie: "naarToestel" });
  });
  it("alleen dit toestel veranderde (offline): naar het account, niet weggooien", () => {
    expect(b(60, 75, 60)).toEqual({ budget: 75, actie: "naarAccount" });
    expect(b(60, null, 60)).toEqual({ budget: null, actie: "naarAccount" });
  });
  it("beide veranderd en verschillend: de gebruiker kiest", () => {
    expect(b(45, 75, 60)).toEqual({
      budget: 45,
      actie: "keuze",
      verschil: { account: 45, toestel: 75 },
    });
    expect(b(45, 75, undefined).actie).toBe("keuze");
  });
  it("eenmalige overzet: leeg account neemt het toestelbedrag over", () => {
    expect(b(null, 80, undefined)).toEqual({ budget: 80, actie: "naarAccount" });
    expect(b(80, null, undefined)).toEqual({ budget: 80, actie: "naarToestel" });
  });
  it("basis per gebruiker op het toestel; leeg ≠ nooit", () => {
    window.localStorage.clear();
    expect(leesBudgetBasis("u")).toBeUndefined();
    zetBudgetBasis("u", null);
    expect(leesBudgetBasis("u")).toBeNull();
    zetBudgetBasis("u", 62.5);
    expect(leesBudgetBasis("u")).toBe(62.5);
  });
  it("budget per dag, maaltijd en persoon", () => {
    expect(budgetVerdeling(70, { maaltijden: 7, personen: 2 })).toEqual({
      perDag: 10,
      perMaaltijd: 10,
      perPersoon: 35,
    });
    expect(budgetVerdeling(null, { maaltijden: 7, personen: 2 }).perDag).toBeNull();
    expect(budgetVerdeling(70, { maaltijden: 0, personen: 0 }).perMaaltijd).toBeNull();
  });
});
