/**
 * Werkstroom A: ingrediënten en stappen herschikken met knoppen (geen slepen), met toetsenbord
 * en schermlezernamen. Nep-databank.
 */
import { axeErnstig, expect, kleineDoelen, meldAan, nepDb, resetDemo, test } from "./helpers";

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
});

test("volgorde van ingrediënten en stappen aanpassen en bewaren", async ({ page, extern }) => {
  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Zelf typen/ }).click();
  await page.getByLabel("Naam van het gerecht").fill("Pannenkoeken");
  const ingr = page.getByLabel(/Ingrediënten — één per regel/);
  await ingr.fill("500 g bloem\n2 eieren\n1 l melk");
  const stappenVeld = page.getByLabel(/Bereiding — één stap per regel/);
  await stappenVeld.fill("Bak de pannenkoeken.\nMeng alles tot een beslag.");

  const ingrLijst = page.getByTestId("volgorde-ingredienten");
  await ingrLijst.getByText("Volgorde van de ingrediënten aanpassen").click();
  // De bovenste kan niet hoger, de onderste niet lager.
  await expect(ingrLijst.getByRole("button", { name: "Zet 500 g bloem hoger" })).toBeDisabled();
  await expect(ingrLijst.getByRole("button", { name: "Zet 1 l melk lager" })).toBeDisabled();
  await ingrLijst.getByRole("button", { name: "Zet 2 eieren hoger" }).click();
  await expect(ingr).toHaveValue("2 eieren\n500 g bloem\n1 l melk");
  // De focus volgt het verplaatste item: met het toetsenbord meteen verder.
  await expect(ingrLijst.getByRole("button", { name: "Zet 2 eieren lager" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(ingr).toHaveValue("500 g bloem\n2 eieren\n1 l melk");
  await expect(ingrLijst.getByText(/2 eieren staat nu op plaats 2 van 3/)).toBeAttached();

  const stapLijst = page.getByTestId("volgorde-stappen");
  await stapLijst.getByText("Volgorde van de stappen aanpassen").click();
  await stapLijst.getByRole("button", { name: "Zet Meng alles tot een beslag. hoger" }).click();
  await expect(stappenVeld).toHaveValue("Meng alles tot een beslag.\nBak de pannenkoeken.");

  expect(await axeErnstig(page)).toEqual([]);
  const klein = (await kleineDoelen(page)).filter((d) => /Zet .* (hoger|lager)/.test(d));
  expect(klein).toEqual([]);

  await page.getByRole("button", { name: "Klaar", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Klopt alles?" })
    .getByRole("button", { name: "Bewaren" })
    .click();
  await expect(page).toHaveURL(/\/recepten\/[0-9a-f-]{36}$/);
  const db = await nepDb();
  const recept = (db.recipes ?? []).find((r) => r["title"] === "Pannenkoeken");
  expect(recept?.["instructions"]).toEqual(["Meng alles tot een beslag.", "Bak de pannenkoeken."]);
  const namen = (db.recipe_ingredients ?? [])
    .filter((i) => i["recipe_id"] === recept?.["id"])
    .sort((a, b) => Number(a["position"]) - Number(b["position"]))
    .map((i) => i["name"]);
  expect(namen).toEqual(["bloem", "eieren", "melk"]);
  void extern;
});

// BUG-238 (M7): Bewaren wachtte op de sfeerfoto (een AI-beeld duurt tot ±30 s) en op het
// herladen van de lijsten. Een trage fotodienst mag je nooit op "Klopt alles?" laten staan.
test("bewaren gaat meteen verder, ook als de sfeerfoto traag is", async ({ page, extern }) => {
  let fotoGevraagd = false;
  await page.route("**/_serverFn/**", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    let naam = "";
    try {
      naam = Buffer.from(decodeURIComponent(id), "base64").toString("utf8");
    } catch {
      /* geen base64 */
    }
    if (naam.includes("gerechtFoto")) {
      fotoGevraagd = true;
      // Langer dan de wachttijd hieronder: de oude code bleef hier hangen.
      await new Promise((r) => setTimeout(r, 15_000));
    }
    await route.fallback().catch(() => undefined);
  });
  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Zelf typen/ }).click();
  await page.getByLabel("Naam van het gerecht").fill("Wentelteefjes");
  await page.getByLabel(/Ingrediënten — één per regel/).fill("4 sneden brood\n2 eieren");
  await page.getByRole("button", { name: "Klaar", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Klopt alles?" })
    .getByRole("button", { name: "Bewaren" })
    .click();
  await expect(page).toHaveURL(/\/recepten\/[0-9a-f-]{36}$/, { timeout: 8_000 });
  await expect(page.getByRole("heading", { name: "Wentelteefjes" })).toBeVisible();
  expect(fotoGevraagd).toBe(true);
  const db = await nepDb();
  expect((db.recipes ?? []).filter((r) => r["title"] === "Wentelteefjes")).toHaveLength(1);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  void extern;
});
