/**
 * M7 — Kernschermen zonder internet en bij een storing: nooit eindeloos laden, nooit een lege week
 * of een "leeg kookboek" tonen alsof er niets is, altijd "Opnieuw proberen". De browser wordt
 * echt offline gezet (context.setOffline); storingen komen van de nep-Supabase. Nepdata.
 */
import type { Page } from "@playwright/test";
import { expect, meldAan, resetDemo, test } from "./helpers";

/** Laat GET-verzoeken naar één tabel mislukken (500) tot `herstel()`; deterministisch. */
async function storingOp(page: Page, tabel: string) {
  let aan = true;
  await page.route(`**/rest/v1/${tabel}?*`, (route) =>
    aan && route.request().method() === "GET"
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: '{"code":"XX000","message":"nep-fout"}',
        })
      : route.fallback(),
  );
  return { herstel: () => (aan = false) };
}

const ZALM = "/recepten/aaaaaaaa-0000-4000-8000-000000000003"; // 4 stappen

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
});

test("Week offline: een week die nog niet geladen was toont eerlijk 'geen internet' en herstelt", async ({
  page,
  context,
  extern,
}) => {
  await page.goto("/planner");
  await expect(page.getByRole("heading", { name: "Weekmenu" })).toBeVisible();
  await expect(page.getByTestId("laad-fout")).toHaveCount(0);

  await context.setOffline(true);
  await expect(page.getByTestId("offline-band")).toContainText("Je bent offline");
  // Twee weken verder: die week staat nog niet op dit toestel.
  await page.getByRole("button", { name: "Volgende week" }).first().click();
  await page.getByRole("button", { name: "Volgende week" }).first().click();
  const fout = page.getByTestId("laad-fout");
  await expect(fout).toBeVisible();
  await expect(fout.getByRole("heading", { name: "Even geen internet" })).toBeVisible();
  await expect(fout).toContainText("je weekmenu");
  // Een weg verder: de lijst (die werkt offline).
  await expect(fout.getByRole("link", { name: "Naar mijn lijst" })).toBeVisible();
  // Geen misleidende "lege week": de knoppen om te plannen staan er niet.
  await expect(page.getByRole("button", { name: "Laat Foodlo kiezen" })).toHaveCount(0);

  await expect(fout).toContainText("laadt Foodlo het vanzelf");
  await expect(fout.getByRole("button", { name: "Opnieuw proberen" })).toBeVisible();
  // Verbinding terug: zonder tikken verschijnt alles vanzelf.
  await context.setOffline(false);
  await expect(page.getByTestId("laad-fout")).toHaveCount(0, { timeout: 15_000 });
  void extern;
});

test("Week bij een storing: 'Dit lukte even niet' met Opnieuw proberen, daarna gewoon de week", async ({
  page,
  extern,
}) => {
  const s = await storingOp(page, "meal_plan");
  await page.goto("/planner");
  const fout = page.getByTestId("laad-fout");
  await expect(fout).toBeVisible({ timeout: 20_000 });
  await expect(fout).toHaveAttribute("role", "alert");
  await expect(fout.getByRole("heading", { name: "Dit lukte even niet" })).toBeVisible();
  await expect(fout).toContainText("Dat ligt niet aan jou");
  s.herstel();
  await fout.getByRole("button", { name: "Opnieuw proberen" }).click();
  await expect(page.getByTestId("laad-fout")).toHaveCount(0, { timeout: 15_000 });
  await expect(
    page.getByText("Stoofvlees met frietjes").locator("visible=true").first(),
  ).toBeVisible();
  void extern;
});

