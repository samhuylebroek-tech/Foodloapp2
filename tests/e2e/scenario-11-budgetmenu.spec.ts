/**
 * M10-C scenario 11 (DEEL 4D/4E/4G) — "Menu binnen mijn budget" op /budget, met nepgegevens:
 * - vergevingsgezind formulier (foute invoer → duidelijke melding);
 * - budget per week/dag/persoon wordt omgerekend; elk bedrag draagt een prijslabel;
 * - te krap budget → Foodlo zegt eerlijk dat het niet lukt (geen verzonnen menu "binnen budget");
 * - testwinkel → "Testprijs (verzonnen)", nooit "Winkelprijs";
 * - eigen prijzen → hetzelfde menu per winkel, winnaar alleen met genoeg eigen prijzen;
 * - toegankelijkheid: axe, doelen ≥ 44 px, geen horizontale scroll, ook "Extra duidelijk" + 200 %.
 */
import type { Page } from "@playwright/test";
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

test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 14);
});

const sectie = (page: Page) => page.getByRole("region", { name: "Menu binnen mijn budget" });

/** Knoppen en velden in de sectie kleiner dan 44 px (tekstlinks in een zin zijn uitgezonderd). */
async function kleineDoelenInSectie(page: Page) {
  return sectie(page).evaluate((el) =>
    [...el.querySelectorAll<HTMLElement>("button, input, select")]
      .filter((x) => {
        const r = x.getBoundingClientRect();
        return r.width > 0 && (r.width < 44 || r.height < 44);
      })
      .map((x) => `${x.tagName} "${x.getAttribute("aria-label") ?? x.textContent ?? ""}"`),
  );
}

async function maakMenu(page: Page, bedrag: string) {
  const s = sectie(page);
  await s.getByLabel("Hoeveel wil je uitgeven?").fill(bedrag);
  await s.getByRole("button", { name: "Maak mijn menu" }).click();
}

test("budgetmenu: binnen budget, te krap, testprijzen en per winkel — eerlijk gelabeld", async ({
  page,
}) => {
  await page.goto("/budget");
  const s = sectie(page);
  await expect(s.getByRole("button", { name: "Maak mijn menu" })).toBeEnabled({ timeout: 30_000 });

  // Vergevingsgezind: geen bedrag → melding, niets berekend.
  await maakMenu(page, "veel");
  await expect(s.getByRole("alert")).toContainText("Vul een bedrag in");
  await expect(s.getByTestId("budgetmenu-resultaat")).toHaveCount(0);

  // Ruim budget, 7 avonden, 2 personen, richtprijzen.
  await maakMenu(page, "150");
  const uitleg = s.getByTestId("budgetmenu-uitleg");
  await expect(uitleg).toHaveAttribute("data-haalbaar", "ja");
  await expect(uitleg).toContainText("Past binnen je budget");
  const lijst = s.getByTestId("budgetmenu-lijst");
  await expect(lijst.locator("li")).toHaveCount(7);
  // Elk gerecht heeft een prijslabel; richtprijzen zijn nooit een "Winkelprijs".
  await expect(lijst.locator("li").first().locator("[data-prijslabel]")).toBeVisible();
  await expect(s.getByText(/Winkelprijs van/)).toHaveCount(0);
  await expect(s.getByTestId("budgetmenu-uitsplitsing")).toContainText("Per persoon per avond");
  expect(await axeErnstig(page)).toEqual([]);
  expect(await kleineDoelenInSectie(page)).toEqual([]);

  // Per dag: 5 € per avond × 3 avonden = 15 € per week; per persoon wordt × personen.
  await s.getByRole("button", { name: "per dag" }).click();
  await expect(s.getByRole("button", { name: "per dag" })).toHaveAttribute("aria-pressed", "true");
  await s.getByRole("button", { name: "3 avonden" }).click();
  await maakMenu(page, "5");
  await expect(s.getByTestId("budgetmenu-uitsplitsing")).toContainText(
    /Budget per week\s*€\s15,00/,
  );
  await expect(lijst.locator("li")).toHaveCount(3);

  // Te krap: 1 € per week voor 7 avonden → eerlijk "Lukt niet", met hoeveel te veel.
  await s.getByRole("button", { name: "per week", exact: true }).click();
  await s.getByRole("button", { name: "7 avonden" }).click();
  await maakMenu(page, "1");
  await expect(uitleg).toHaveAttribute("data-haalbaar", "nee");
  await expect(uitleg).toContainText("Lukt niet binnen");
  await expect(uitleg).toContainText("te veel");

  // Testwinkel: verzonnen prijzen zijn zo gelabeld.
  await page.getByLabel("Met welke prijzen rekent Foodlo?").selectOption("test");
  await maakMenu(page, "150");
  await expect(lijst).toContainText("Testprijs (verzonnen)");
  await expect(s.getByTestId("budgetmenu-winkels")).toHaveCount(0);

  // Eigen prijzen: hetzelfde menu per winkel (demo: Colruyt, Delhaize, Albert Heijn).
  await page.getByLabel("Met welke prijzen rekent Foodlo?").selectOption("eigen");
  await maakMenu(page, "150");
  const winkels = s.getByTestId("budgetmenu-winkels");
  await expect(winkels).toContainText("Colruyt");
  await expect(winkels).toContainText("% met jouw prijzen van deze winkel");
  // Een winnaar alleen met genoeg eigen prijzen; anders zegt Foodlo waarom niet.
  const reden = await s.getByTestId("budgetmenu-winkel-reden").innerText();
  expect(reden).toMatch(/het goedkoopst voor dit menu|geen winnaar/);
  if (/geen winnaar/.test(reden)) await expect(winkels).not.toContainText("goedkoopst");
  expect(await axeErnstig(page)).toEqual([]);
  expect(await heeftHorizontaleScroll(page)).toBe(false);
});

test("budgetmenu: met het toetsenbord en in 'Extra duidelijk' + tekst 200 %", async ({ page }) => {
  await grootDuidelijk(page);
  await page.goto("/budget");
  const s = sectie(page);
  await expect(s.getByRole("button", { name: "Maak mijn menu" })).toBeEnabled({ timeout: 30_000 });
  await s.getByLabel("Hoeveel wil je uitgeven?").fill("80");
  await s.getByLabel("Hoeveel wil je uitgeven?").press("Enter");
  await expect(s.getByTestId("budgetmenu-uitleg")).toBeVisible();
  await s.getByRole("button", { name: "Eén persoon meer" }).focus();
  await page.keyboard.press("Enter");
  await expect(s.getByTestId("budgetmenu-personen")).toHaveText("3 personen");
  expect(await heeftHorizontaleScroll(page)).toBe(false);
  expect(await inhoudTeBreed(page)).toEqual([]);
  expect(await axeErnstig(page)).toEqual([]);
});
