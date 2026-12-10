import { describe, expect, it } from "vitest";
import { SCHATTING, type Prijs, type PrijsBron } from "@/lib/budget";
import { STARTCATALOGUS } from "@/lib/startcatalogus";
import type { ReceptKandidaat } from "./budget-overzicht";
import {
  budgetUitsplitsing,
  goedkoopsteMenuPerWinkel,
  naarWeekbudget,
  stelBudgetmenuSamen,
  type WinkelBron,
} from "./budgetmenu";
import { prijsLabel } from "./herkomst";

const r = (
  id: string,
  title: string,
  regels: [string, number, string][],
  servings = 2,
): ReceptKandidaat => ({
  id,
  title,
  servings,
  tags: [],
  regels: regels.map(([name, quantity, unit]) => ({ name, quantity, unit })),
});

/** Vaste testprijzen per kilo (verzonnen), als bron "testgegevens". */
function bron(
  naam: string,
  perKg: Record<string, number>,
  soort: PrijsBron["soort"] = "testgegevens",
): PrijsBron {
  return {
    naam,
    soort,
    prijsVoor: (i: string): Prijs | null => {
      const k = Object.keys(perKg).find((x) => i.toLowerCase().includes(x));
      return k ? { perKg: perKg[k]! } : null;
    },
  };
}

const PRIJZEN = {
  pasta: 2,
  tomaat: 3,
  kip: 12,
  rijst: 2,
  linzen: 4,
  wortel: 1.5,
  noten: 20,
  zalm: 30,
};
const KANDIDATEN = [
  r("1", "Pasta tomaat", [
    ["pasta", 250, "g"],
    ["tomaat", 400, "g"],
  ]),
  r("2", "Kip met rijst", [
    ["kip", 300, "g"],
    ["rijst", 200, "g"],
  ]),
  r("3", "Linzensoep", [
    ["linzen", 200, "g"],
    ["wortel", 300, "g"],
    ["tomaat", 200, "g"],
  ]),
  r("4", "Notenpasta", [
    ["pasta", 250, "g"],
    ["noten", 100, "g"],
  ]),
  r("5", "Zalm", [["zalm", 300, "g"]]),
  r("6", "Onbekend gerecht", [
    ["saffraan", 1, "g"],
    ["truffel", 10, "g"],
  ]),
  r("7", "Rijst met wortel", [
    ["rijst", 200, "g"],
    ["wortel", 300, "g"],
  ]),
];
const B = bron("Test", PRIJZEN);

describe("budget per week/dag/maaltijd/persoon", () => {
  it("rekent alles om naar een weekbudget (1 hoofdmaaltijd per dag)", () => {
    expect(naarWeekbudget(50, "week", { dagen: 7, personen: 2 })).toBe(50);
    expect(naarWeekbudget(8, "dag", { dagen: 7, personen: 2 })).toBe(56);
    expect(naarWeekbudget(6.5, "maaltijd", { dagen: 5, personen: 2 })).toBe(32.5);
    expect(naarWeekbudget(25, "persoon", { dagen: 7, personen: 4 })).toBe(100);
    expect(naarWeekbudget(-5, "week", { dagen: 7, personen: 2 })).toBe(0);
    expect(budgetUitsplitsing(70, { dagen: 7, personen: 2 })).toEqual({
      week: 70,
      dag: 10,
      maaltijd: 10,
      persoonPerWeek: 35,
      persoonPerMaaltijd: 5,
    });
  });
});

