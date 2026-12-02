import { describe, expect, it } from "vitest";
import {
  gezinsgrootte,
  gezinsPlan,
  naarKennismaking,
  startKeuzes,
  stapFout,
  strengsteDieet,
  type StartKeuzes,
} from "./eerste-week";

function gezin(): StartKeuzes {
  const k = startKeuzes("Rita Peeters");
  k.personen[0]!.allergieen = ["noten"];
  k.personen.push(
    { sleutel: "a", naam: "Gust", rol: "kind", ik: false, dieet: "vegetarisch", allergieen: [] },
    { sleutel: "b", naam: "Jan", rol: "volwassene", ik: false, dieet: null, allergieen: ["melk"] },
  );
  return k;
}

describe("M1 eerste week", () => {
  it("start met jezelf (voornaam), 30 minuten, geen budget", () => {
    const k = startKeuzes("Rita Peeters");
    expect(k.personen).toEqual([
      expect.objectContaining({ naam: "Rita", ik: true, rol: "volwassene" }),
    ]);
    expect(k.kooktijd).toBe(30);
    expect(k.budget).toBeNull();
    expect(startKeuzes("").personen[0]!.naam).toBe("Ik");
  });

  it("strengste dieet en gezinsgrootte", () => {
    expect(strengsteDieet(["alles", "vegetarisch", "pescotarisch"])).toBe("vegetarisch");
    expect(strengsteDieet(["veganistisch", "vegetarisch"])).toBe("veganistisch");
    expect(strengsteDieet([null, undefined])).toBeUndefined();
    expect([1, 2, 3, 4, 5, 8].map(gezinsgrootte)).toEqual(["1", "2", "3-4", "3-4", "5+", "5+"]);
  });

  it("met gezinsprofielen: alleen je eigen regels op het toestel", () => {
    const kn = naarKennismaking(gezin(), { samenvoegen: false });
    expect(kn.allergieen).toEqual(["noten"]);
    expect(kn.dieet).toBeUndefined();
    expect(kn.gezin).toBe("3-4");
    expect(kn.kooktijd).toBe(30);
    expect(kn.planwijze).toBe("week");
  });

  it("zonder gezinsprofielen: de regels van iedereen samen (veilig voor iedereen)", () => {
    const kn = naarKennismaking(gezin(), { samenvoegen: true });
    expect(kn.allergieen.sort()).toEqual(["melk", "noten"]);
    expect(kn.dieet).toBe("vegetarisch");
  });

  it("toestemming: zonder geen voorkeuren van anderen bewaren, en niet verder", () => {
    const k = gezin();
    expect(stapFout("voeding", k)).toMatch(/toestemming/);
    expect(gezinsPlan(k).zonderToestemming).toEqual(["Gust", "Jan"]);
    expect(gezinsPlan(k).leden.every((l) => l.voeding === null)).toBe(true);
    k.toestemming = true;
    expect(stapFout("voeding", k)).toBeNull();
    const plan = gezinsPlan(k);
    expect(plan.leden.map((l) => [l.naam, l.rol, l.voeding?.dieet ?? null])).toEqual([
      ["Gust", "kind", "vegetarisch"],
      ["Jan", "volwassene", null],
    ]);
    expect(plan.leden[1]!.voeding?.allergieen).toEqual(["melk"]);
  });

  it("een lege naam laat je niet verder", () => {
    const k = startKeuzes("Rita");
    k.personen.push({
      sleutel: "x",
      naam: " ",
      rol: "kind",
      ik: false,
      dieet: null,
      allergieen: [],
    });
    expect(stapFout("wie", k)).toMatch(/naam/);
    k.personen[1]!.naam = "Lotte";
    expect(stapFout("wie", k)).toBeNull();
  });
});
