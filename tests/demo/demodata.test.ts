/**
 * A-045 (M6) — de demodata mag het product niet dom laten lijken. Controleert de verzonnen
 * gegevens van `npm run demo` en de E2E-tests zelf (geen netwerk, geen databank).
 */
import { describe, expect, it } from "vitest";
import { DEMO_USER_ID, demoSeed } from "../e2e/demo-data.mjs";

type Rij = Record<string, unknown>;
const seed = demoSeed() as Record<string, Rij[]>;

describe("demodata (A-045)", () => {
  it("'Stoofvlees met frietjes' heeft ook frietjes in de ingrediënten", () => {
    const stoof = seed["recipes"]!.find((r) => r["title"] === "Stoofvlees met frietjes");
    expect(stoof).toBeTruthy();
    const namen = seed["recipe_ingredients"]!.filter((i) => i["recipe_id"] === stoof!["id"]).map(
      (i) => String(i["name"]).toLowerCase(),
    );
    expect(namen.some((n) => /friet/.test(n))).toBe(true);
  });

  it("Beheer › Monitoring: Marie was recent actief (niet 'Nog nooit actief geweest')", () => {
    const stats = seed["daily_user_stats"]!.filter((s) => s["user_id"] === DEMO_USER_ID);
    expect(stats.some((s) => Number(s["handelingen"]) > 0)).toBe(true);
  });

  it("elk recept met een ingrediëntenlijst heeft ook stappen", () => {
    const metIngr = new Set(seed["recipe_ingredients"]!.map((i) => i["recipe_id"]));
    for (const r of seed["recipes"]!.filter((x) => metIngr.has(x["id"])))
      expect(
        (r["instructions"] as unknown[] | null)?.length ?? 0,
        String(r["title"]),
      ).toBeGreaterThan(0);
  });

  it("ideeën in Ontdek: alleen 'Konijn met pruimen' bewust zonder ingrediënten", () => {
    const metIngr = new Set(seed["inspiration_ingredients"]!.map((i) => i["inspiration_id"]));
    const zonder = seed["inspiration_recipes"]!.filter((r) => !metIngr.has(r["id"])).map(
      (r) => r["title"],
    );
    expect(zonder).toEqual(["Konijn met pruimen"]);
  });
});
