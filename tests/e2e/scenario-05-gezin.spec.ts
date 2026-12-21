/**
 * M9-G acceptatiescenario 5 — het gezin, met twee echte browsers (nep-Supabase, demogezin
 * "Thuis" van Marie, verzonnen mensen):
 * gezin → uitnodigen (zoeken, Uitnodigen) → aannemen door Sofie → samen plannen (Sofie ziet het
 * gezinsmenu) → taken (Marie vraagt Sofie het brood te halen) → lijst sync (Sofie vinkt af,
 * Marie ziet het) → allergieveilig koken (kookstand waarschuwt voor Gust, vegetarisch).
 *
 * Nabootsing: de databankfuncties zoek_gebruiker, nodig_gezinslid en accepteer_gezin staan niet
 * in de repo-migraties; de nep-Supabase bootst hun bedoeling na (zie fake-supabase.mjs). Status G:
 * echte pushmeldingen op een toestel en realtime zonder herladen (de nep-Supabase heeft geen
 * realtime; Sofie en Marie herladen).
 */
import type { Browser, Page } from "@playwright/test";
import { expect, meldAan, nepDb, resetDemo, seedDb, test, zetKlok } from "./helpers";

const MARIE = "11111111-1111-4111-8111-111111111111";
const SOFIE = "5a5a5a5a-0000-4000-8000-000000000001";
const GEZIN = "abababab-0000-4000-8000-000000000001";
const STOOF = "aaaaaaaa-0000-4000-8000-000000000001";
const PLAN_VANDAAG = "cccccccc-0000-4000-8000-000000000000";
const GEZINSPLAN = "c5c5c5c5-0000-4000-8000-0000000000f5";
const BROOD = "c9c9c9c9-0000-4000-8000-0000000000f5";
const GEZINSLIJST = "c9c9c9c9-0000-4000-8000-000000000000";
const vandaag = new Date().toLocaleDateString("sv-SE");

test.describe.configure({ timeout: 240_000 });

async function tweedeBrowser(page: Page, sub: string) {
  const browser = page.context().browser() as Browser;
  const ctx = await browser.newContext({
    baseURL: "http://127.0.0.1:4339",
    locale: "nl-BE",
    timezoneId: "Europe/Brussels",
    viewport: page.viewportSize() ?? { width: 412, height: 915 },
  });
  const p = await ctx.newPage();
  await p.route("**/*", (route) => {
    const host = new URL(route.request().url()).hostname;
    return host === "127.0.0.1" || host === "localhost"
      ? route.continue()
      : route.abort("blockedbyclient");
  });
  await meldAan(p, sub);
  return { p, ctx };
}

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await seedDb({
    profiles: [{ id: SOFIE, display_name: "Sofie Claes", handle: "sofie", onboarding_klaar: true }],
    meal_plan: [
      {
        id: GEZINSPLAN,
        user_id: MARIE,
        group_id: GEZIN,
        recipe_id: STOOF,
        custom_title: null,
        soort: null,
        personen: 4,
        plan_date: vandaag,
        meal_type: "avondeten",
        created_at: "2026-11-01T10:00:00Z",
      },
    ],
    shopping_items: [
      {
        id: BROOD,
        user_id: MARIE,
        list_id: GEZINSLIJST,
        name: "zuurdesembrood",
        quantity: 1,
        unit: "stuk(s)",
        checked: false,
        recipe_id: null,
        note: null,
        created_at: "2026-11-02T10:00:00Z",
      },
    ],
  });
  await zetKlok(page, 14);
});

