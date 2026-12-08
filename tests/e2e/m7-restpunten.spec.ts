/**
 * M7 — Kleine restpunten met een regressietest. Nepdata.
 * BUG-240: twee keer snel verplaatsen in een verzameling; de tweede wijziging ging verloren als
 * het verversen van de verzameling traag was (scherm en databank liepen uiteen).
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import { expect, meldAan, nepDb, resetDemo, seedDb, test } from "./helpers";

const R = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;

test("BUG-240: twee snelle verplaatsingen na elkaar komen allebei in de databank", async ({
  page,
  extern,
}) => {
  await resetDemo();
  const V = "e7e7e7e7-0000-4000-8000-0000000000e9";
  await seedDb({
    collections: [
      {
        id: V,
        user_id: DEMO_USER_ID,
        naam: "Snel na elkaar",
        beschrijving: null,
        openbaar: false,
        created_at: "2026-11-03T10:00:00Z",
      },
    ],
    collection_recipes: [
      { id: "e8e8e8e8-0000-4000-8000-0000000000f1", collection_id: V, recipe_id: R(1), positie: 0 },
      { id: "e8e8e8e8-0000-4000-8000-0000000000f2", collection_id: V, recipe_id: R(2), positie: 1 },
    ],
  });
  await meldAan(page);
  await page.goto(`/verzamelingen/${V}`);
  const lijst = page.getByRole("list", { name: "Recepten in Snel na elkaar" });
  await expect(lijst.getByRole("listitem")).toHaveCount(2);

  // Het verversen van de verzameling traag maken (zoals op een trage verbinding).
  await page.route("**/rest/v1/collections?*", async (route) => {
    if (route.request().method() === "GET") await new Promise((r) => setTimeout(r, 2500));
    await route.fallback();
  });
  const posities = async () =>
    ((await nepDb()).collection_recipes ?? [])
      .filter((r) => r["collection_id"] === V)
      .sort((a, b) => Number(a["positie"]) - Number(b["positie"]))
      .map((r) => r["recipe_id"]);

  await lijst.getByRole("button", { name: "Stoofvlees met frietjes naar beneden" }).click();
  await expect.poll(posities).toEqual([R(2), R(1)]);
  // Meteen terug, nog vóór het verversen klaar is.
  await lijst.getByRole("button", { name: "Stoofvlees met frietjes naar boven" }).click();
  await expect.poll(posities, { timeout: 15_000 }).toEqual([R(1), R(2)]);
  await expect(lijst.getByRole("listitem").first()).toContainText("Stoofvlees met frietjes");
  void extern;
});
