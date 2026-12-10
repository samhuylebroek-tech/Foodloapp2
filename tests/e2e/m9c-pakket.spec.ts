/**
 * M9 C-02 — Instellingen › Pakketten: geen uitgeschakelde knop zonder actie meer ("Extra pakket
 * kopen (binnenkort beschikbaar)"). Wel uitleg en twee knoppen die iets doen. Alleen nepgegevens;
 * betalen staat alleen in deze test aan (zoals de beheerder het zou aanzetten), er wordt niets betaald.
 */
import { axeErnstig, expect, meldAan, resetDemo, seedDb, test } from "./helpers";

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await seedDb({
    platform_settings: [
      { key: "betalen_actief", value: true },
      { key: "gratis_gerechten", value: 100 },
    ],
  });
  await meldAan(page);
});

test("Pakketten: uitleg en wat wél kan, geen knop zonder actie", async ({ page, extern }) => {
  await page.goto("/instellingen");
  const paneel = page.locator(".paneel").filter({ has: page.getByTestId("pakket-uitleg") });
  await expect(paneel).toContainText("Pakketten");
  await expect(paneel).toContainText("gerechten in gebruik");
  await expect(page.getByTestId("pakket-uitleg")).toContainText(
    "Een extra pakket kopen kan nog niet",
  );
  // Geen uitgeschakelde knop in het paneel.
  await expect(paneel.locator("button:disabled")).toHaveCount(0);
  await expect(page.getByText(/binnenkort beschikbaar/)).toHaveCount(0);
  expect(await axeErnstig(page)).toEqual([]);

  await page.getByRole("link", { name: "Vraag ons om meer ruimte" }).click();
  await expect(page).toHaveURL(/\/feedback/);
  await page.goBack();
  await page.getByRole("link", { name: "Bekijk mijn recepten" }).click();
  await expect(page).toHaveURL(/\/gerechten/);
  expect(extern).toEqual([]);
});
