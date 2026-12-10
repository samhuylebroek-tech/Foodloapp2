import { describe, expect, it } from "vitest";
import {
  eenheidsprijs,
  eenheidsprijsTekst,
  matchProduct,
  overschotTekst,
  sorteerVoorstellen,
} from "./matching";
import type { ProductVoorstel } from "./provider";

const r = (name: string, quantity: number | null, unit: string) => ({
  id: "1",
  name,
  quantity,
  unit,
});
const p = (
  naam: string,
  prijsCent: number | null,
  q: number,
  unit: string,
  extra: Partial<ProductVoorstel> = {},
): ProductVoorstel => ({
  naam,
  prijsCent,
  inhoud: `${q} ${unit}`,
  label: "testgegevens",
  maat: { quantity: q, unit },
  ...extra,
});

describe("productmatching", () => {
  it("aantal verpakkingen, overschot en aankoop- tegenover gebruikte kost", () => {
    const m = matchProduct(r("stoofvlees", 1200, "g"), p("Stoofvlees", 899, 500, "g"));
    expect(m.aantal).toBe(3);
    expect(m.gerekend).toBe(true);
    expect(overschotTekst(m)).toBe("300 g over");
    expect(m.totaalCent).toBe(2697);
    expect(m.gebruiktCent).toBe(Math.round((899 * 1200) / 500));
  });

  it("eenheidsprijs per kilo, liter of stuk; zonder prijs: niets", () => {
    expect(eenheidsprijs(p("Pasta", 119, 500, "g"))).toEqual({ cent: 238, per: "kg" });
    expect(eenheidsprijs(p("Bier", 159, 33, "cl"))).toEqual({ cent: 482, per: "l" });
    expect(eenheidsprijs(p("Eieren", 289, 10, ""))).toEqual({ cent: 29, per: "stuk" });
    expect(eenheidsprijs(p("Brood", null, 1, ""))).toBeNull();
    expect(eenheidsprijsTekst({ cent: 238, per: "kg" })).toBe("€ 2,38 per kilo");
  });

  it("niet te rekenen (andere eenheid zonder stukgewicht): 1 verpakking, geen overschot", () => {
    const m = matchProduct(r("bloem", 2, "el"), p("Bloem", 99, 1, "kg"));
    expect(m.gerekend).toBe(false);
    expect(m.aantal).toBe(1);
    expect(m.overschot).toBeNull();
    expect(m.gebruiktCent).toBeNull();
  });

  it("alternatieven: goedkoopst, prijs per kilo, huismerk, bio, minst over; zonder prijs achteraan", () => {
    const regel = r("melk", 2, "l");
    const v = [
      p("Merk 1 l", 129, 1, "l", { merk: "Testmerk" }),
      p("Huismerk 1 l", 99, 1, "l", { merk: "Huismerk" }),
      p("Bio 1 l", 159, 1, "l", { bio: true }),
      p("Zonder prijs", null, 1, "l"),
      p("Pak 6 l", 450, 6, "l", { merk: "Huismerk" }),
    ];
    expect(sorteerVoorstellen(regel, v, "winkel")).toEqual([0, 1, 2, 3, 4]);
    expect(sorteerVoorstellen(regel, v, "goedkoopst")[0]).toBe(1);
    expect(sorteerVoorstellen(regel, v, "goedkoopst").at(-1)).toBe(3);
    expect(sorteerVoorstellen(regel, v, "eenheidsprijs")[0]).toBe(4);
    expect(sorteerVoorstellen(regel, v, "huismerk").slice(0, 2)).toEqual([1, 4]);
    expect(sorteerVoorstellen(regel, v, "bio")[0]).toBe(2);
    expect(sorteerVoorstellen(regel, v, "inhoud")[0]).toBe(0);
    expect(sorteerVoorstellen(regel, v, "merk", "testmerk")[0]).toBe(0);
  });
});
