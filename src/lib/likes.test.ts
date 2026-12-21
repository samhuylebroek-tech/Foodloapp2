import { describe, expect, it } from "vitest";
import { likesTekst, naEigenTik } from "./likes";

describe("vind ik leuk (M10-B, voorstel 0033)", () => {
  it("telling → tekst: nooit een exact klein getal", () => {
    expect(likesTekst("0")).toBe("Nog niemand vindt dit leuk");
    expect(likesTekst("minder dan 5")).toBe("Minder dan 5 mensen vinden dit leuk");
    expect(likesTekst("12")).toBe("12 mensen vinden dit leuk");
    expect(likesTekst("1250")).toMatch(/^1\.250 mensen/);
  });
  it("verborgen of onverwacht → niets tonen", () => {
    expect(likesTekst(null)).toBeNull();
    expect(likesTekst(undefined)).toBeNull();
    expect(likesTekst("3")).toBeNull(); // de databank geeft nooit 3; als het toch gebeurt: niets
    expect(likesTekst("veel")).toBeNull();
    expect(likesTekst("-2")).toBeNull();
  });
  it("na je eigen tik: meteen bijgewerkt, maar onder 5 nooit exact", () => {
    expect(naEigenTik("0", true)).toBe("minder dan 5");
    expect(naEigenTik("minder dan 5", false)).toBe("minder dan 5");
    expect(naEigenTik("5", false)).toBe("minder dan 5");
    expect(naEigenTik("5", true)).toBe("6");
    expect(naEigenTik("12", false)).toBe("11");
    expect(naEigenTik(null, true)).toBeNull();
  });
});
