import { describe, expect, it } from "vitest";
import { dubbelUitleg, mogelijkDubbel } from "./gezin-dubbel";

const profielen = [
  { id: "p-lotte", naam: "Lotte", user_id: null },
  { id: "p-gust", naam: "Gust", user_id: null },
  { id: "p-marie", naam: "Marie", user_id: "u-marie" },
];

describe("A-036 dubbel in het gezin", () => {
  it("kindprofiel en account met dezelfde voornaam: gevonden", () => {
    const m = mogelijkDubbel(profielen, [
      { user_id: "u-lotte", naam: "Lotte Peeters", status: "uitgenodigd" },
      { user_id: "u-marie", naam: "Marie Peeters", status: "actief" },
    ]);
    expect([...m.keys()]).toEqual(["p-lotte"]);
    expect(dubbelUitleg("Lotte", m.get("p-lotte")!)).toContain("is uitgenodigd");
  });

  it("niets bij twee accounts met dezelfde voornaam of een al gekoppeld account", () => {
    expect(
      mogelijkDubbel(profielen, [
        { user_id: "a", naam: "Gust A", status: "actief" },
        { user_id: "b", naam: "Gust B", status: "actief" },
      ]).size,
    ).toBe(0);
    expect(
      mogelijkDubbel(profielen, [{ user_id: "u-marie", naam: "Marie", status: "actief" }]).size,
    ).toBe(0);
  });

  it("hoofdletters en accenten tellen niet", () => {
    const m = mogelijkDubbel(
      [{ id: "p", naam: "élise", user_id: null }],
      [{ user_id: "e", naam: "Elise Claes", status: "actief" }],
    );
    expect(m.size).toBe(1);
  });
});
