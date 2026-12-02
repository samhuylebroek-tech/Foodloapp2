/**
 * M3 — "Vraag Foodlo": één assistent met de context van het scherm (nep-databank, demo, geen
 * echte AI; wat de regels niet kennen, beantwoordt de gelabelde testmodus).
 * - Vanuit een recept: "maak dit voor 6 zonder noten" → voorstel → Doe maar → variant + lijst →
 *   ongedaan maken.
 * - "Wat kan ik maken met kip en paprika?" → idee → Plan dit → Doe maar → menu → ongedaan.
 * - "Plan volgende week goedkoop" → weekvoorstel → Doe maar → ongedaan.
 * - "We eten geen koriander" / "op woensdag weinig tijd" → bevestigen → zichtbaar en wisbaar in
 *   Mijn kookprofiel.
 * - Daglimiet bereikt → de vaste regels blijven werken.
 * - Testmodus stelt een gerecht met noten voor → de veiligheidscontrole houdt het tegen.
 */
import type { Page } from "@playwright/test";
import { DEMO_USER_ID } from "./demo-data.mjs";
import { axeErnstig, expect, meldAan, nepDb, resetDemo, seedDb, test, zetKlok } from "./helpers";

const WITLOOF = "aaaaaaaa-0000-4000-8000-000000000008";
const iso = (d: Date) => d.toLocaleDateString("sv-SE");

test.describe.configure({ timeout: 150_000 });

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 14);
});

async function vraag(page: Page, zin: string) {
  const veld = page.getByRole("textbox", { name: "Of typ zelf je vraag" });
  await veld.fill(zin);
  await page.getByRole("button", { name: "Vraag", exact: true }).click();
  return page.locator("[data-voorstel]").last();
}

async function menu() {
  const db = await nepDb();
  return (db["meal_plan"] ?? [])
    .map((r) => `${String(r["plan_date"])}|${String(r["meal_type"])}|${String(r["recipe_id"])}`)
    .sort();
}
async function lijst() {
  const db = await nepDb();
  return (db["shopping_items"] ?? [])
    .map((r) => `${String(r["name"])}|${String(r["quantity"])}|${String(r["unit"])}`)
    .sort();
}
const actieveRecepten = async () =>
  ((await nepDb())["recipes"] ?? []).filter((r) => !r["deleted_at"]).length;

test("vanuit het recept: 'maak dit voor 6 zonder noten' → variant en lijst → ongedaan maken", async ({
  page,
  extern,
}) => {
  await seedDb({
    recipe_ingredients: [
      {
        id: "abababab-0000-4000-8000-000000000001",
        recipe_id: WITLOOF,
        name: "gehakte hazelnoten",
        quantity: 40,
        unit: "g",
        position: 9,
      },
    ],
  });
  const lijstVoor = await lijst();
  const receptenVoor = await actieveRecepten();

  await page.goto(`/recepten/${WITLOOF}`);
  await page.getByRole("button", { name: "Vraag het Foodlo" }).click();
  const paneel = page.getByRole("dialog", { name: "Vraag het Foodlo" });
  await paneel.getByLabel("Vraag het in je eigen woorden").fill("maak dit voor 6 zonder noten");
  await paneel.getByRole("button", { name: "Stel je vraag" }).click();

  await expect(page).toHaveURL(new RegExp(`/assistent\\?.*recept=${WITLOOF}`));
  await expect(page.getByTestId("assistent-context")).toHaveText(
    "Over: Witloof met hesp en kaassaus",
  );
  const kaart = page.locator("[data-voorstel]").last();
  await expect(
    kaart.getByRole("heading", { name: "Witloof met hesp en kaassaus (voor 6, zonder noten)" }),
  ).toBeVisible({ timeout: 30_000 });
  const verschillen = kaart.getByRole("list", { name: "Verschillen in het recept" });
  await expect(verschillen).toContainText("40 g gehakte hazelnoten");
  await expect(verschillen).toContainText("12 stuk(s) witloof");
  await expect(page.getByText("Zonder AI: vaste regels van Foodlo").first()).toBeVisible();
  await expect(kaart.getByText("Boodschappenlijst")).toBeVisible();
  expect(await axeErnstig(page)).toEqual([]);
  // Nog niets veranderd.
  expect(await actieveRecepten()).toBe(receptenVoor);
  expect(await lijst()).toEqual(lijstVoor);

  await kaart.getByRole("button", { name: "Doe maar" }).click();
  await expect(kaart.getByRole("status")).toContainText("variant bewaard");
  const db = await nepDb();
  const kopie = db["recipes"]!.find(
    (r) => r["title"] === "Witloof met hesp en kaassaus (voor 6, zonder noten)",
  )!;
  expect(kopie["servings"]).toBe(6);
  const kopieRegels = db["recipe_ingredients"]!.filter((r) => r["recipe_id"] === kopie["id"]);
  expect(kopieRegels.map((r) => r["name"])).not.toContain("gehakte hazelnoten");
  expect(kopieRegels.find((r) => r["name"] === "witloof")?.["quantity"]).toBe(12);
  // Het origineel blijft zoals het was.
  const origineel = db["recipe_ingredients"]!.filter((r) => r["recipe_id"] === WITLOOF);
  expect(origineel.map((r) => r["name"])).toContain("gehakte hazelnoten");
  // De lijst kreeg de ingrediënten van de variant.
  expect(db["shopping_items"]!.some((r) => r["recipe_id"] === kopie["id"])).toBe(true);
  await expect(kaart.getByRole("link", { name: "Open het nieuwe recept" })).toBeVisible();

  await kaart.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect(kaart.getByText(/Teruggezet: de variant is weg/)).toBeVisible();
  await expect.poll(actieveRecepten).toBe(receptenVoor);
  await expect.poll(lijst).toEqual(lijstVoor);
  expect(extern).toEqual([]);
});

