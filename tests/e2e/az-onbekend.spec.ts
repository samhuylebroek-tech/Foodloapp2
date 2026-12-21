/**
 * A-Z-test 21 dec 2026: een oude of foute link naar een detailscherm toont een duidelijke
 * melding met een weg terug — nooit een eindeloze laadbalk, "probeer opnieuw" of een
 * verbinding die er niet is.
 */
import { axeErnstig, expect, meldAan, resetDemo, resetNep, test } from "./helpers";

const ONBEKEND = "00000000-0000-4000-8000-000000000999";
const JAN = "22222222-2222-4222-8222-222222222222";

test.beforeEach(async ({ page }) => {
  await resetNep();
  await meldAan(page);
});

test("onbekende vriend: geen 'Verbonden', wel een weg terug", async ({ page, extern }) => {
  await page.goto(`/vrienden/${ONBEKEND}`);
  await expect(
    page.getByRole("heading", { name: "We vinden deze persoon niet bij je vrienden" }),
  ).toBeVisible();
  await expect(page.getByText("Verbonden", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Naar je vrienden" }).click();
  await expect(page).toHaveURL(/\/vrienden$/);
  void extern;
});

test("bestaande vriend (gezin) blijft gewoon zichtbaar", async ({ page, extern }) => {
  await resetDemo();
  await page.goto(`/vrienden/${JAN}`);
  await expect(page.getByText("Verbonden", { exact: true })).toBeVisible();
  await expect(page.getByTestId("vriend-onbekend")).toHaveCount(0);
  void extern;
});

test("onbekend recept aanpassen: 'niet beschikbaar', geen leeg formulier", async ({
  page,
  extern,
}) => {
  await page.goto(`/recepten/${ONBEKEND}/bewerken`);
  await expect(page.getByRole("heading", { name: "Dit recept is niet beschikbaar" })).toBeVisible({
    timeout: 5000,
  });
  await expect(page.getByRole("button", { name: "Opnieuw proberen" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  expect(await axeErnstig(page)).toEqual([]);
  void extern;
});
