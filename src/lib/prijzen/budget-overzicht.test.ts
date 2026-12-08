import { describe, expect, it } from "vitest";
import { schatWeek, SCHATTING } from "@/lib/budget";
import {
  goedkopeRecepten,
  pastFilter,
  resterend,
  weekOverzicht,
  type ReceptKandidaat,
} from "./budget-overzicht";
import { samengesteldeBron } from "./bronnen";
import { eigenBron, nieuweEigenPrijs } from "./eigen";

const regelsPerRecept = {
  r1: [
    { name: "spaghetti", quantity: 500, unit: "g" },
    { name: "gehakt", quantity: 500, unit: "g" },
    { name: "passata", quantity: 500, unit: "g" },
  ],
  r2: [
    { name: "linzen", quantity: 300, unit: "g" },
    { name: "wortel", quantity: 2, unit: "" },
  ],
};
const plan = [
  {
    id: "a",
    recipe_id: "r1",
    titel: "Spaghetti",
    meal_type: "avondeten",
    plan_date: "2026-12-07",
    personen: 4,
    servings: 4,
  },
  {
    id: "b",
    recipe_id: "r2",
    titel: "Linzensoep",
    meal_type: "middageten",
    plan_date: "2026-12-08",
    personen: 2,
    servings: 4,
  },
  {
    id: "c",
    recipe_id: null,
    titel: "Uit eten",
    meal_type: "avondeten",
    plan_date: "2026-12-09",
    personen: 2,
    servings: null,
  },
];

describe("budgetoverzicht", () => {
  it("zelfde totaal als schatWeek (één kostenbron); per moment en grootste posten", () => {
    const o = weekOverzicht(plan, regelsPerRecept);
    expect(o.geschat).toBe(schatWeek(plan, regelsPerRecept).totaal);
    expect(o.nietGeschat).toBe(1);
    expect(o.perMoment.map((m) => m.moment).sort()).toEqual(["Avond", "Middag"]);
    expect(o.posten[0]!.titel).toBe("Spaghetti");
    expect(o.herkomst.soort).toBe("geschat");
    expect(o.bevestigd).toBe(0);
  });

  it("met eigen prijzen: dat deel telt als 'bevestigd', het totaal blijft eerlijk 'schatting'", () => {
    const eigen = eigenBron([
      nieuweEigenPrijs({
        product: "gehakt",
        prijs_cent: 500,
        hoeveelheid: 500,
        eenheid: "g",
        winkel: "Colruyt",
      })!,
    ]);
    const o = weekOverzicht(plan, regelsPerRecept, samengesteldeBron([eigen, SCHATTING]));
    expect(o.bevestigd).toBe(5);
    expect(o.herkomst.soort).toBe("geschat");
  });

  it("resterend: werkelijk (zelf ingevuld) gaat voor de schatting", () => {
    expect(resterend(100, 80, null)).toEqual({ bedrag: 20, op: "geschat" });
    expect(resterend(100, 80, 92.5)).toEqual({ bedrag: 7.5, op: "werkelijk" });
    expect(resterend(null, 80, null).bedrag).toBeNull();
  });
});

const k = (
  id: string,
  title: string,
  regels: ReceptKandidaat["regels"],
  extra: Partial<ReceptKandidaat> = {},
): ReceptKandidaat => ({ id, title, servings: 4, regels, ...extra });
const KANDIDATEN = [
  k("1", "Pasta met gehakt", regelsPerRecept.r1),
  k("2", "Linzensoep", regelsPerRecept.r2),
  k("3", "Notenkoek", [
    { name: "walnoten", quantity: 200, unit: "g" },
    { name: "bloem", quantity: 200, unit: "g" },
  ]),
  k(
    "4",
    "Zalm met spinazie",
    [
      { name: "zalm", quantity: 500, unit: "g" },
      { name: "spinazie", quantity: 400, unit: "g" },
      { name: "tomaat", quantity: 2, unit: "" },
    ],
    { servings: 2 },
  ),
];

describe("goedkope recepten", () => {
  it("goedkoopst per persoon eerst, met label", () => {
    const l = goedkopeRecepten(KANDIDATEN);
    expect(l[0]!.perPersoon).toBeLessThanOrEqual(l[1]!.perPersoon);
    expect(l.every((r) => r.herkomst.soort === "geschat")).toBe(true);
  });
  it("allergie is een harde regel: notenallergie → geen notenkoek", () => {
    expect(goedkopeRecepten(KANDIDATEN, { allergieen: ["noten"] }).map((r) => r.id)).not.toContain(
      "3",
    );
  });
  it("filters", () => {
    expect(goedkopeRecepten(KANDIDATEN, { filter: "vegetarisch" }).map((r) => r.id)).not.toContain(
      "1",
    );
    expect(pastFilter(KANDIDATEN[1]!, "eiwitrijk")).toBe(true);
    expect(pastFilter(KANDIDATEN[3]!, "gezin")).toBe(false);
    expect(pastFilter(KANDIDATEN[3]!, "gezond")).toBe(true);
    expect(pastFilter(KANDIDATEN[1]!, "in-huis", ["linzen", "wortel"])).toBe(true);
    expect(pastFilter(KANDIDATEN[1]!, "in-huis", [])).toBe(false);
  });
});