test("'wat kan ik maken met kip en paprika' → idee → Plan dit → Doe maar → ongedaan", async ({
  page,
  extern,
}) => {
  await page.goto("/assistent?van=vandaag");
  const voor = await menu();
  const kaart = await vraag(page, "Wat kan ik maken met kip en paprika?");
  await expect(kaart.getByRole("heading", { name: "Met kip en paprika" })).toBeVisible({
    timeout: 30_000,
  });
  // BUG-217: Gust (vegetarisch) eet mee, ook als de vraag meteen via een link komt: geen kip.
  await expect(kaart).not.toContainText(/wraps met kip|kipcurry|kip met|kippenbouten/i);
  const ideeen = kaart.getByRole("list", { name: "Ideeën uit je recepten" });
  await expect(ideeen.getByRole("listitem").first()).toBeVisible();
  await kaart
    .getByRole("button", { name: /^Plan .+ op / })
    .first()
    .click();
  const plan = page.locator("[data-voorstel]").last();
  await expect(plan.getByRole("list", { name: "Wat er verandert in je weekmenu" })).toBeVisible();
  expect(await menu()).toEqual(voor);
  await plan.getByRole("button", { name: "Doe maar" }).click();
  await expect(plan.getByRole("status")).toContainText("Gedaan");
  await expect.poll(menu).not.toEqual(voor);
  await plan.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect(plan.getByText(/Teruggezet/)).toBeVisible();
  await expect.poll(menu).toEqual(voor);
  expect(extern).toEqual([]);
});

test("'plan volgende week goedkoop' → weekvoorstel → Doe maar → ongedaan", async ({
  page,
  extern,
}) => {
  await page.goto("/assistent?van=week");
  const voor = await menu();
  const kaart = await vraag(page, "plan volgende week goedkoop");
  await expect(kaart.getByRole("heading", { name: /^Weekmenu .* \(goedkoop\)$/ })).toBeVisible({
    timeout: 30_000,
  });
  const dagen = kaart
    .getByRole("list", { name: "Wat er verandert in je weekmenu" })
    .getByRole("listitem");
  expect(await dagen.count()).toBeGreaterThanOrEqual(3);
  // Alle voorgestelde dagen liggen in de volgende week (maandag t/m zondag).
  const nu = new Date();
  const maandag = new Date(nu);
  maandag.setDate(nu.getDate() + (7 - ((nu.getDay() + 6) % 7)));
  const zondag = new Date(maandag);
  zondag.setDate(maandag.getDate() + 6);
  for (const d of await dagen.evaluateAll((els) => els.map((e) => e.getAttribute("data-dag"))))
    expect(d! >= iso(maandag) && d! <= iso(zondag)).toBe(true);
  expect(await axeErnstig(page)).toEqual([]);

  await kaart.getByRole("button", { name: "Doe maar" }).click();
  await expect(kaart.getByRole("status")).toContainText("Gedaan");
  await expect
    .poll(
      async () => (await menu()).filter((r) => r >= iso(maandag) && r <= `${iso(zondag)}~`).length,
    )
    .toBeGreaterThanOrEqual(3);
  await kaart.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect(kaart.getByText(/Teruggezet/)).toBeVisible();
  await expect.poll(menu).toEqual(voor);
  expect(extern).toEqual([]);
});