describe("weekmenu binnen budget", () => {
  it("kiest de goedkoopste verschillende gerechten, past binnen budget, eerlijk gelabeld", () => {
    const m = stelBudgetmenuSamen(KANDIDATEN, { budgetEur: 20, dagen: 3, personen: 2, bron: B });
    expect(m.keuzes.map((k) => k.recept.title)).toEqual([
      "Rijst met wortel", // 0,85
      "Linzensoep", // 1,85, maar deelt wortel: 10 % voorkeur → 1,665 < 1,70
      "Pasta tomaat", // 1,70
    ]);
    expect(m.totaalEur).toBe(4.4);
    expect(m.haalbaar).toBe(true);
    expect(m.overgeslagen.zonderPrijs).toBe(1); // onbekend gerecht: nooit € 0
    expect(m.hergebruik).toEqual(expect.arrayContaining(["tomaat", "wortel"]));
    expect(prijsLabel(m.herkomst)).toBe("Testprijs (verzonnen)");
    expect(m.uitleg).toMatch(/^Past binnen je budget/);
  });

  it("budget is een harde grens: te weinig → zegt het, met het goedkoopste menu en het tekort", () => {
    const m = stelBudgetmenuSamen(KANDIDATEN, { budgetEur: 3, dagen: 3, personen: 2, bron: B });
    expect(m.haalbaar).toBe(false);
    expect(m.verschilEur).toBe(1.4);
    expect(m.uitleg).toMatch(/Lukt niet binnen €\s3,00.*€\s4,40.*€\s1,40 te veel/);
  });

  it("allergie gaat vóór prijs: notenpasta nooit bij een notenallergie, ook als het past", () => {
    const met = stelBudgetmenuSamen(KANDIDATEN, { budgetEur: 100, dagen: 6, personen: 2, bron: B });
    expect(met.keuzes.map((k) => k.recept.title)).toContain("Notenpasta");
    const zonder = stelBudgetmenuSamen(KANDIDATEN, {
      budgetEur: 100,
      dagen: 6,
      personen: 2,
      bron: B,
      allergieen: ["noten"],
    });
    expect(zonder.keuzes.map((k) => k.recept.title)).not.toContain("Notenpasta");
    expect(zonder.overgeslagen.onveilig).toBe(1);
  });

  it("dieet is hard: vegetarisch → geen kip of zalm", () => {
    const m = stelBudgetmenuSamen(KANDIDATEN, {
      budgetEur: 100,
      dagen: 7,
      personen: 2,
      bron: B,
      dieet: "vegetarisch",
    });
    const t = m.keuzes.map((k) => k.recept.title);
    expect(t).not.toContain("Kip met rijst");
    expect(t).not.toContain("Zalm");
    // Te weinig gerechten voor 7 dagen: zegt het, niet "haalbaar".
    expect(m.haalbaar).toBe(false);
    expect(m.uitleg).toMatch(/maar \d verschillende gerechten/);
  });

  it("wat in huis is, telt niet mee in de kost (en staat erbij)", () => {
    const zonder = stelBudgetmenuSamen([KANDIDATEN[1]!], { budgetEur: 50, dagen: 1, bron: B });
    const met = stelBudgetmenuSamen([KANDIDATEN[1]!], {
      budgetEur: 50,
      dagen: 1,
      bron: B,
      voorraad: ["rijst"],
    });
    expect(met.totaalEur).toBeLessThan(zonder.totaalEur);
    expect(met.keuzes[0]!.inHuis).toEqual(["rijst"]);
  });

  it("porties schalen naar het aantal personen", () => {
    const twee = stelBudgetmenuSamen([KANDIDATEN[0]!], {
      budgetEur: 50,
      dagen: 1,
      personen: 2,
      bron: B,
    });
    const vier = stelBudgetmenuSamen([KANDIDATEN[0]!], {
      budgetEur: 50,
      dagen: 1,
      personen: 4,
      bron: B,
    });
    expect(vier.totaalEur).toBeCloseTo(twee.totaalEur * 2, 2);
  });

  it("richtprijzen (geen winkel) heten 'Schatting' of 'Richtprijs', nooit 'Winkelprijs'", () => {
    const kandidaten = STARTCATALOGUS.slice(0, 30).map((x) => ({
      id: x.id,
      title: x.title,
      servings: x.servings,
      tags: x.tags,
      regels: x.ingredienten.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })),
    }));
    const m = stelBudgetmenuSamen(kandidaten, {
      budgetEur: 60,
      dagen: 7,
      personen: 2,
      bron: SCHATTING,
    });
    expect(m.keuzes).toHaveLength(7);
    expect(["Schatting", "Richtprijs"]).toContain(prijsLabel(m.herkomst));
    expect(new Set(m.keuzes.map((k) => k.recept.id)).size).toBe(7);
  });

  it("geen kandidaten → lege uitleg, niet haalbaar", () => {
    const m = stelBudgetmenuSamen([], { budgetEur: 50 });
    expect(m.keuzes).toEqual([]);
    expect(m.haalbaar).toBe(false);
    expect(m.uitleg).toMatch(/geen gerecht/);
  });
});

describe("goedkoopste menu per winkel", () => {
  const winkel = (naam: string, factor: number, gekend: string[], test = false): WinkelBron => {
    const prijzen = Object.fromEntries(
      Object.entries(PRIJZEN).map(([k, v]) => [k, v * (gekend.includes(k) ? factor : 1)]),
    );
    return {
      winkel: naam,
      bron: bron(naam, prijzen, test ? "testgegevens" : "echt"),
      heeftEigenPrijs: (i) => gekend.some((g) => i.toLowerCase().includes(g)),
      test,
    };
  };
  const ALLES = Object.keys(PRIJZEN);

  it("winnaar alleen met ≥ 70 % eigen prijzen in elke winkel", () => {
    const v = goedkoopsteMenuPerWinkel(
      KANDIDATEN,
      [winkel("Winkel A", 1, ALLES), winkel("Winkel B", 0.8, ALLES)],
      { budgetEur: 30, dagen: 3, personen: 2 },
    );
    expect(v.beste).toBe("Winkel B");
    expect(v.besparingEur).toBeGreaterThan(0);
    expect(v.winkels[0]!.winkel).toBe("Winkel B");
  });

  it("te weinig eigen prijzen in één winkel → geen winnaar, wel de cijfers", () => {
    const v = goedkoopsteMenuPerWinkel(
      KANDIDATEN,
      [winkel("Winkel A", 1, ALLES), winkel("Winkel B", 0.5, ["pasta"])],
      { budgetEur: 30, dagen: 3, personen: 2 },
    );
    expect(v.beste).toBeNull();
    expect(v.reden).toMatch(/Niet genoeg eigen prijzen/);
    expect(v.winkels).toHaveLength(2);
  });

  it("testwinkel naast echte prijzen → nooit een winnaar", () => {
    const v = goedkoopsteMenuPerWinkel(
      KANDIDATEN,
      [winkel("Winkel A", 1, ALLES), winkel("Testwinkel", 0.1, ALLES, true)],
      { budgetEur: 30, dagen: 3 },
    );
    expect(v.beste).toBeNull();
    expect(v.reden).toMatch(/Testprijzen en echte prijzen/);
  });

  it("één winkel → vraagt om een tweede", () => {
    expect(
      goedkoopsteMenuPerWinkel(KANDIDATEN, [winkel("A", 1, ALLES)], { budgetEur: 30 }).reden,
    ).toMatch(/minstens twee/);
  });
});
