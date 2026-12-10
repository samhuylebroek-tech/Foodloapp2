import { beforeEach, describe, expect, it } from "vitest";
import {
  bewaarToestelKok,
  isGeweigerd,
  isOntbrekendeKolom,
  kokTekst,
  kokVan,
  leesToestelKoks,
} from "@/lib/wie-kookt";

const LEDEN = [
  { id: "a", naam: "Marie" },
  { id: "b", naam: "Jan" },
];

describe("wie kookt (M10-D, voorstel 0034)", () => {
  beforeEach(() => {
    const opslag = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => opslag.get(k) ?? null,
          setItem: (k: string, v: string) => void opslag.set(k, v),
          removeItem: (k: string) => void opslag.delete(k),
        },
      },
    });
  });

  it("herkent een ontbrekende kolom van Postgres en PostgREST, niet een ontbrekende tabel", () => {
    expect(isOntbrekendeKolom({ code: "42703" })).toBe(true);
    expect(isOntbrekendeKolom({ code: "PGRST204" })).toBe(true);
    expect(isOntbrekendeKolom({ message: "column meal_plan.kok_lid_id does not exist" })).toBe(
      true,
    );
    expect(
      isOntbrekendeKolom({ message: "Could not find the 'kok_lid_id' column of 'meal_plan'" }),
    ).toBe(true);
    expect(isOntbrekendeKolom({ code: "PGRST205" })).toBe(false);
    expect(isOntbrekendeKolom({ code: "42501" })).toBe(false);
    expect(isOntbrekendeKolom(null)).toBe(false);
  });

  it("een weigering van de databank is geen ontbrekende kolom", () => {
    expect(isGeweigerd({ code: "42501" })).toBe(true);
    expect(isGeweigerd({ code: "42703" })).toBe(false);
  });

  it("de kok is een lid van het gezin; een vertrokken lid telt niet meer", () => {
    expect(kokVan(LEDEN, "b")?.naam).toBe("Jan");
    expect(kokVan(LEDEN, "weg")).toBeNull();
    expect(kokVan(LEDEN, null)).toBeNull();
    expect(kokTekst("Jan")).toBe("Kookt: Jan");
    expect(kokTekst(null)).toBe("Nog niet gekozen wie kookt");
  });

  it("toestel-terugval: per gebruiker, één kok per maaltijd, niemand wist", () => {
    bewaarToestelKok("u1", "p1", "a");
    bewaarToestelKok("u1", "p1", "b");
    bewaarToestelKok("u1", "p2", "a");
    expect(leesToestelKoks("u1")).toEqual({ p1: "b", p2: "a" });
    expect(leesToestelKoks("u2")).toEqual({});
    bewaarToestelKok("u1", "p1", null);
    expect(leesToestelKoks("u1")).toEqual({ p2: "a" });
    expect(leesToestelKoks(null)).toEqual({});
  });

  it("toestel-terugval: kapotte opslag geeft niets en houdt hooguit 200 maaltijden bij", () => {
    window.localStorage.setItem("foodlo:wie-kookt:u1", "{kapot");
    expect(leesToestelKoks("u1")).toEqual({});
    for (let i = 0; i < 210; i++) bewaarToestelKok("u1", `p${i}`, "a");
    const alles = leesToestelKoks("u1");
    expect(Object.keys(alles)).toHaveLength(200);
    expect(alles["p209"]).toBe("a");
    expect(alles["p0"]).toBeUndefined();
  });

  it("bewaart alleen een lid-id: geen namen, allergieën of dieet", () => {
    bewaarToestelKok("u1", "p1", "a");
    const ruw = window.localStorage.getItem("foodlo:wie-kookt:u1") ?? "";
    expect(ruw).toBe('{"p1":"a"}');
  });
});
