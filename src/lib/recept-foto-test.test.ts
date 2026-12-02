import { describe, expect, it } from "vitest";
import { TESTMODUS_FOTO_MELDING, testFotoRecept } from "./recept-foto-test";

describe("A-011: testmodus voor foto van recept", () => {
  it("geeft een volledig recept met hoeveelheden, duidelijk gelabeld als testvoorbeeld", () => {
    const r = testFotoRecept("foto");
    expect(r.title).toContain("testvoorbeeld");
    expect(r.description).toBe(TESTMODUS_FOTO_MELDING);
    expect(r.tags).toContain("testmodus");
    expect(r.ingredients.every((i) => i.quantity !== null)).toBe(true);
    expect(r.instructions.length).toBeGreaterThan(1);
  });
  it("zegt eerlijk dat de foto niet gelezen werd", () => {
    expect(TESTMODUS_FOTO_MELDING).toMatch(/niet echt gelezen/);
    expect(testFotoRecept("gerecht").is_suggestie).toBe(true);
  });
});
