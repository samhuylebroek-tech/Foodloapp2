import { describe, expect, it } from "vitest";
import { hebJeMeestal, isBasisproduct, isKeukenmaat } from "./keukenmaat";

describe("A-028 keukenmaten op de lijst", () => {
  it("2 el boter, snufje zout en tl kaneel: heb je meestal", () => {
    expect(hebJeMeestal({ name: "boter", quantity: 2, unit: "el" })).toBe(true);
    expect(hebJeMeestal({ name: "zout", quantity: 1, unit: "snufje" })).toBe(true);
    expect(hebJeMeestal({ name: "kaneel", quantity: 0.5, unit: "tl" })).toBe(true);
    expect(hebJeMeestal({ name: "Olijfolie", quantity: 3, unit: "eetlepels" })).toBe(true);
  });
  it("basisproduct zonder hoeveelheid (peper naar smaak): heb je meestal", () => {
    expect(hebJeMeestal({ name: "peper", quantity: null, unit: "" })).toBe(true);
    expect(hebJeMeestal({ name: "zwarte peper", quantity: null, unit: null })).toBe(true);
  });
  it("een echte aankoop blijft een aankoop", () => {
    expect(hebJeMeestal({ name: "bloem", quantity: 500, unit: "g" })).toBe(false);
    expect(hebJeMeestal({ name: "boter", quantity: 1, unit: "pakje" })).toBe(false);
    expect(hebJeMeestal({ name: "olijfolie", quantity: 1, unit: "fles" })).toBe(false);
  });
  it("geen basisproduct: nooit (ook niet in een keukenmaat)", () => {
    expect(hebJeMeestal({ name: "pindakaas", quantity: 2, unit: "el" })).toBe(false);
    expect(hebJeMeestal({ name: "verse dille", quantity: 1, unit: "takje" })).toBe(false);
    expect(hebJeMeestal({ name: "boterhammen", quantity: 4, unit: "" })).toBe(false);
    expect(hebJeMeestal({ name: "pepers", quantity: null, unit: "" })).toBe(false);
  });
  it("hulpfuncties", () => {
    expect(isBasisproduct("zachte boter")).toBe(true);
    expect(isBasisproduct("roomboter")).toBe(false);
    expect(isKeukenmaat("EL")).toBe(true);
    expect(isKeukenmaat("kg")).toBe(false);
    expect(isKeukenmaat(undefined)).toBe(false);
  });
});
