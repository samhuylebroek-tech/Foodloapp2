import type { Page } from "@playwright/test";
import { expect, meldAan, resetDemo, test, zetKlok } from "./helpers";
import { alleenDeze, naarSamenstellen, RECEPTEN, ZONDAG } from "./planner-scenario";

test.skip(!process.env["AUDIT_NA"], "alleen handmatig");
test.describe.configure({ timeout: 300_000 });
const MAP = "docs/foodlo/audit-schermen";
async function foto(page: Page, naam: string, vol = true, wacht = true) {
  if (wacht) {
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    await page.waitForTimeout(1200);
  }
  await page.screenshot({
    path: `${MAP}/${naam}-na.jpg`,
    fullPage: vol,
    type: "jpeg",
    quality: 70,
    scale: "css",
    style: 'nav[aria-label="Snelmenu"]{position:static!important}',
  });
}

test("na-schermen demo", async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 17);
  await page.goto("/inspiratie/eeeeeeee-0000-4000-8000-000000000014");
  await expect(page.getByTestId("ontdek-controle")).toBeVisible();
  await foto(page, "A-019");
  await page.goto("/planner");
  await foto(page, "A-005", false);
  await page.goto("/boodschappen");
  await foto(page, "A-027", false);
  await page.goto(`/assistent?vraag=${encodeURIComponent("Wat eten we vandaag?")}`);
  await expect(page.getByText("Op het menu vandaag")).toBeVisible();
  await foto(page, "A-032");
  await page.goto(`/assistent?vraag=${encodeURIComponent("Past stoofvlees voor Gust?")}`);
  await expect(page.locator("[data-voorstel]").last()).toContainText("Gust", { timeout: 30_000 });
  await foto(page, "A-033");
  await page.goto("/recepten/a7a7a7a7-0000-4000-8000-000000000005");
  await expect(page.getByTestId("gesponsord-label")).toBeVisible();
  await foto(page, "A-020", false);
  await page.goto("/recepten/aaaaaaaa-0000-4000-8000-000000000003");
  await page.getByRole("button", { name: "Inplannen" }).first().click();
  await page.getByTestId("plan-kiezer").scrollIntoViewIfNeeded();
  await foto(page, "A-022");
  await page.goto("/recepten/nieuw");
  await foto(page, "A-015");
});

test("na-schermen planner", async ({ page }) => {
  await resetDemo();
  await alleenDeze([RECEPTEN[0]!, RECEPTEN[1]!, RECEPTEN[3]!]);
  await page.clock.setFixedTime(ZONDAG);
  await meldAan(page);
  await naarSamenstellen(page);
  await page.getByRole("button", { name: /^Stel mijn menu samen/ }).click();
  await expect(page.getByTestId("lege-dagen")).toBeVisible({ timeout: 30_000 });
  await foto(page, "A-003", true, false);
});

test("na-schermen eerste keer", async ({ page }) => {
  await resetDemo();
  await page.goto("/aanmelden");
  await foto(page, "A-041", false);
  await page.getByRole("button", { name: /Nog geen account/ }).click();
  await page.getByLabel("Voornaam").fill("Rita");
  await page.getByLabel("Achternaam").fill("Peeters");
  await page.getByLabel("E-mailadres").fill(`rita.${Date.now()}@voorbeeld.test`);
  await page.getByLabel("Wachtwoord", { exact: true }).fill("geheimpje12");
  await page.getByRole("button", { name: "Account maken" }).click();
  await expect(page.getByText("Account aangemaakt")).toBeVisible();
  // M1: een nieuw account begint met de welkomstappen; voor deze foto slaan we ze over.
  await expect(page).toHaveURL(/\/welkom/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Overslaan" }).click();
  await expect(page).not.toHaveURL(/\/welkom/);
  await page.goto("/gerechten");
  await expect(page.getByRole("heading", { name: "Je kookboek is nog leeg" })).toBeVisible();
  await foto(page, "A-040");
});
