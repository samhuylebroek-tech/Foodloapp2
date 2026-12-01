/**
 * Beslissing 5 — de lijst volgt het weekmenu: optellen, aftrekken, eenheden en samenvoegen met
 * echte recepten uit de startcatalogus, en de instelling "automatisch" / "vragen".
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lijstBijsturen, type Bijsturing, type LijstRegel, type PlanMaaltijd } from "./kringloop";
import { leesLijstSync, voorraadTeltMee, zetLijstSync } from "./lijst-sync";
import { zetVoorraadBijhouden } from "./intelligentie/voorraad-modus";
import { STARTCATALOGUS } from "./startcatalogus";

const vandaag = "2026-12-07";
const titel = (t: string) => STARTCATALOGUS.find((r) => r.title === t)!;
const CURRY = titel("Groentecurry met kikkererwten en rijst");
const DAL = titel("Dal van rode linzen met spinazie");
const OMELET = titel("Omelet met champignons en kaas");
const recepten = [CURRY, DAL, OMELET].map((r) => ({
  id: r.id,
  title: r.title,
  servings: r.servings,
}));
const ingredienten = [CURRY, DAL, OMELET].flatMap((r) =>
  r.ingredienten.map((i) => ({
    recipe_id: r.id,
    name: i.name,
    quantity: i.quantity,
    unit: i.unit,
  })),
);

function pasToe(lijst: LijstRegel[], b: Bijsturing): LijstRegel[] {
  const weg = new Set(b.weg.map((w) => w.id));
  let n = lijst.length;
  return [
    ...lijst
      .filter((i) => !weg.has(i.id))
      .map((i) => {
        const w = b.bijwerken.find((x) => x.id === i.id);
        return w ? { ...i, quantity: w.quantity, recipe_id: w.recipe_id } : i;
      }),
    ...b.nieuw.map((r) => ({
      id: `n${++n}`,
      name: r.naam,
      quantity: r.quantity,
      unit: r.unit,
      recipe_id: r.recipe_id,
      checked: false,
    })),
  ];
}

function stuur(
  plan: PlanMaaltijd[],
  lijst: LijstRegel[],
  wijziging: { toegevoegd?: string[]; weggehaald?: string[] },
  voorraad: { id: string; naam: string; hoeveelheid: number | null; eenheid: string | null }[] = [],
) {
  return pasToe(
    lijst,
    lijstBijsturen({
      plan,
      recepten,
      ingredienten,
      voorraad,
      lijst,
      vanaf: vandaag,
      toegevoegd: wijziging.toegevoegd ?? [],
      weggehaald: wijziging.weggehaald ?? [],
    }),
  );
}

const hoeveel = (lijst: LijstRegel[], naam: string) =>
  lijst.filter((i) => i.name === naam && !i.checked).reduce((s, i) => s + (i.quantity ?? 0), 0);

describe("lijst volgt het weekmenu (beslissing 5)", () => {
  it("twee gerechten met rijst: samengeteld op één regel; weghalen trekt de bijdrage af", () => {
    const plan1 = [{ plan_date: vandaag, recipe_id: CURRY.id, personen: 4 }];
    let lijst = stuur(plan1, [], { toegevoegd: [CURRY.id] });
    expect(hoeveel(lijst, "rijst")).toBe(300);
    const plan2 = [...plan1, { plan_date: "2026-12-08", recipe_id: DAL.id, personen: 4 }];
    lijst = stuur(plan2, lijst, { toegevoegd: [DAL.id] });
    // Rijst 300 g + 250 g = 550 g, één regel.
    expect(lijst.filter((i) => i.name === "rijst")).toHaveLength(1);
    expect(hoeveel(lijst, "rijst")).toBe(550);
    // Dal weer weg: alleen de rijst van de curry blijft, de linzen verdwijnen.
    lijst = stuur(plan1, lijst, { weggehaald: [DAL.id] });
    expect(hoeveel(lijst, "rijst")).toBe(300);
    expect(lijst.some((i) => i.name === "rode linzen")).toBe(false);
  });

  it("vervangen: wat van het oude gerecht was gaat eraf, het nieuwe komt erbij", () => {
    const voor = [{ plan_date: vandaag, recipe_id: CURRY.id, personen: 4 }];
    let lijst = stuur(voor, [], { toegevoegd: [CURRY.id] });
    const na = [{ plan_date: vandaag, recipe_id: OMELET.id, personen: 2 }];
    lijst = stuur(na, lijst, { toegevoegd: [OMELET.id], weggehaald: [CURRY.id] });
    expect(lijst.some((i) => i.name === "kikkererwten")).toBe(false);
    expect(hoeveel(lijst, "eieren")).toBe(5);
    expect(hoeveel(lijst, "champignons")).toBe(200);
  });

  it("meer personen: de hoeveelheden schalen mee, minder personen schalen terug", () => {
    const plan2 = [{ plan_date: vandaag, recipe_id: OMELET.id, personen: 2 }];
    let lijst = stuur(plan2, [], { toegevoegd: [OMELET.id] });
    expect(hoeveel(lijst, "eieren")).toBe(5);
    const plan4 = [{ plan_date: vandaag, recipe_id: OMELET.id, personen: 4 }];
    lijst = stuur(plan4, lijst, { toegevoegd: [OMELET.id], weggehaald: [OMELET.id] });
    expect(hoeveel(lijst, "eieren")).toBe(10);
    lijst = stuur(plan2, lijst, { toegevoegd: [OMELET.id], weggehaald: [OMELET.id] });
    expect(hoeveel(lijst, "eieren")).toBe(5);
  });

  it("handmatige en afgevinkte items blijven altijd staan", () => {
    const eigen: LijstRegel = { id: "m1", name: "rijst", quantity: 1, unit: "kg", checked: false };
    const afgevinkt: LijstRegel = {
      id: "m2",
      name: "spinazie",
      quantity: 100,
      unit: "g",
      checked: true,
      recipe_id: DAL.id,
    };
    const plan = [{ plan_date: vandaag, recipe_id: DAL.id, personen: 4 }];
    let lijst = stuur(plan, [eigen, afgevinkt], { toegevoegd: [DAL.id] });
    // 1 kg eigen rijst dekt de 250 g: geen Foodlo-regel erbij; je eigen regel blijft ongewijzigd.
    expect(lijst.filter((i) => i.name === "rijst")).toEqual([eigen]);
    lijst = stuur([], lijst, { weggehaald: [DAL.id] });
    expect(lijst).toContainEqual(eigen);
    expect(lijst).toContainEqual(afgevinkt);
  });

  it("voorraad (als je ze bijhoudt): wat in huis is gaat eraf, in andere eenheden ook", () => {
    const plan = [{ plan_date: vandaag, recipe_id: CURRY.id, personen: 4 }];
    const lijst = stuur(plan, [], { toegevoegd: [CURRY.id] }, [
      { id: "v1", naam: "rijst", hoeveelheid: 0.2, eenheid: "kg" },
    ]);
    expect(hoeveel(lijst, "rijst")).toBe(100);
  });
});

describe("instelling automatisch / vragen", () => {
  const opslag = new Map<string, string>();
  beforeEach(() => {
    opslag.clear();
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (s: string) => opslag.get(s) ?? null,
        setItem: (s: string, v: string) => void opslag.set(s, v),
      },
      dispatchEvent: () => true,
    };
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("standaard automatisch; 'vragen' blijft bewaard per gebruiker", () => {
    expect(leesLijstSync("u1")).toBe("automatisch");
    zetLijstSync("u1", "vragen");
    expect(leesLijstSync("u1")).toBe("vragen");
    expect(leesLijstSync("u2")).toBe("automatisch");
    expect(leesLijstSync(null)).toBe("automatisch");
  });

  it("voorraad telt mee, behalve als je 'voorraad bijhouden' uitzette", () => {
    expect(voorraadTeltMee("u1")).toBe(true);
    zetVoorraadBijhouden("u1", false);
    expect(voorraadTeltMee("u1")).toBe(false);
    zetVoorraadBijhouden("u1", true);
    expect(voorraadTeltMee("u1")).toBe(true);
  });
});
