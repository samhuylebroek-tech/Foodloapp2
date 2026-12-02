/**
 * Productaudit V2, deel 2 — de eerste keer (A-039, A-040): account maken in de demo en een
 * leeg kookboek dat zegt hoe je begint. Niet aangemeld vooraf. Nepdata.
 */
import { expect, resetDemo, test } from "./helpers";

test.describe.configure({ timeout: 120_000 });

test.beforeEach(async () => {
  await resetDemo();
});

test.describe("eerste keer en lege dagen", () => {
  test("A-039 + A-040: account maken lukt in de demo; leeg kookboek zegt hoe je begint", async ({
    page,
  }) => {
    await page.goto("/aanmelden");
    await expect(page.getByRole("button", { name: "Aanmelden", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: /Nog geen account/ }).click();
    await page.getByLabel("Voornaam").fill("Rita");
    await page.getByLabel("Achternaam").fill("Peeters");
    await page.getByLabel("E-mailadres").fill(`rita.${Date.now()}@voorbeeld.test`);
    await page.getByLabel("Wachtwoord", { exact: true }).fill("geheimpje12");
    await page.getByRole("button", { name: "Account maken" }).click();
    await expect(page.getByText("Account aangemaakt")).toBeVisible({ timeout: 20_000 });
    await expect(page).not.toHaveURL(/\/aanmelden/);
    await expect(page.getByText(/minstens 6 tekens/)).toHaveCount(0);
    // M1: een nieuw account begint met de welkomstappen; hier slaan we ze over.
    await expect(page).toHaveURL(/\/welkom/, { timeout: 30_000 });
    await page.getByRole("button", { name: "Overslaan" }).click();
    await expect(page).not.toHaveURL(/\/welkom/);

    await page.goto("/gerechten");
    const leeg = page.getByTestId("leeg-kookboek");
    await expect(page.getByRole("heading", { name: "Je kookboek is nog leeg" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText("Geen recepten gevonden")).toHaveCount(0);
    await expect(leeg.getByRole("link", { name: /Kies ideeën uit Ontdek/ })).toHaveAttribute(
      "href",
      "/inspiratie",
    );
    await expect(leeg.getByRole("link", { name: /Plak een link of tekst/ })).toBeVisible();

    // A-001 (M1): met een leeg kookboek vult de Foodlo-keuken de week aan. Zet je dat uit, dan
    // zegt het scherm hoe je begint, met één knop om het weer aan te zetten.
    await page.goto("/week-samenstellen");
    const schakelaar = page.getByRole("switch", { name: /Vul aan met nieuwe recepten/ });
    await expect(schakelaar).toHaveAttribute("aria-checked", "true", { timeout: 30_000 });
    await schakelaar.click();
    await expect(page.getByRole("heading", { name: "Je kookboek is nog leeg" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByTestId("leeg-kookboek-week").getByRole("link", { name: "Kies ideeën uit Ontdek" }),
    ).toBeVisible();
    await page
      .getByTestId("leeg-kookboek-week")
      .getByRole("button", { name: "Vul aan uit de Foodlo-keuken" })
      .click();
    await expect(schakelaar).toHaveAttribute("aria-checked", "true");
  });
});
