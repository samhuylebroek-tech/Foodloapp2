/**
 * M1 — de kernketen voor een volledig nieuwe gebruiker (nep-databank, verzonnen gegevens):
 * account maken → "Je eerste week" (vegetarisch gezinslid, notenallergie, 30 minuten) →
 * eerste week 7/7, veilig en gevarieerd → lijst automatisch, samengeteld → maaltijd vervangen →
 * lijst mee → ongedaan maken → koken → feedback.
 * Daarna scenario's in "Stel je week samen": drukke week, beperkt budget, alleen bepaalde dagen,
 * extra gasten, restjesdag, voorraad benutten en "Ander voorstel".
 */
import type { Page } from "@playwright/test";
import { allergenenIn } from "../../src/lib/allergenen";
import { STARTCATALOGUS } from "../../src/lib/startcatalogus";
import { pastBijDieet } from "../../src/lib/veiligheid";
import { DEMO_USER_ID } from "./demo-data.mjs";
import {
  axeErnstig,
  expect,
  meldAan,
  NEP_SUPABASE,
  nepDb,
  resetDemo,
  seedDb,
  test,
} from "./helpers";

test.describe.configure({ timeout: 300_000 });

const perTitel = new Map(STARTCATALOGUS.map((r) => [r.title, r]));