test("scenario 5: uitnodigen → aannemen → samen plannen → taak → lijst sync → allergieveilig koken", async ({
  page,
  extern,
}) => {
  await meldAan(page);

  // 1. Marie nodigt Sofie uit (zoeken op naam).
  await page.goto("/gezin");
  await page.getByLabel("Naam, Foodlo-naam of e-mailadres").fill("Sofie");
  await page.getByRole("button", { name: "Zoeken", exact: true }).click();
  const gevonden = page.getByRole("listitem").filter({ hasText: "Sofie Claes" });
  await gevonden.getByRole("button", { name: "Uitnodigen" }).click();
  await expect(page.getByText("Uitnodiging verstuurd.", { exact: false })).toBeVisible();
  await expect
    .poll(
      async () =>
        ((await nepDb()).group_members ?? []).find(
          (m) => m["user_id"] === SOFIE && m["group_id"] === GEZIN,
        )?.["status"],
    )
    .toBe("uitgenodigd");
  // Sofie staat bij "Wacht op antwoord"; opnieuw zoeken toont "Uitgenodigd" in plaats van een knop.
  await expect(page.getByRole("region", { name: "Wacht op antwoord" })).toContainText(
    "Sofie Claes",
  );
  await page.getByLabel("Naam, Foodlo-naam of e-mailadres").fill("Sofie");
  await page.getByRole("button", { name: "Zoeken", exact: true }).click();
  await expect(gevonden.getByText("Uitgenodigd")).toBeVisible();
  await expect(gevonden.getByRole("button", { name: "Uitnodigen" })).toHaveCount(0);

  const sofie = await tweedeBrowser(page, SOFIE);
  try {
    // 2. Sofie neemt de uitnodiging aan.
    await sofie.p.goto("/gezin");
    await expect(sofie.p.getByText("Je bent uitgenodigd voor gezin “Thuis”")).toBeVisible({
      timeout: 30_000,
    });
    await sofie.p.getByRole("button", { name: "Aannemen" }).click();
    await expect(sofie.p.getByText("Je hoort er nu bij!")).toBeVisible();
    await expect
      .poll(
        async () =>
          ((await nepDb()).group_members ?? []).find(
            (m) => m["user_id"] === SOFIE && m["group_id"] === GEZIN,
          )?.["status"],
      )
      .toBe("actief");

    // M11 (beslissing eigenaar): enkel de beheerder nodigt uit. Sofie is nu gewoon lid: geen
    // zoekveld, geen link of QR, wel de uitleg.
    await sofie.p.reload();
    await expect(sofie.p.getByTestId("alleen-beheerder")).toHaveText(
      "Alleen de beheerder van het gezin kan iemand uitnodigen.",
    );
    await expect(sofie.p.getByLabel("Naam, Foodlo-naam of e-mailadres")).toHaveCount(0);
    await expect(sofie.p.getByRole("button", { name: "Kopiëren" })).toHaveCount(0);

    // 3. Samen plannen: Sofie ziet het gezinsmenu van vandaag.
    await sofie.p.goto("/planner?weergave=gezin");
    await expect(
      sofie.p.getByRole("link", { name: /Stoofvlees met frietjes/ }).first(),
    ).toBeVisible({ timeout: 30_000 });

    // 4. Taak: Marie vraagt Sofie het brood te halen.
    await page.goto("/boodschappen?lijst=gezin");
    const venster = page.getByRole("dialog");
    // Een klik vlak na het laden (voor de pagina klaar is) kan verloren gaan: opnieuw proberen
    // tot het venster met "Wie haalt dit?" open is (BUG-260, alleen de test).
    await expect(async () => {
      if (!(await venster.isVisible())) {
        await page.getByRole("button", { name: "zuurdesembrood aanpassen" }).click();
      }
      await expect(venster.getByLabel("Wie haalt dit?")).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
    await venster.getByLabel("Wie haalt dit?").selectOption({ label: "Sofie Claes" });
    await venster.getByRole("button", { name: "Opslaan" }).click();
    await expect(
      page.getByTestId("wie-haalt").filter({ hasText: "Sofie haalt dit" }),
    ).toBeVisible();
    await expect
      .poll(
        async () =>
          ((await nepDb()).lijst_toewijzingen ?? []).find((t) => t["item_id"] === BROOD)?.[
            "toegewezen_aan"
          ],
      )
      .toBe(SOFIE);

    // 5. Lijst sync: Sofie ziet haar taak en vinkt af; Marie ziet het na herladen.
    await sofie.p.goto("/boodschappen?lijst=gezin");
    await sofie.p.getByRole("button", { name: /Mijn deel \(1\)/ }).click();
    await expect(sofie.p.getByTestId("wie-haalt")).toHaveText(/Jij haalt dit/);
    await sofie.p.getByRole("checkbox", { name: "zuurdesembrood als gekocht aanvinken" }).click();
    await expect
      .poll(
        async () =>
          ((await nepDb()).shopping_items ?? []).find((i) => i["id"] === BROOD)?.["checked"],
      )
      .toBe(true);
    await page.reload();
    await expect(
      page.getByRole("checkbox", { name: "zuurdesembrood als gekocht aanvinken" }),
    ).toHaveCount(0);
  } finally {
    await sofie.ctx.close();
  }

  // 6. Allergieveilig koken: de kookstand waarschuwt voor Gust (vegetarisch) bij stoofvlees.
  await page.goto(`/recepten/${STOOF}?koken=1&plan=${PLAN_VANDAAG}`);
  const banner = page.getByTestId("kook-waarschuwing");
  await expect(banner).toContainText("Gust eet mee");
  await expect(banner).toHaveAttribute("data-niveau", "hard");
  void extern;
});
