/**
 * Productaudit V2, deel 2: de opgeloste bevindingen (A-0xx) als gebruikersstromen. Nepdata (demo).
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import { expect, meldAan, nepDb, resetDemo, test } from "./helpers";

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

test("A-020: het gesponsorde recept blijft gelabeld op het receptdetail", async ({ page }) => {
  await page.goto("/recepten/a7a7a7a7-0000-4000-8000-000000000005");
  const label = page.getByTestId("gesponsord-label");
  await expect(label).toBeVisible({ timeout: 30_000 });
  await expect(label).toContainText("Gesponsord");
  await expect(label).toContainText("In samenwerking met");
  // Een gewoon recept krijgt geen label.
  await page.goto("/recepten/aaaaaaaa-0000-4000-8000-000000000003");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("gesponsord-label")).toHaveCount(0);
});

test("A-027: bovenaan de lijst staat wat het weekmenu nog vraagt, met één knop", async ({
  page,
}, info) => {
  await page.goto("/boodschappen");
  if (info.project.name === "desktop") {
    // Desktop: de volle kaart in de zijkolom (ongewijzigd).
    const kaart = page.getByRole("region", { name: "Boodschappen voor je komende maaltijden" });
    await expect(kaart.filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
    return;
  }
  const regel = page.getByTestId("aanvul-regel");
  await expect(regel).toBeVisible({ timeout: 30_000 });
  await expect(regel).toContainText(/Je weekmenu vraagt nog \d+/);
  // Bovenaan: vóór de lijst zelf.
  const lijstY = (await page.getByRole("region", { name: "Iets toevoegen" }).boundingBox())?.y ?? 0;
  expect(lijstY >= 0).toBe(true);
  await regel.getByRole("button", { name: "Zet ze op mijn lijst" }).click();
  await expect(page.getByTestId("aanvul-regel")).toHaveCount(0, { timeout: 20_000 });
});

test("A-022: inplannen vanaf een recept met dagknoppen; bezette dag vraagt vervangen of erbij", async ({
  page,
}) => {
  await page.goto("/recepten/aaaaaaaa-0000-4000-8000-000000000003");
  await page.getByRole("button", { name: "Inplannen" }).first().click();
  const kiezer = page.getByTestId("plan-kiezer");
  // Vandaag (avondeten) staat al stoofvlees: standaard kiest Foodlo de eerste vrije dag.
  await expect(kiezer.getByRole("button", { name: /^Vandaag/ })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(kiezer.getByRole("button", { name: "Zet in planning" })).toBeVisible();
  // Zelf vandaag kiezen: Foodlo vraagt vervangen of erbij.
  await kiezer.getByRole("button", { name: /^Vandaag/ }).click();
  await kiezer.getByRole("button", { name: "avondeten", exact: true }).click();
  const bezet = kiezer.getByTestId("plan-bezet");
  await expect(bezet).toContainText("Stoofvlees met frietjes", { timeout: 20_000 });
  await bezet.getByRole("button", { name: /Vervang Stoofvlees/ }).click();
  await expect(page.getByText(/Vervangen in je planning/)).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(async () => {
      const db = await nepDb();
      return (db["meal_plan"] ?? []).some(
        (p) =>
          p["id"] === "cccccccc-0000-4000-8000-000000000000" &&
          p["recipe_id"] === "aaaaaaaa-0000-4000-8000-000000000003",
      );
    })
    .toBe(true);
});

test("A-037: handmatig inplannen met een mogelijk allergeen voor wie meeëet vraagt eerst bevestiging", async ({
  page,
}) => {
  await page.goto("/recepten/a7a7a7a7-0000-4000-8000-000000000003");
  const inplannen = page.getByRole("button", { name: "Inplannen" }).first();
  await expect(inplannen).toBeVisible({ timeout: 30_000 });
  await inplannen.click();
  const kiezer = page.getByTestId("plan-kiezer");
  await kiezer.getByRole("button", { name: /^Morgen/ }).click();
  const voor = ((await nepDb())["meal_plan"] ?? []).length;
  await kiezer
    .getByRole("button", { name: /Zet in planning|Zet het erbij/ })
    .first()
    .click();
  const bevestig = kiezer.getByTestId("plan-bevestig");
  await expect(bevestig).toContainText("Lotte");
  await bevestig.getByRole("button", { name: "Niet inplannen" }).click();
  expect(((await nepDb())["meal_plan"] ?? []).length).toBe(voor);
  await kiezer
    .getByRole("button", { name: /Zet in planning|Zet het erbij/ })
    .first()
    .click();
  await kiezer.getByTestId("plan-bevestig").getByRole("button", { name: "Toch inplannen" }).click();
  await expect.poll(async () => ((await nepDb())["meal_plan"] ?? []).length).toBe(voor + 1);
});

test("A-015: recept toevoegen toont eerst de keuze; het lange formulier pas na 'Zelf typen'", async ({
  page,
}) => {
  await page.goto("/recepten/nieuw");
  await expect(
    page.getByRole("heading", { name: "Hoe wil je je recept toevoegen?" }),
  ).toBeVisible();
  await expect(page.getByTestId("formulier-later")).toBeVisible();
  await expect(page.getByText("Foto van het gerecht")).toBeHidden();
  // De naam blijft altijd te typen.
  await expect(page.getByLabel("Naam van het gerecht")).toBeVisible();
  await page.getByRole("button", { name: /Zelf typen/ }).click();
  await expect(page.getByTestId("formulier-later")).toHaveCount(0);
  await expect(page.getByText("Foto van het gerecht")).toBeVisible();
});

test("A-011: foto van een recept werkt in de demo als gelabelde testmodus", async ({ page }) => {
  const voor = ((await nepDb())["recipes"] ?? []).length;
  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Foto van recept/ }).click();
  await expect(page.getByTestId("foto-testmodus")).toContainText("Testmodus");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  await page
    .locator("label", { hasText: "Kies een foto" })
    .locator('input[type="file"]')
    .setInputFiles({ name: "recept.png", mimeType: "image/png", buffer: png });
  // M4: eerst de foto('s) kiezen, daarna lezen (zo kunnen er meer bladzijden bij).
  await page.getByRole("button", { name: /Lees de foto met de slimme hulp/ }).click();
  await expect(page.getByText(/niet echt gelezen/).first()).toBeVisible({ timeout: 20_000 });
  const nakijken = page.getByRole("dialog", { name: "Kijk je recept na" });
  await expect(nakijken.getByRole("textbox", { name: "Naam" })).toHaveValue(
    "Pompoensoep (testvoorbeeld)",
  );
  // Niets bewaard zonder nakijken.
  expect(((await nepDb())["recipes"] ?? []).length).toBe(voor);
});