test("Recept offline: niet 'bestaat niet', maar 'geen internet' met een weg terug", async ({
  page,
  context,
  extern,
}) => {
  // Het receptscherm één keer online openen en dan binnen de app verder (een volledig herladen
  // scherm dat nooit bezocht werd, toont offline het aparte offline-scherm, zie offline.spec).
  await page.goto("/recepten/aaaaaaaa-0000-4000-8000-000000000001");
  await expect(page.getByRole("heading", { name: "Stoofvlees met frietjes" })).toBeVisible();
  await page.getByRole("link", { name: "Recepten" }).first().click();
  await expect(page).toHaveURL(/gerechten/);
  const kaart = page.getByRole("link", { name: /Zalm met citroen en dille/ }).first();
  await expect(kaart).toBeVisible();
  await context.setOffline(true);
  await kaart.click();
  const fout = page.getByTestId("laad-fout");
  await expect(fout).toBeVisible();
  await expect(fout.getByRole("heading", { name: "Even geen internet" })).toBeVisible();
  await expect(page.getByText("Dit recept is niet beschikbaar")).toHaveCount(0);
  await expect(fout.getByRole("link", { name: "Naar je recepten" })).toBeVisible();

  await expect(fout).toContainText("laadt Foodlo het vanzelf");
  await expect(fout.getByRole("button", { name: "Opnieuw proberen" })).toBeVisible();
  // Verbinding terug: zonder tikken verschijnt alles vanzelf.
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Zalm met citroen en dille" })).toBeVisible({
    timeout: 15_000,
  });
  void extern;
});

test("Recept bij een storing: Opnieuw proberen in plaats van 'bestaat niet meer'", async ({
  page,
  extern,
}) => {
  const s = await storingOp(page, "recipes");
  await page.goto(ZALM);
  const fout = page.getByTestId("laad-fout");
  await expect(fout).toBeVisible({ timeout: 20_000 });
  await expect(fout.getByRole("heading", { name: "Dit lukte even niet" })).toBeVisible();
  await expect(page.getByText("Dit recept is niet beschikbaar")).toHaveCount(0);
  s.herstel();
  await fout.getByRole("button", { name: "Opnieuw proberen" }).click();
  await expect(page.getByRole("heading", { name: "Zalm met citroen en dille" })).toBeVisible({
    timeout: 15_000,
  });
  void extern;
});

test("Kookstand offline: eenmaal geopend kook je gewoon verder zonder internet", async ({
  page,
  context,
  extern,
}) => {
  await page.goto(ZALM);
  await page.getByRole("button", { name: "Start koken" }).first().click();
  await expect(page.getByText("Alles klaarzetten")).toBeVisible();

  await context.setOffline(true);
  await page.getByRole("button", { name: "Begin met koken" }).click();
  await expect(page.getByText("Stap 1 van 4")).toBeVisible();
  for (let i = 2; i <= 4; i++) {
    await page.getByRole("button", { name: "Volgende" }).click();
    await expect(page.getByText(`Stap ${i} van 4`)).toBeVisible();
  }
  await page.getByRole("button", { name: "Vorige" }).click();
  await expect(page.getByText("Stap 3 van 4")).toBeVisible();
  await expect(page.getByTestId("laad-fout")).toHaveCount(0);
  await context.setOffline(false);
  void extern;
});

test("Recepten bij een storing: geen 'Je kookboek is nog leeg' als de recepten niet laadden", async ({
  page,
  extern,
}) => {
  const s = await storingOp(page, "recipes");
  await page.goto("/gerechten");
  const fout = page.getByTestId("laad-fout");
  await expect(fout).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Je kookboek is nog leeg")).toHaveCount(0);
  s.herstel();
  await fout.getByRole("button", { name: "Opnieuw proberen" }).click();
  await expect(page.getByTestId("laad-fout")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("link", { name: /Zalm met citroen en dille/ }).first()).toBeVisible();
  void extern;
});

test("Lijst offline: de lijst blijft staan en zegt dat wijzigingen straks verstuurd worden", async ({
  page,
  context,
  extern,
}) => {
  await page.goto("/boodschappen");
  await expect(page.getByRole("heading", { name: "Boodschappen" })).toBeVisible();
  await expect(page.getByRole("checkbox").first()).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByTestId("offline-band")).toContainText(
    "wijzigingen worden bewaard en straks verstuurd",
  );
  await expect(page.getByRole("checkbox").first()).toBeVisible();
  await expect(page.getByTestId("laad-fout")).toHaveCount(0);
  await context.setOffline(false);
  void extern;
});
