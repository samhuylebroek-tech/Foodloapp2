/**
 * M9-D scenario 2 — de budgetbewuste gebruiker: weekbudget, wat het menu ongeveer kost (met een
 * eerlijk prijslabel), echt uitgegeven bedrag, prijsbron kiezen en goedkope recepten met filter.
 * Ook met het toetsenbord en met thema "Extra duidelijk" + tekst 200 %. Alleen nepgegevens.
 */
import {
  axeErnstig,
  expect,
  heeftHorizontaleScroll,
  meldAan,
  resetDemo,
  test,
  zetKlok,
} from "./helpers";
import { grootDuidelijk, inhoudTeBreed } from "./hulp-scenario";

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 14);
});

test("budget: overzicht met prijslabel, werkelijk uitgegeven, prijsbron en goedkope recepten", async ({
  page,
}) => {
  // Vanuit de week naar het budgetoverzicht.
  await page.goto("/planner");
  const week = page.getByRole("region", { name: "Budget deze week" });
  await expect(week).toContainText("Geschatte kost: €");
  await week.getByRole("link", { name: "Budgetoverzicht en goedkope recepten" }).click();
  await expect(page).toHaveURL(/\/budget/);

  const cijfers = page.getByTestId("budget-cijfers");
  await expect(cijfers).toContainText("Geschatte kost van je menu");
  await expect(cijfers).toContainText("Werkelijk uitgegeven");
  await expect(cijfers).toContainText("Nog niet ingevuld");
  // Elk bedrag heeft een label; met richtprijzen is het nooit "Winkelprijs".
  await expect(cijfers.locator("[data-prijslabel]").first()).toBeVisible();
  await expect(page.getByText(/Winkelprijs van/)).toHaveCount(0);
  await page.getByRole("button", { name: "Waar komt deze prijs vandaan?" }).first().click();
  await expect(
    page.getByRole("button", { name: "Waar komt deze prijs vandaan?" }).first(),
  ).toHaveAttribute("aria-expanded", "true");
  expect(await axeErnstig(page)).toEqual([]);

  // Wat je echt uitgaf: vergevingsgezind formulier, met ongedaan maken.
  const veld = page.getByLabel("Uitgegeven deze week (in euro)");
  await veld.fill("veel");
  await page.getByRole("button", { name: "Bewaar wat ik uitgaf" }).click();
  await expect(page.getByRole("alert")).toContainText("Typ een bedrag in euro");
  await veld.fill("54,20");
  await page.getByRole("button", { name: "Bewaar wat ik uitgaf" }).click();
  await expect(cijfers).toContainText("€ 54,20");
  await expect(cijfers).toContainText("Over (volgens je kassabon)");
  await page.reload();
  await expect(page.getByTestId("budget-cijfers")).toContainText("€ 54,20");

  // Prijsbron kiezen: testwinkel is duidelijk verzonnen, eigen prijzen tellen als "bevestigd".
  await page.getByLabel("Met welke prijzen rekent Foodlo?").selectOption("test");
  await expect(cijfers).toContainText("Testprijs (verzonnen)");
  // Vorige weken zijn richtprijzen: geen vergelijking met verzonnen testprijzen.
  await expect(cijfers).not.toContainText("Tegenover vorige week");
  await page.getByLabel("Met welke prijzen rekent Foodlo?").selectOption("eigen");
  await expect(page.getByTestId("budget-cijfers")).toContainText(
    "Waarvan met jouw of winkelprijzen",
  );

  // Goedkope recepten met filter (knoppen met aria-pressed), prijs per persoon met label.
  const recepten = page.getByTestId("goedkope-recepten");
  await expect(recepten.locator("li").first()).toBeVisible();
  await expect(recepten.locator("li").first()).toContainText("p.p.");
  await expect(recepten.locator("li").first().locator("[data-prijslabel]")).toBeVisible();
  const veggie = page.getByRole("group", { name: "Filter" }).getByRole("button", {
    name: "Vegetarisch",
  });
  await veggie.click();
  await expect(veggie).toHaveAttribute("aria-pressed", "true");
  const inHuis = page.getByRole("group", { name: "Filter" }).getByRole("button", {
    name: "Met wat in huis is",
  });
  await inHuis.click();
  await expect(
    page.getByText("Je houdt je voorraad niet bij, dus Foodlo weet niet wat in huis is."),
  ).toBeVisible();
  expect(await heeftHorizontaleScroll(page)).toBe(false);
  expect(await axeErnstig(page)).toEqual([]);
});

test("budget met het toetsenbord en met Extra duidelijk + tekst 200 %", async ({ page }) => {
  await grootDuidelijk(page);
  await page.goto("/budget");
  await expect(page.getByTestId("budget-cijfers")).toBeVisible();
  // Alleen met het toetsenbord een uitgave invullen.
  await page.getByLabel("Uitgegeven deze week (in euro)").focus();
  await page.keyboard.type("31,5");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("budget-cijfers")).toContainText("€ 31,50");
  expect(await inhoudTeBreed(page)).toEqual([]);
  // De melding "Ongedaan maken" schuift nog in (CSS-overgang): halfdoorzichtig gemeten geeft
  // vals contrastalarm. Eerst laten uitlopen.
  await expect(page.getByRole("button", { name: "Ongedaan maken" })).toBeVisible();
  await page.waitForTimeout(800);
  expect(await axeErnstig(page)).toEqual([]);
});