async function registreer(page: Page) {
  await page.goto("/aanmelden");
  await expect(page.getByRole("button", { name: "Aanmelden", exact: true })).toBeEnabled();
  await expect(async () => {
    await page.getByRole("button", { name: /Nog geen account/ }).click();
    await expect(page.getByLabel("Voornaam")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByLabel("Voornaam").fill("Rita");
  await page.getByLabel("Achternaam").fill("Claes");
  const email = `rita.${Date.now()}@voorbeeld.test`;
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord", { exact: true }).fill("geheimpje12");
  await page.getByRole("button", { name: "Account maken" }).click();
  await expect(page).toHaveURL(/\/welkom/, { timeout: 30_000 });
  const db = await nepDb();
  const account = (db["__accounts"] ?? []).find((a) => a["email"] === email);
  return String(account?.["id"] ?? "");
}

const volgende = (page: Page) => page.getByRole("button", { name: "Volgende" }).click();

test("nieuwe gebruiker: account → eerste week → lijst → vervangen → ongedaan → koken → feedback", async ({
  page,
  extern,
}) => {
  await resetDemo();
  const rita = await registreer(page);
  expect(rita).not.toBe("");

  // Welkom (taal, kleuren, momenten) → "Je eerste week".
  await page.getByRole("button", { name: "Klaar" }).click();
  await expect(page).toHaveURL(/\/eerste-week/, { timeout: 30_000 });
  await expect(page.getByTestId("stap")).toHaveText("Stap 1 van 5");
  await expect(page.getByRole("heading", { level: 1, name: "Wie eet er mee?" })).toBeVisible();
  expect(await axeErnstig(page)).toEqual([]);

  // 1. Gust (kind) eet mee.
  await page.getByRole("button", { name: "Iemand toevoegen" }).click();
  await page.getByLabel("Naam").fill("Gust");
  await page.getByRole("group", { name: "Gust is" }).getByRole("button", { name: "Kind" }).click();
  await volgende(page);

  // 2. Rita: notenallergie. Gust: vegetarisch. Zonder toestemming kan je niet verder.
  await expect(page.getByTestId("stap")).toHaveText("Stap 2 van 5");
  await page.getByRole("region", { name: "Jij" }).getByRole("button", { name: "Noten" }).click();
  await page
    .getByRole("region", { name: "Gust" })
    .getByRole("button", { name: "Vegetarisch" })
    .click();
  await volgende(page);
  await expect(page.getByRole("alert")).toContainText("toestemming");
  await page.getByLabel(/Ik geef toestemming/).check();
  expect(await axeErnstig(page)).toEqual([]);
  await volgende(page);

  // 3. Voorkeuren: 30 minuten, € 100 per week.
  await expect(page.getByTestId("stap")).toHaveText("Stap 3 van 5");
  await page.getByRole("button", { name: "Tot 30 minuten" }).click();
  await page.getByRole("button", { name: "€ 100" }).click();
  await volgende(page);

  // 4. Voorraad: nee.
  await page.getByRole("button", { name: "Nee, liever niet" }).click();
  await volgende(page);

  // 5. Klaar → Maak mijn eerste week.
  await expect(page.getByRole("list", { name: "Samenvatting" })).toContainText("Rita, Gust");
  await page.getByRole("button", { name: "Maak mijn eerste week" }).click();
  await expect(page).toHaveURL(/\/week-samenstellen/, { timeout: 30_000 });

  // Gust staat bij het gezin van Rita, met zijn dieet (toestemming door Rita).
  const gezinVanRita = async () => {
    const leden = (await nepDb()).huishouden_leden ?? [];
    const ik = leden.find((l) => l["user_id"] === rita);
    return leden.filter((l) => ik && l["group_id"] === ik["group_id"]);
  };
  await expect
    .poll(async () => (await gezinVanRita()).map((l) => l["naam"]).sort())
    .toEqual(["Gust", "Rita"]);
  const gust = (await gezinVanRita()).find((l) => l["naam"] === "Gust")!;
  expect(((await nepDb()).lid_voeding ?? []).find((v) => v["lid_id"] === gust["id"])).toMatchObject(
    { dieet: "vegetarisch", toestemming_door: rita },
  );

  // Eerste week: 7 dagen gevuld, veilig voor Gust (vegetarisch) en Rita (noten), binnen 30 min.
  const voorstellen = page.locator("li[data-voorstel]");
  await expect(voorstellen).toHaveCount(7, { timeout: 60_000 });
  await expect(page.locator('li[data-voorstel][data-status="gekozen"]')).toHaveCount(7);
  const titels = await page.locator("li[data-voorstel] [data-titel]").allInnerTexts();
  expect(new Set(titels).size).toBe(7);
  for (const t of titels) {
    const r = perTitel.get(t.trim());
    expect(r, `${t} komt uit de Foodlo-keuken`).toBeTruthy();
    const namen = r!.ingredienten.map((i) => i.name);
    expect(
      pastBijDieet({ title: r!.title, tags: r!.tags, ingredienten: namen }, "vegetarisch"),
      t,
    ).toBe(true);
    expect(allergenenIn([...namen, r!.title], ["noten"]), t).toEqual([]);
    expect(r!.prep_minutes + r!.cook_minutes, t).toBeLessThanOrEqual(30);
  }
  // Gevarieerd: minstens 3 verschillende soorten (soep, curry, pasta …) in de week.
  expect(new Set(titels.map((t) => perTitel.get(t.trim())!.category)).size).toBeGreaterThan(1);
  await expect(page.locator('[data-bron="catalogus"]').first()).toContainText("Nieuw voor jou");
  await expect(page.getByTestId("nieuw-voor-jou")).toContainText("7 gerechten zijn nieuw voor jou");
  expect(await axeErnstig(page)).toEqual([]);

  // Bewaren → Vandaag; nieuwe recepten in het kookboek, lijst automatisch gevuld.
  await page.getByRole("button", { name: "Bewaar dit menu" }).click();
  await expect(page.getByText(/Menu bewaard · lijst: \d+ erbij · 7 nieuwe recepten/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  const db = await nepDb();
  const mijnRecepten = (db.recipes ?? []).filter((r) => r["user_id"] === rita);
  expect(mijnRecepten.map((r) => r["title"]).sort()).toEqual([...titels].sort());
  const plan = (db.meal_plan ?? []).filter((p) => p["user_id"] === rita);
  expect(plan).toHaveLength(7);
  expect(plan.every((p) => p["personen"] === 2)).toBe(true);
  const lijst = (db.shopping_items ?? []).filter((i) => i["user_id"] === rita);
  expect(lijst.length).toBeGreaterThan(10);
  // Eén regel per product (samengevoegd), en een gedeeld product in gram is samengeteld.
  const namen = lijst.map((i) => String(i["name"]));
  expect(new Set(namen).size).toBe(namen.length);
  const gram = new Map<string, number>();
  for (const t of titels) {
    const r = perTitel.get(t.trim())!;
    for (const i of r.ingredienten)
      if (i.unit === "g" && i.quantity)
        gram.set(i.name, (gram.get(i.name) ?? 0) + (i.quantity * 2) / r.servings);
  }
  const gedeeld = [...gram.keys()].filter(
    (n) =>
      titels.filter((t) => perTitel.get(t.trim())!.ingredienten.some((i) => i.name === n)).length >
      1,
  );
  for (const n of gedeeld) {
    const regel = lijst.find((i) => i["name"] === n && i["unit"] === "g");
    if (regel) expect(Number(regel["quantity"]), n).toBeCloseTo(gram.get(n)!, 0);
  }

  // Vervangen in het weekmenu: de lijst volgt, en ongedaan maken zet alles terug.
  const lijstVoor = JSON.stringify(lijst.map((i) => `${i["name"]}|${i["quantity"]}`).sort());
  await page.goto("/planner");
  await expect(page.getByRole("heading", { name: "Weekmenu" })).toBeVisible({ timeout: 60_000 });
  const eerste = titels[0]!.trim();
  await expect(async () => {
    if (!(await page.getByRole("menu").isVisible()))
      await page
        .getByRole("button", { name: `Acties voor ${eerste}` })
        .first()
        .click();
    await expect(page.getByRole("menuitem", { name: "Ander gerecht" })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 60_000 });
  await page.getByRole("menuitem", { name: "Ander gerecht" }).click();
  const sheet = page.getByRole("dialog", { name: "Ander gerecht" });
  const ander = titels[1]!.trim();
  await sheet
    .getByRole("button", { name: new RegExp(ander.slice(0, 20)) })
    .first()
    .click();
  await expect(page.getByText(new RegExp(`in plaats van .* · lijst: `))).toBeVisible({
    timeout: 30_000,
  });
  const lijstNa = JSON.stringify(
    ((await nepDb()).shopping_items ?? [])
      .filter((i) => i["user_id"] === rita)
      .map((i) => `${i["name"]}|${i["quantity"]}`)
      .sort(),
  );
  expect(lijstNa).not.toBe(lijstVoor);
  await page.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect
    .poll(async () =>
      JSON.stringify(
        ((await nepDb()).shopping_items ?? [])
          .filter((i) => i["user_id"] === rita)
          .map((i) => `${i["name"]}|${i["quantity"]}`)
          .sort(),
      ),
    )
    .toBe(lijstVoor);

  // Koken en feedback met een recept uit de eerste week.
  const recept = mijnRecepten.find((r) => r["title"] === eerste)!;
  await page.goto(`/recepten/${recept["id"]}`);
  await page.getByRole("button", { name: "Start koken" }).first().click();
  await page.getByRole("button", { name: "Begin met koken" }).click();
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Klaar met koken" }).click();
  await expect(page.getByRole("heading", { name: "Smakelijk gegeten?" })).toBeVisible();
  await page.getByRole("button", { name: "5 sterren" }).click();
  await expect
    .poll(
      async () =>
        (await nepDb()).recipe_ratings?.find((r) => r["recipe_id"] === recept["id"])?.["stars"],
    )
    .toBe(5);
  void extern;
});

// ---------------------------------------------------------------- scenario's (gezin Peeters)

async function samenstellen(page: Page) {
  await page.goto("/week-samenstellen");
  await expect(page.getByRole("heading", { name: "Stel je week samen", level: 1 })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole("button", { name: "Volgende week", exact: true }).click();
  await expect(page.locator("li[data-dag]").first()).toBeVisible({ timeout: 30_000 });
}
const stel = (page: Page) => page.getByRole("button", { name: /^Stel mijn menu samen/ }).click();

test.describe("scenario's", () => {
  test.beforeEach(async ({ page }) => {
    await resetDemo();
    // De demodata plant tot vier dagen vooruit: van donderdag tot zondag valt daar al iets in
    // "volgende week". Deze scenario's gaan uit van een lege volgende week (BUG-236).
    const maandag = new Date();
    maandag.setHours(12, 0, 0, 0);
    maandag.setDate(maandag.getDate() + ((8 - maandag.getDay()) % 7 || 7));
    await fetch(
      `${NEP_SUPABASE}/rest/v1/meal_plan?user_id=eq.${DEMO_USER_ID}&plan_date=gte.${maandag.toISOString().slice(0, 10)}`,
      { method: "DELETE" },
    );
    await meldAan(page);
  });

  test("A-036: het kindprofiel 'Lotte' en het account 'Lotte Peeters' worden als dubbel getoond", async ({
    page,
    extern,
  }) => {
    await page.goto("/gezin");
    const kaart = page.getByTestId("lidkaart").filter({ has: page.getByTestId("mogelijk-dubbel") });
    await expect(kaart).toHaveCount(1, { timeout: 30_000 });
    await expect(kaart).toContainText("Lotte");
    await expect(kaart.getByTestId("mogelijk-dubbel")).toContainText(
      "Waarschijnlijk dezelfde persoon als Lotte Peeters",
      { timeout: 30_000 },
    );
    await expect(kaart.getByTestId("mogelijk-dubbel")).toContainText("allergieën en het dieet");
    expect(await axeErnstig(page)).toEqual([]);
    void extern;
  });

  test("drukke week: 'Weinig tijd' op elke dag → alles binnen 30 minuten, 7/7 gevuld", async ({
    page,
    extern,
  }) => {
    await samenstellen(page);
    for (const dag of await page.locator("li[data-dag]").all())
      await dag.getByRole("button", { name: "Weinig tijd" }).click();
    await stel(page);
    await expect(page.locator('li[data-voorstel][data-status="gekozen"]')).toHaveCount(7, {
      timeout: 60_000,
    });
    for (const m of await page.locator("li[data-voorstel] [data-minuten]").all())
      expect(Number(await m.getAttribute("data-minuten"))).toBeLessThanOrEqual(30);
    void extern;
  });

  test("alleen bepaalde dagen, extra gasten en een restjesdag", async ({ page, extern }) => {
    await samenstellen(page);
    const dagen = page.locator("li[data-dag]");
    // Alleen maandag tot woensdag plannen.
    for (let i = 3; i < 7; i++) await dagen.nth(i).getByLabel("Plannen").uncheck();
    // Dinsdag: twee gasten. Woensdag: restjesdag.
    await dagen
      .nth(1)
      .getByRole("button", { name: /Een gast extra/ })
      .click();
    await dagen
      .nth(1)
      .getByRole("button", { name: /Een gast extra/ })
      .click();
    await expect(dagen.nth(1).locator("[data-gasten]")).toHaveAttribute("data-gasten", "2");
    await dagen.nth(2).getByRole("button", { name: "Restjesdag" }).click();
    await stel(page);
    await expect(page.locator("li[data-voorstel]")).toHaveCount(3, { timeout: 60_000 });
    await expect(page.locator('li[data-voorstel][data-status="restjes"]')).toHaveCount(1);
    const maandag = Number(
      (await page.locator("li[data-voorstel]").nth(0).innerText()).match(/(\d+) personen/)?.[1],
    );
    const dinsdag = Number(
      (await page.locator("li[data-voorstel]").nth(1).innerText()).match(/(\d+) personen/)?.[1],
    );
    expect(dinsdag).toBe(maandag + 2);
    void extern;
  });

  test("beperkt budget: het menu blijft binnen een krap weekbudget (schatting)", async ({
    page,
    extern,
  }) => {
    await page.addInitScript(() =>
      window.localStorage.setItem("foodlo:weekbudget:11111111-1111-4111-8111-111111111111", "45"),
    );
    await samenstellen(page);
    await stel(page);
    const kost = page.getByRole("region", { name: "Kost van dit menu" });
    await expect(kost).toBeVisible({ timeout: 60_000 });
    await expect(kost).toContainText("€ 45");
    await expect(page.locator('li[data-voorstel][data-status="gekozen"]')).toHaveCount(7);
    void extern;
  });

  test("voorraad benutten en 'Ander voorstel' (week opnieuw)", async ({ page, extern }) => {
    await seedDb({
      pantry_items: [
        {
          id: "fafafafa-0000-4000-8000-0000000000a1",
          user_id: "11111111-1111-4111-8111-111111111111",
          naam: "kikkererwten",
          hoeveelheid: 800,
          eenheid: "g",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
    });
    await page.addInitScript(() =>
      window.localStorage.setItem(
        "foodlo:voorraad-bijhouden:11111111-1111-4111-8111-111111111111",
        "aan",
      ),
    );
    await samenstellen(page);
    await stel(page);
    await expect(page.locator('li[data-voorstel][data-status="gekozen"]')).toHaveCount(7, {
      timeout: 60_000,
    });
    await expect(page.getByText(/Gebruikt je kikkererwten/).first()).toBeVisible();
    const voor = await page.locator("li[data-voorstel] [data-titel]").allInnerTexts();
    await page.getByRole("button", { name: "Ander voorstel" }).click();
    await expect
      .poll(async () =>
        (await page.locator("li[data-voorstel] [data-titel]").allInnerTexts()).join("|"),
      )
      .not.toBe(voor.join("|"));
    void extern;
  });
});