test("voorkeuren onthouden na bevestiging; zichtbaar en wisbaar in Mijn kookprofiel", async ({
  page,
  extern,
}) => {
  await page.goto("/assistent");
  const kaart = await vraag(page, "We eten geen koriander");
  await expect(kaart.getByRole("list", { name: "Wat Foodlo onthoudt" })).toContainText(
    "Liever geen koriander",
  );
  await kaart.getByRole("button", { name: "Doe maar" }).click();
  await expect(kaart.getByRole("status")).toContainText("bewaard in je voorkeuren");

  // Vervolg in hetzelfde gesprek: "doe maar" bevestigt het open voorstel.
  const dag = await vraag(page, "op woensdag hebben we weinig tijd");
  await expect(dag.getByRole("list", { name: "Wat Foodlo onthoudt" })).toContainText(
    "Op woensdag: weinig tijd (hooguit 30 minuten koken)",
  );
  await page.getByRole("textbox", { name: "Of typ zelf je vraag" }).fill("doe maar");
  await page.getByRole("button", { name: "Vraag", exact: true }).click();
  await expect(dag.getByRole("status")).toContainText("bewaard in je voorkeuren");

  // Op het account (bestaand voorkeurenprofiel), niet als vrije AI-tekst.
  await expect
    .poll(async () => {
      const p = ((await nepDb())["profiles"] ?? []).find((r) => r["id"] === DEMO_USER_ID);
      return JSON.stringify(p?.["weekmenu"] ?? "");
    })
    .toContain("koriander");

  await page.goto("/mijn-keuken");
  const sectie = page.getByRole("region", { name: "Wat Foodlo onthoudt" });
  const lijstje = page.getByRole("list", { name: "Wat Foodlo onthoudt" });
  await expect(lijstje).toContainText("Liever geen koriander");
  await expect(lijstje).toContainText("Op woensdag: weinig tijd (hooguit 30 minuten)");
  await expect(sectie).toBeVisible();
  await page.getByRole("button", { name: "Wis: liever geen koriander" }).click();
  await expect(lijstje).not.toContainText("koriander");
  expect(await axeErnstig(page)).toEqual([]);
  expect(extern).toEqual([]);
});

test("daglimiet bereikt: de vaste regels blijven werken; testmodus houdt een notengerecht tegen", async ({
  page,
  extern,
}) => {
  // Eerst met slimme vragen over: de testmodus stelt bewust pesto voor, Lotte eet mee (noten).
  await page.goto("/assistent");
  const kaart = await vraag(page, "verras me met iets groens");
  await expect(page.getByText("Testmodus: vast voorbeeld, geen echte AI").first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(kaart.locator("[data-geblokkeerd]")).toContainText("Foodlo plant dit niet in");
  await expect(kaart.getByRole("button", { name: "Doe maar" })).toHaveCount(0);
  await expect(page.getByTestId("taalhulp-stand")).toContainText("testmodus (geen echte AI");

  // Daglimiet op: geen slimme hulp meer, wel de vaste regels.
  await page.evaluate(
    ([id, dag]) =>
      window.localStorage.setItem(
        `foodlo:assistent:gebruik:${id}`,
        JSON.stringify({ dag, aantal: 20 }),
      ),
    [DEMO_USER_ID, iso(new Date())] as const,
  );
  await page.reload();
  await vraag(page, "verras me");
  await expect(
    page.getByText(/De slimme hulp is voor vandaag op; de vaste vragen werken wel/),
  ).toBeVisible();
  const week = await vraag(page, "plan volgende week goedkoop");
  await expect(week.getByRole("button", { name: "Doe maar" })).toBeVisible();
  await expect(page.getByTestId("taalhulp-stand")).toContainText("nog 0 van 20");
  expect(extern).toEqual([]);
});
