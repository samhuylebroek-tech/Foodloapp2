/**
 * M9-G acceptatiescenario 1 — een volledig nieuwe gebruiker, van A tot Z, in de echte schermen
 * (nep-Supabase, verzonnen gegevens):
 * registreren → kennismaking ("Je eerste week": notenallergie, 30 minuten) → eerste eigen recept
 * (tekst plakken, nakijken, bewaren) → weekmenu (7 dagen, allergieveilig) → lijst automatisch →
 * winkelen (afvinken, ook na herladen) → koken (kookstand) → beoordelen.
 *
 * Niet emuleerbaar (status G): een echte e-mailbevestiging (de nep-databank bevestigt meteen) en
 * een echte winkel. De uitgebreide varianten (vervangen, ongedaan maken, gezinslid met dieet)
 * staan in nieuwe-gebruiker-volledig.spec.ts.
 */
import type { Page } from "@playwright/test";
import { allergenenIn } from "../../src/lib/allergenen";
import { axeErnstig, expect, heeftHorizontaleScroll, nepDb, resetNep, test } from "./helpers";

test.describe.configure({ timeout: 240_000 });

const volgende = (page: Page) => page.getByRole("button", { name: "Volgende" }).click();

test("scenario 1: registreren → kennismaking → eigen recept → weekmenu → lijst → winkelen → koken", async ({
  page,
  extern,
}) => {
  // Lege databank: een echt nieuwe gebruiker, zonder demogezin ernaast.
  await resetNep();

  // 1. Registreren.
  await page.goto("/aanmelden");
  await expect(page.getByRole("button", { name: "Aanmelden", exact: true })).toBeEnabled();
  await expect(async () => {
    await page.getByRole("button", { name: /Nog geen account/ }).click();
    await expect(page.getByLabel("Voornaam")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByLabel("Voornaam").fill("Paula");
  await page.getByLabel("Achternaam").fill("Wouters");
  const email = `paula.${Date.now()}@voorbeeld.test`;
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord", { exact: true }).fill("geheimpje12");
  await page.getByRole("button", { name: "Account maken" }).click();
  await expect(page).toHaveURL(/\/welkom/, { timeout: 30_000 });
  const paula = String(
    ((await nepDb())["__accounts"] ?? []).find((a) => a["email"] === email)?.["id"] ?? "",
  );
  expect(paula).not.toBe("");

  // 2. Kennismaking: alleen Paula, notenallergie (eigen gegevens, geen toestemming voor anderen nodig), tot 30 minuten.
  await page.getByRole("button", { name: "Klaar" }).click();
  await expect(page).toHaveURL(/\/eerste-week/, { timeout: 30_000 });
  await expect(page.getByTestId("stap")).toHaveText("Stap 1 van 5");
  await volgende(page);
  await expect(page.getByTestId("stap")).toHaveText("Stap 2 van 5");
  await page.getByRole("region", { name: "Jij" }).getByRole("button", { name: "Noten" }).click();
  // Toestemming wordt alleen gevraagd voor gegevens van andere gezinsleden.
  await expect(page.getByLabel(/Ik geef toestemming/)).toHaveCount(0);
  await volgende(page);
  await expect(page.getByTestId("stap")).toHaveText("Stap 3 van 5");
  await page.getByRole("button", { name: "Tot 30 minuten" }).click();
  await volgende(page);
  await page.getByRole("button", { name: "Nee, liever niet" }).click();
  await volgende(page);
  await expect(page.getByRole("list", { name: "Samenvatting" })).toContainText("Paula");
  await page.getByRole("button", { name: "Maak mijn eerste week" }).click();
  await expect(page).toHaveURL(/\/week-samenstellen/, { timeout: 30_000 });

  // 3. Weekmenu: 7 dagen, allemaal zonder noten en binnen 30 minuten; bewaren vult de lijst.
  await expect(page.locator("li[data-voorstel]")).toHaveCount(7, { timeout: 60_000 });
  const titels = (await page.locator("li[data-voorstel] [data-titel]").allInnerTexts()).map((t) =>
    t.trim(),
  );
  expect(new Set(titels).size).toBe(7);
  await page.getByRole("button", { name: "Bewaar dit menu" }).click();
  await expect(page.getByText(/Menu bewaard · lijst: \d+ erbij/)).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await expect
    .poll(async () => ((await nepDb()).meal_plan ?? []).filter((p) => p["user_id"] === paula))
    .toHaveLength(7);
  // Eindtoestand in de databank: elk gepland gerecht is zonder noten en binnen 30 minuten.
  {
    const db = await nepDb();
    const plan = (db.meal_plan ?? []).filter((p) => p["user_id"] === paula);
    for (const p of plan) {
      const r = (db.recipes ?? []).find((x) => x["id"] === p["recipe_id"])!;
      expect(r, `recept van ${String(p["recipe_id"])}`).toBeTruthy();
      const ingr = (db.recipe_ingredients ?? [])
        .filter((i) => i["recipe_id"] === r["id"])
        .map((i) => String(i["name"]));
      expect(ingr.length, String(r["title"])).toBeGreaterThan(0);
      expect(allergenenIn([...ingr, String(r["title"])], ["noten"]), String(r["title"])).toEqual(
        [],
      );
      const minuten = Number(r["prep_minutes"] ?? 0) + Number(r["cook_minutes"] ?? 0);
      expect(minuten, String(r["title"])).toBeLessThanOrEqual(30);
    }
  }

  // 4. Eerste eigen recept: tekst plakken → nakijken (nog niets bewaard) → bewaren.
  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Tekst plakken/ }).click();
  await page
    .getByLabel("Tekst van het recept")
    .fill(
      "Pannenkoeken van oma\n250 g bloem\n2 eieren\n500 ml melk\nMeng alles tot een glad beslag.\nBak dunne pannenkoeken in een hete pan.",
    );
  await page.getByRole("button", { name: "Recept eruit halen" }).click();
  const venster = page.getByRole("dialog", { name: "Kijk je recept na" });
  await expect(venster).toBeVisible({ timeout: 30_000 });
  expect(
    ((await nepDb()).recipes ?? []).some(
      (r) => r["user_id"] === paula && r["title"] === "Pannenkoeken van oma",
    ),
  ).toBe(false);
  await expect(venster.getByLabel("Naam")).toHaveValue("Pannenkoeken van oma");
  await venster.getByRole("button", { name: "Bewaar bij mijn recepten" }).click();
  await expect(page).toHaveURL(/\/recepten\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Pannenkoeken van oma" })).toBeVisible();
  const eigen = ((await nepDb()).recipes ?? []).find(
    (r) => r["user_id"] === paula && r["title"] === "Pannenkoeken van oma",
  )!;
  expect(eigen).toBeTruthy();

  // 5. Weekmenu in de Week: de bewaarde dagen staan er.
  await page.goto("/planner");
  await expect(page.getByRole("heading", { name: "Weekmenu", level: 1 })).toBeVisible({
    timeout: 30_000,
  });
  // Het menu begint vandaag; de dagen van deze kalenderweek staan in de Week.
  const nu = new Date();
  const zondag = new Date(nu);
  zondag.setDate(nu.getDate() + ((7 - nu.getDay()) % 7));
  const tot = zondag.toLocaleDateString("sv-SE");
  const db5 = await nepDb();
  const dezeWeek = (db5.meal_plan ?? [])
    .filter((p) => p["user_id"] === paula && String(p["plan_date"]) <= tot)
    .map((p) => ({
      datum: String(p["plan_date"]),
      titel: String((db5.recipes ?? []).find((r) => r["id"] === p["recipe_id"])?.["title"]),
    }));
  expect(dezeWeek.length).toBeGreaterThan(0);
  // Telefoon: één dag met daglabels; tablet: een rij dagknoppen met het gerecht; desktop: rooster.
  const dagen = page.getByRole("tablist", { name: "Dag kiezen" });
  for (const { datum, titel } of dezeWeek) {
    if (await dagen.isVisible()) {
      const d = new Date(`${datum}T12:00:00`);
      const lang = d.toLocaleDateString("nl-BE", {
        weekday: "long",
        day: "numeric",
        month: "long",
      });
      await dagen.getByRole("tab", { name: new RegExp(lang) }).click();
    }
    await expect(
      page
        .getByRole("link", { name: new RegExp(titel) })
        // Op tabletbreedte staat de week als rij knoppen ("donderdag 10 dec <gerecht>").
        .or(page.getByRole("button", { name: new RegExp(titel) }))
        .filter({ visible: true })
        .first(),
    ).toBeVisible({ timeout: 30_000 });
  }

  // 6. Lijst: automatisch gevuld; winkelen = afvinken, blijft na herladen.
  await page.goto("/boodschappen");
  const vinkjes = page.getByRole("checkbox", { name: /als gekocht aanvinken/ });
  await expect(vinkjes.first()).toBeVisible({ timeout: 30_000 });
  const label = (await vinkjes.first().getAttribute("aria-label")) ?? "";
  const product = label.replace(/ als gekocht aanvinken$/, "");
  await vinkjes.first().click();
  await expect
    .poll(
      async () =>
        ((await nepDb()).shopping_items ?? []).find(
          (i) => i["user_id"] === paula && i["name"] === product,
        )?.["checked"],
    )
    .toBe(true);
  await page.reload();
  await expect(
    page.getByRole("checkbox", { name: new RegExp(`^${product} als gekocht`) }),
  ).toHaveCount(0);
  expect(await heeftHorizontaleScroll(page)).toBe(false);
  expect(await axeErnstig(page)).toEqual([]);

  // 7. Koken: het eigen recept in de kookstand, daarna beoordelen.
  await page.goto(`/recepten/${eigen["id"]}`);
  await page.getByRole("button", { name: "Start koken" }).first().click();
  await page.getByRole("button", { name: "Begin met koken" }).click();
  await expect(page.getByText("Meng alles tot een glad beslag.").first()).toBeVisible();
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Klaar met koken" }).click();
  await expect(page.getByRole("heading", { name: "Smakelijk gegeten?" })).toBeVisible();
  await page.getByRole("button", { name: "4 sterren" }).click();
  await expect
    .poll(
      async () =>
        (await nepDb()).recipe_ratings?.find(
          (r) => r["recipe_id"] === eigen["id"] && r["user_id"] === paula,
        )?.["stars"],
    )
    .toBe(4);
  void extern;
});
