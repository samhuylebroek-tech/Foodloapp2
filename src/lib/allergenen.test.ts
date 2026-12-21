import { describe, expect, it } from "vitest";
import { allergenenIn, trefferRegel } from "./allergenen";
import { naarWeekmenu } from "./kennismaking";

describe("allergenenIn", () => {
  it("vindt de gekozen allergenen in ingrediëntnamen", () => {
    const r = allergenenIn(
      ["200 g hazelnoten", "boter", "bloem", "suiker"],
      ["noten", "melk", "gluten"],
    );
    expect(r.map((x) => [x.id, x.ingredienten])).toEqual([
      ["gluten", ["bloem"]],
      ["melk", ["boter"]],
      ["noten", ["200 g hazelnoten"]],
    ]);
  });
  it("geen vals alarm bij bekende valkuilen", () => {
    expect(
      allergenenIn(
        ["bloemkool", "nootmuskaat", "kokosmelk", "zonnebloemolie", "portobello"],
        ["gluten", "noten", "melk", "sulfiet"],
      ),
    ).toEqual([]);
  });
  it("korte woorden alleen als heel woord: 'ei' niet in 'geitenkaas', 'vis' niet in 'inktvis'", () => {
    expect(allergenenIn(["geitenkaas"], ["eieren"])).toEqual([]);
    expect(allergenenIn(["2 eieren", "1 ei"], ["eieren"])[0]!.ingredienten).toEqual([
      "2 eieren",
      "1 ei",
    ]);
    expect(allergenenIn(["inktvis"], ["vis"])).toEqual([]);
    expect(allergenenIn(["inktvis"], ["weekdieren"])).toHaveLength(1);
  });
  it("niets gekozen: niets gemeld", () => {
    expect(allergenenIn(["pinda's"], [])).toEqual([]);
  });
  it("accenten en hoofdletters maken niet uit", () => {
    expect(allergenenIn(["Crème fraîche"], ["melk"])).toHaveLength(1);
  });
});

describe("kennismaking → weekmenu (privacy)", () => {
  it("alleen de kooktijd gaat naar het account", () => {
    expect(naarWeekmenu({ allergieen: ["noten"], dieet: "vegetarisch", kooktijd: 30 })).toEqual({
      maxMinuten: 30,
    });
  });
  it("dieet alleen met uitdrukkelijke toestemming; allergieën nooit", () => {
    const w = naarWeekmenu({ allergieen: ["noten"], dieet: "vegetarisch", dieetInWeekmenu: true });
    expect(w).toEqual({ vlees: 0, vis: 0, vega: 6 });
    expect(JSON.stringify(w)).not.toMatch(/noten/);
  });
});

describe("verborgen allergenen in samengestelde producten (A-019)", () => {
  const geval = (ingredient: string, id: string) => {
    const r = allergenenIn([ingredient], [id]);
    expect(r, `${ingredient} → ${id}`).toHaveLength(1);
    return r[0]!;
  };
  it.each([
    ["groene pesto", "noten"],
    ["2 el rode pesto", "noten"],
    ["pijnboompitten", "noten"],
    ["frangipane", "noten"],
    ["praliné", "noten"],
    ["marsepein", "noten"],
    ["nougat", "noten"],
    ["granola", "noten"],
    ["satésaus", "pindas"],
    ["kipsaté", "pindas"],
    ["hummus", "sesam"],
    ["tahini", "sesam"],
    ["worcestersaus", "vis"],
    ["surimi", "vis"],
    ["surimi", "eieren"],
    ["krabsticks", "vis"],
    ["sojasaus", "gluten"],
    ["sojasaus", "soja"],
    ["groene pesto", "melk"],
    ["aioli", "eieren"],
    ["mayonaise", "mosterd"],
    ["groentebouillon", "selder"],
    ["balsamico", "sulfiet"],
    ["kroepoek", "schaaldieren"],
    ["paella", "weekdieren"],
  ])("%s wordt herkend als mogelijk %s", (ingredient, id) => {
    geval(ingredient, id);
  });

  it("zegt 'kan … bevatten' bij een samengesteld product, niet bij een gewoon ingrediënt", () => {
    const [t] = allergenenIn(["groene pesto", "hazelnoten"], ["noten"]);
    expect(t!.ingredienten).toEqual(["groene pesto", "hazelnoten"]);
    expect(t!.samengesteld).toEqual(["groene pesto"]);
    expect(trefferRegel(t!)).toBe("groene pesto (kan noten bevatten), hazelnoten");
    const [gewoon] = allergenenIn(["hazelnoten"], ["noten"]);
    expect(gewoon!.samengesteld).toBeUndefined();
    expect(trefferRegel(gewoon!)).toBe("hazelnoten");
  });

  it("geen nieuw vals alarm bij gewone ingrediënten", () => {
    expect(
      allergenenIn(
        ["tamarinde", "basilicum", "olijfolie", "spitskool", "ananas", "nootmuskaat"],
        ["soja", "noten", "gluten", "melk", "sesam", "vis", "pindas"],
      ),
    ).toEqual([]);
  });

  it("de titel telt mee: 'Pasta pesto' zonder ingrediënten is niet veilig bij notenallergie", () => {
    expect(allergenenIn(["Pasta pesto"], ["noten"])).toHaveLength(1);
  });
});

describe("geen vals alarm door woorddelen (A-019)", () => {
  it("'naan' niet in 'banaan', 'paneer' niet in 'paneermeel'", () => {
    expect(allergenenIn(["rijpe banaan"], ["gluten"])).toEqual([]);
    expect(allergenenIn(["paneermeel"], ["melk"])).toEqual([]);
    expect(allergenenIn(["naanbrood"], ["gluten"])).toHaveLength(1);
    expect(allergenenIn(["paneer"], ["melk"])).toHaveLength(1);
    expect(allergenenIn(["havermout"], ["sulfiet"])).toEqual([]);
  });
});

describe("M9 C-01 (BUG-250): Grana Padano", () => {
  it("bevat melk, en lysozym uit ei (kan eieren bevatten)", () => {
    expect(allergenenIn(["Grana Padano"], ["melk"]).map((t) => t.id)).toEqual(["melk"]);
    expect(allergenenIn(["geraspte grana padano"], ["eieren"]).map((t) => t.id)).toEqual([
      "eieren",
    ]);
    expect(allergenenIn(["Parmigiano Reggiano"], ["melk"]).map((t) => t.id)).toEqual(["melk"]);
  });
});

describe("A-Z-test 21 dec 2026: verborgen allergenen die gemist werden", () => {
  it.each([
    ["eierpasta", "eieren"],
    ["eiersalade", "eieren"],
    ["sint-jakobsschelpen", "weekdieren"],
    ["jakobsvruchten", "weekdieren"],
    ["gedroogde abrikozen", "sulfiet"],
  ])("%s → %s", (ingredient, allergeen) => {
    expect(allergenenIn([ingredient], [allergeen]).map((t) => t.id)).toEqual([allergeen]);
  });
});
