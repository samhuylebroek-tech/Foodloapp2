/**
 * Productaudit V2, deel 2: de opgeloste bevindingen (A-0xx) als gebruikersstromen. Nepdata (demo).
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import { expect, meldAan, resetDemo, test } from "./helpers";

const PESTO_IDEE = "/inspiratie/eeeeeeee-0000-4000-8000-000000000014";

test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
});

test("A-019: Ontdek-detail met pesto waarschuwt voor Lotte (notenallergie), zoals het receptdetail", async ({
  page,
}) => {
  await page.goto(PESTO_IDEE);
  await expect(page.getByRole("heading", { name: /Pasta met pesto/ })).toBeVisible();
  const controle = page.getByTestId("ontdek-controle");
  const melding = controle.getByTestId("eters-oordeel");
  await expect(melding).toBeVisible({ timeout: 20_000 });
  await expect(melding).toHaveAttribute("data-niveau", "hard");
  await expect(melding).toContainText("Niet geschikt voor");
  await expect(melding).toContainText("Lotte");
  // Gust (vegetarisch) mag dit gerecht wel: hij staat niet in de waarschuwing.
  await expect(melding).not.toContainText("Gust");
});

test("A-019: eigen notenallergie op Ontdek-detail noemt pesto 'kan noten bevatten'", async ({
  page,
}) => {
  await page.addInitScript(
    ([id]) =>
      window.localStorage.setItem(
        `foodlo:kennismaking:${id}`,
        JSON.stringify({ allergieen: ["noten"] }),
      ),
    [DEMO_USER_ID] as const,
  );
  await page.goto(PESTO_IDEE);
  const waarschuwing = page.getByRole("note", { name: "Allergieën" });
  await expect(waarschuwing).toContainText("Let op: mogelijk allergenen");
  await expect(waarschuwing).toContainText("pesto (kan noten bevatten)");
});

test("A-032: 'Wat eten we vandaag?' toont het geplande gerecht, verandert niets", async ({
  page,
}) => {
  await page.goto(`/assistent?vraag=${encodeURIComponent("Wat eten we vandaag?")}`);
  const kaart = page.locator("[data-voorstel]").last();
  await expect(kaart.getByRole("heading", { name: "Op het menu vandaag" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(kaart.getByRole("link", { name: /Stoofvlees met frietjes/ })).toBeVisible();
  await expect(kaart.getByRole("button", { name: "Doe maar" })).toHaveCount(0);
  await expect(kaart.getByText("Griekse salade")).toHaveCount(0);
});

test("A-033: 'Past stoofvlees voor Gust?' en 'maak … vegetarisch' krijgen een antwoord", async ({
  page,
}) => {
  await page.goto(`/assistent?vraag=${encodeURIComponent("Past stoofvlees voor Gust?")}`);
  const kaart = page.locator("[data-voorstel]").last();
  await expect(kaart).toContainText("niet geschikt voor Gust", { timeout: 30_000 });
  await expect(page.getByText("Dat begrijp ik (nog) niet.")).toHaveCount(0);

  await page.goto(`/assistent?vraag=${encodeURIComponent("Hoe lang moet een ei koken?")}`);
  await expect(page.locator("[data-voorstel]").last()).toContainText("minuten", {
    timeout: 30_000,
  });

  await page.goto(
    `/assistent?vraag=${encodeURIComponent("Maak de spaghetti bolognese vegetarisch")}`,
  );
  const aanpas = page.locator("[data-voorstel]").last();
  await aanpas.getByRole("link", { name: /Spaghetti bolognese/ }).click();
  await expect(page).toHaveURL(/aanpassen=vegetarisch/);
  // Het recept opent meteen "Pas aan" met het voorstel; er is nog niets veranderd.
  const venster = page.getByRole("dialog");
  await expect(venster).toContainText("Er is nog niets veranderd", { timeout: 20_000 });
  await expect(venster).toContainText("rundergehakt");
  await expect(venster.getByRole("button", { name: "Bewaar als kopie" })).toBeVisible();
});
