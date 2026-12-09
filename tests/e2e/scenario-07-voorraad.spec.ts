/**
 * M9-G acceptatiescenario 7 — voorraad en minder verspilling, in één keten (nep-Supabase,
 * demogezin, voorraad bijhouden aan):
 * voorraad aanvullen (eigen invoer en snel toevoegen) → voorstellen "met wat je in huis hebt" →
 * ontbrekende op de lijst (wat in huis is, komt er niet op = minder boodschappen) → koken met een
 * restje → het restje staat op Vandaag en wordt ingepland zonder nieuwe boodschappen →
 * voorraad bijwerken met "Klaar met winkelen".
 *
 * Status G: een echte koelkast/kassabon of barcodescanner (camera) — niet emuleerbaar.
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import {
  expect,
  heeftHorizontaleScroll,
  meldAan,
  nepDb,
  resetDemo,
  test,
  voorraadBijhouden,
  zetKlok,
} from "./helpers";

const NEP = "http://127.0.0.1:54439/rest/v1";
const ZALM = "/recepten/aaaaaaaa-0000-4000-8000-000000000003";
const SLEUTEL = `foodlo:restjes:${DEMO_USER_ID}`;

test.describe.configure({ timeout: 240_000 });

const voorraad = async () =>
  ((await nepDb()).pantry_items ?? []).filter((p) => p["user_id"] === DEMO_USER_ID);

test.beforeEach(async ({ page }) => {
  await resetDemo();
  // Een lege avond vandaag, zodat het restje een plek heeft.
  await fetch(`${NEP}/meal_plan?plan_date=eq.${new Date().toLocaleDateString("sv-SE")}`, {
    method: "DELETE",
  });
  await voorraadBijhouden(page);
  await meldAan(page);
  await zetKlok(page, 17);
});

test("scenario 7: aanvullen → voorstellen → minder boodschappen → restje → voorraad bijwerken", async ({
  page,
  extern,
}) => {
  // 1. Aanvullen: eigen invoer wordt ontleed, snel toevoegen met één tik.
  await page.goto("/voorraad");
  await expect(page.getByRole("heading", { name: "Voorraad", exact: true })).toBeVisible();
  await page.getByLabel("Nieuw product").fill("2 l kokosmelk");
  await page.getByRole("button", { name: "Toevoegen", exact: true }).click();
  await expect
    .poll(async () => (await voorraad()).find((p) => p["naam"] === "kokosmelk"))
    .toMatchObject({ hoeveelheid: 2, eenheid: "l" });
  await page.getByRole("button", { name: "melk toevoegen" }).click();
  const inHuis = page.getByRole("list", { name: "In huis", exact: true });
  await expect(inHuis.getByText("melk", { exact: true })).toBeVisible();

  // 2. Voorstellen met wat in huis is: pompoensoep, met "Je hebt … van de …".
  const koken = page.getByRole("list", { name: "Recepten met wat je in huis hebt" });
  const soep = koken.getByRole("listitem").filter({ hasText: "Romige pompoensoep" }).first();
  await expect(soep).toBeVisible();
  await expect(soep.getByText(/Je hebt \d+ van de \d+/)).toBeVisible();

  // 3. Minder boodschappen: alleen wat ontbreekt komt op de lijst, niet de pompoen of de uien.
  const lijstVoor = ((await nepDb()).shopping_items ?? []).map((i) => String(i["id"]));
  await soep.getByRole("button", { name: "Ontbrekende op mijn lijst" }).click();
  await expect(page.getByText(/op je lijst gezet/)).toBeVisible();
  const nieuw = ((await nepDb()).shopping_items ?? []).filter(
    (i) => !lijstVoor.includes(String(i["id"])),
  );
  expect(nieuw.length).toBeGreaterThan(0);
  const nieuweNamen = nieuw.map((i) => String(i["name"]).toLowerCase());
  for (const inHuisNaam of ["pompoen", "uien", "olijfolie"])
    expect(nieuweNamen, `${inHuisNaam} staat al in huis`).not.toContain(inHuisNaam);
  expect(await heeftHorizontaleScroll(page)).toBe(false);

  // 4. Koken met een restje: 2 porties blijven over.
  await page.goto(ZALM);
  await page.getByRole("button", { name: "Start koken" }).first().click();
  await page.getByRole("button", { name: "Begin met koken" }).click();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Klaar met koken" }).click();
  await page.getByRole("button", { name: "2 porties" }).click();
  await expect
    .poll(() =>
      page.evaluate((s) => JSON.parse(window.localStorage.getItem(s) ?? "[]").length, SLEUTEL),
    )
    .toBe(1);

  // 5. Het restje op Vandaag: inplannen zonder nieuwe boodschappen.
  const lijstAantal = ((await nepDb()).shopping_items ?? []).length;
  await page.goto("/");
  const kaart = page.getByRole("region", { name: "Nog restjes" });
  await expect(kaart).toContainText("Zalm met citroen en dille");
  await kaart.getByRole("button", { name: "Eet vanavond restjes" }).click();
  await expect
    .poll(async () =>
      ((await nepDb()).meal_plan ?? [])
        .map((p) => String(p["custom_title"] ?? ""))
        .filter((t) => t.startsWith("Restjes: ")),
    )
    .toEqual(["Restjes: Zalm met citroen en dille"]);
  expect(((await nepDb()).shopping_items ?? []).length).toBe(lijstAantal);

  // 6. Voorraad bijwerken: een gekocht product gaat met "Klaar met winkelen" naar de voorraad.
  await page.goto("/boodschappen");
  await page.getByRole("checkbox", { name: "brood als gekocht aanvinken" }).click();
  await expect
    .poll(
      async () =>
        ((await nepDb()).shopping_items ?? []).find(
          (i) => i["name"] === "brood" && i["user_id"] === DEMO_USER_ID,
        )?.["checked"],
    )
    .toBe(true);
  await page.getByRole("button", { name: "Klaar met winkelen" }).click();
  await expect(page.getByText(/in je voorraad gezet/)).toBeVisible();
  await expect.poll(async () => (await voorraad()).some((p) => p["naam"] === "brood")).toBe(true);
  void extern;
});
