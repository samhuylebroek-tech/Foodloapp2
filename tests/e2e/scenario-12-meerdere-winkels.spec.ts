/**
 * M10-C scenario 12 (DEEL 4F/4G) — meerdere winkels en de mandjeflow, met nepgegevens:
 * - /vergelijken: dezelfde lijst op verschillende manieren (goedkoopste winkel, voorkeur, alles bij
 *   één winkel, per product, per afdeling), met levering "onbekend" als je die niet invulde;
 * - /mandje: een testmandje blijft TEST, de Jumbo-link waarschuwt voor de Nederlandse webshop,
 *   en "Bevestigd"/"besteld" verschijnt nergens (BEVESTIGING_MOGELIJK = false in deze build).
 * Er vertrekt geen verkeer naar een winkel: de webwinkel-link wordt nooit echt geopend.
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

async function nooitBevestigd(page: Page) {
  const tekst = await page.locator("main").innerText();
  expect(tekst).not.toMatch(/\bbevestigd\b/i);
  expect(tekst.replace(/niets besteld/gi, "")).not.toMatch(/\bbesteld\b|geplaatst/i);
}

test("meerdere winkels: aanpakken naast elkaar, eerlijk over levering en ontbrekende prijzen", async ({
  page,
}) => {
  await page.goto("/vergelijken");
  const s = page.getByTestId("winkel-strategieen");
  await expect(s).toBeVisible({ timeout: 30_000 });
  // Demo: Colruyt is (eerlijk) het goedkoopst voor Colruyt + Delhaize.
  await expect(s.locator('[data-strategie="goedkoopste"]')).toContainText("Colruyt");
  await expect(s.locator('[data-strategie="verdeeld"]')).toContainText(
    "Per product de goedkoopste winkel",
  );
  await expect(s.locator('[data-strategie="per-afdeling"]')).toBeVisible();
  // Geen leveringskosten ingevuld → "onbekend", nooit € 0 verzonnen.
  await expect(s).toContainText("levering onbekend");
  await expect(s).not.toContainText("geen leveringskosten");
  // Elke aanpak heeft een bedrag.
  for (const li of await s.locator("li[data-strategie]").all())
    await expect(li).toContainText(/€\s\d+,\d\d/);
  expect(await axeErnstig(page)).toEqual([]);
  expect(await heeftHorizontaleScroll(page)).toBe(false);

  // Albert Heijn erbij: te weinig gemeenschappelijke prijzen → geen "goedkoopste winkel".
  await page
    .getByRole("group", { name: "Welke winkels vergelijk je?" })
    .getByRole("button", { name: "Albert Heijn" })
    .click();
  await expect(page.getByTestId("te-weinig")).toBeVisible();
  await expect(s.locator('[data-strategie="goedkoopste"]')).toHaveCount(0);
});

test("mandjeflow: testmandje blijft TEST, Jumbo waarschuwt voor de Nederlandse webshop", async ({
  page,
}) => {
  await page.goto("/mandje");
  await expect(page.getByText("Testmodus: nog niet te koop.")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
  await expect(page.getByTestId("mandje-status")).toContainText("Testmandje: niets besteld");
  await expect(page.getByText(/kenmerk TEST-\d{6}/)).toBeVisible();
  await nooitBevestigd(page);

  const overdragen = page.getByTestId("overdragen");
  await overdragen.getByLabel("Bij welke winkel bestel je?").selectOption({ label: "Delhaize" });
  await expect(page.getByTestId("webwinkel-waarschuwing")).toHaveCount(0);
  await overdragen.getByLabel("Bij welke winkel bestel je?").selectOption({ label: "Jumbo" });
  const waarschuwing = page.getByTestId("webwinkel-waarschuwing");
  await expect(waarschuwing).toBeVisible();
  await expect(waarschuwing).toContainText(/Nederland/);
  await expect(overdragen.getByRole("link", { name: /Jumbo/ }).first()).toHaveAttribute(
    "href",
    /^https:\/\/www\.jumbo\.com/,
  );
  await nooitBevestigd(page);
  expect(await axeErnstig(page)).toEqual([]);
});

test("meerdere winkels en Jumbo-waarschuwing in 'Extra duidelijk' + tekst 200 %", async ({
  page,
}) => {
  await grootDuidelijk(page);
  await page.goto("/vergelijken");
  await expect(page.getByTestId("winkel-strategieen")).toBeVisible({ timeout: 30_000 });
  expect(await inhoudTeBreed(page)).toEqual([]);
  expect(await axeErnstig(page)).toEqual([]);
  await page.goto("/mandje");
  await page.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
  await expect(page.getByTestId("mandje-status")).toContainText("Testmandje: niets besteld");
  await page
    .getByTestId("overdragen")
    .getByLabel("Bij welke winkel bestel je?")
    .selectOption({ label: "Jumbo" });
  await expect(page.getByTestId("webwinkel-waarschuwing")).toBeVisible();
  expect(await inhoudTeBreed(page)).toEqual([]);
  expect(await axeErnstig(page)).toEqual([]);
});
