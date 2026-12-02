import { describe, expect, it } from "vitest";
import { vastePlekPast } from "./useVastePlekPast";

describe("vastePlekPast (BUG-205)", () => {
  it("telefoon met gewone tekst: vaste knop past", () => {
    expect(vastePlekPast(844, 16)).toBe(true);
    expect(vastePlekPast(640, 16)).toBe(true); // 360 × 640: precies 40 rem
  });
  it("telefoon met tekst 200 %: knop in de pagina, niet vast", () => {
    expect(vastePlekPast(844, 32)).toBe(false);
    expect(vastePlekPast(915, 32)).toBe(false);
  });
  it("groot scherm met grote tekst: past weer", () => {
    expect(vastePlekPast(1400, 32)).toBe(true);
  });
  it("onbekende maten: zoals vroeger (vast)", () => {
    expect(vastePlekPast(0, 16)).toBe(true);
    expect(vastePlekPast(844, Number.NaN)).toBe(true);
  });
});
