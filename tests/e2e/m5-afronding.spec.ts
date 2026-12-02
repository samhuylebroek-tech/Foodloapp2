/**
 * M5 — audit-ID's afgerond in app-code (alleen nep-databank, verzonnen gegevens).
 * A-042 één terugknop met bestemming · A-021/A-043 pijl zonder afgekapte tekst bij heel grote tekst
 * · A-030 voorraad niet bijhouden · A-028 keukenmaat op de lijst · A-007 "Oplossen" op de weekkaart
 * · A-050 Gezin bij grote tekst · A-023 "Snij het vlees" toont het rundvlees · A-045 demodata.
 */
import { expect, meldAan, nepDb, resetDemo, test, zetKlok } from "./helpers";

const STOOF = "aaaaaaaa-0000-4000-8000-000000000001";

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 14);
});

test("A-042: één terugknop in de kop met een duidelijke bestemming", async ({ page, extern }) => {
  await page.goto("/week-samenstellen");
  await expect(page.getByRole("heading", { name: "Stel je week samen" })).toBeVisible();
  const terug = page.getByRole("button", { name: "Terug naar Week" });
  await expect(terug).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Terug naar Week" })).toHaveCount(0);
  await terug.click();
  await expect(page).toHaveURL(/\/planner/);

  // Vraag Foodlo vanaf de lijst: de kop gaat terug naar de lijst, ook na herladen.
  await page.goto("/assistent?van=lijst");
  await page.reload();
  await page.getByRole("button", { name: "Terug naar je lijst" }).click();
  await expect(page).toHaveURL(/\/boodschappen/);

  await page.goto("/mijn-keuken");
  await expect(page.getByRole("link", { name: "Terug naar Instellingen" })).toHaveCount(0);
  await page.getByRole("button", { name: "Terug naar Instellingen" }).click();
  await expect(page).toHaveURL(/\/instellingen$/);
  expect(extern).toEqual([]);
});

test("A-021/A-043: bij heel grote tekst alleen de pijl, met naam voor schermlezers", async ({
  page,
}) => {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.style.fontSize = "200%";
    });
  });
  await page.goto(`/recepten/${STOOF}`);
  await expect(page.getByRole("heading", { name: "Stoofvlees met frietjes" })).toBeVisible();
  const terug = page.getByRole("button", { name: "Terug", exact: true });
  await expect(terug).toBeVisible();
  // Geen afgekapte "Ter…": het woord zit verborgen (sr-only), de pijl is zichtbaar.
  await expect(terug.locator("span.sr-only")).toHaveText("Terug");
});

test("A-030: voorraad niet bijhouden → 'genoteerd', nooit 'in huis'", async ({ page }) => {
  await page.goto("/voorraad");
  const koken = page.locator('section[aria-labelledby="koken-titel"]');
  await expect(koken).toContainText("Op basis van wat je hier noteerde");
  await expect(koken).not.toContainText("Je hebt alles in huis");
  await expect(koken).not.toContainText(/Je hebt \d+ van de/);
});

test("A-028: '2 el boter' staat op de lijst met 'Heb je meestal al'", async ({ page }) => {
  await page.goto("/boodschappen");
  // Eerst de lijst geladen (anders kan het toevoegen racen met het eerste laden).
  await expect(page.getByRole("checkbox", { name: "melk als gekocht aanvinken" })).toBeVisible();
  const veld = page.getByRole("textbox", { name: "Iets toevoegen" });
  await veld.fill("2 el boter");
  await veld.press("Enter");
  await expect
    .poll(async () => ((await nepDb()).shopping_items ?? []).some((i) => i["name"] === "boter"))
    .toBe(true);
  const rij = page
    .getByRole("listitem")
    .filter({ hasText: /^.*boter/ })
    .first();
  await expect(rij.getByTestId("heb-je-meestal")).toHaveText(
    "Heb je meestal al in huis — kijk even na",
  );
  // Een gewone aankoop krijgt het niet.
  const melk = page.getByRole("listitem").filter({ hasText: "melk" }).first();
  await expect(melk.getByTestId("heb-je-meestal")).toHaveCount(0);
});

test("A-007: weekkaart toont één knop 'Oplossen'; de keuzes pas daarna", async ({ page }) => {
  // De dagkaart met acties is de telefoonweergave (desktop toont het weekraster met labels).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/planner");
  const kaart = page.getByTestId("maaltijd-veiligheid").first();
  await expect(kaart).toContainText("Niet geschikt voor Gust");
  await expect(kaart.getByRole("button", { name: "Ander gerecht kiezen" })).toHaveCount(0);
  await kaart.getByRole("button", { name: /^Oplossen/ }).click();
  await expect(kaart.getByRole("button", { name: "Ander gerecht kiezen" })).toBeVisible();
  await expect(kaart.getByRole("button", { name: "Gust eet niet mee" })).toBeVisible();
});

test("A-050: Gezin bij 200 % — namen niet letter per letter", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.style.fontSize = "200%";
    });
  });
  await page.goto("/gezin");
  const link = page.getByRole("link", { name: /Bekijk hun gerechten/ }).first();
  await expect(link).toBeVisible();
  const tekst = link.getByText("Bekijk hun gerechten");
  const b = await tekst.boundingBox();
  // Letter per letter was ± 20 px breed; nu krijgt de tekst minstens de halve schermbreedte.
  expect(b?.width ?? 0).toBeGreaterThan(150);
});

test("A-023 + A-045: kookstand toont het vlees bij 'Snij het vlees'; frietjes staan erbij", async ({
  page,
}) => {
  await page.goto(`/recepten/${STOOF}`);
  await expect(page.getByText("frietaardappelen").first()).toBeVisible();
  await page.getByRole("button", { name: "Start koken" }).first().click();
  await page.getByRole("button", { name: "Begin met koken" }).click();
  await expect(page.getByText("Snij het vlees in blokjes en dep het droog.")).toBeVisible();
  await expect(page.getByText("Voor deze stap heb je niets nieuws nodig.")).toHaveCount(0);
  await expect(page.getByText(/rundvlees \(stoofvlees\)/).first()).toBeVisible();
});
