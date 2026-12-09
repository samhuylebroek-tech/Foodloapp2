/**
 * M9 C-01 — De kringloop als één keten, tegen de nep-Supabase met demogegevens:
 * porties → ingrediënten → lijst → kost (met prijslabel) → mandje; recept uit de week → lijst en
 * mandje; ingrediënt vervangen → hoeveelheid en kost opnieuw; voorraad → niet opnieuw kopen;
 * allergie → nergens onveilig (planner, lijst-voorstel, goedkoper-voorstel, assistent);
 * C-10: "Wat kost mijn week?" in de assistent = zelfde getal en label als Week.
 * Elke stap kijkt naar de databank (nepDb) én naar wat de gebruiker ziet. Geen echte winkel.
 */
import type { Page } from "@playwright/test";
import { euro, schatLijst } from "../../src/lib/budget";
import { toonBelgischeMaat } from "../../src/lib/ingredienten";
import {
  axeErnstig,
  expect,
  meldAan,
  nepDb,
  resetDemo,
  seedDb,
  test,
  voorraadBijhouden,
  zetKlok,
} from "./helpers";

const MARIE = "11111111-1111-4111-8111-111111111111";
const R = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const STOOFVLEES = R(1);
const PLAN_VANDAAG = "cccccccc-0000-4000-8000-000000000000"; // Stoofvlees met frietjes
const LIJST = "22222222-2222-4222-8222-222222222222";
const NEP = "http://127.0.0.1:54439/rest/v1";
const MET_GLUTEN = [
  "Stoofvlees met frietjes",
  "Witloof met hesp en kaassaus",
  "Spaghetti bolognese",
];

type Regel = {
  id: string;
  name: string;
  quantity: number | null;
  unit: string;
  checked: boolean;
  recipe_id: string | null;
  list_id: string;
};

test.describe.configure({ timeout: 180_000 });

const tabel = async (t: string) => (await nepDb())[t] ?? [];
const lijst = async () =>
  ((await tabel("shopping_items")) as unknown as Regel[]).filter((i) => i.list_id === LIJST);
const vanStoofvlees = async (naam: string) =>
  (await lijst()).find((i) => i.recipe_id === STOOFVLEES && i.name === naam && !i.checked);
const personen = async () =>
  (await tabel("meal_plan")).find((p) => p["id"] === PLAN_VANDAAG)?.["personen"];

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await zetKlok(page, 14);
});

async function weekmenu(page: Page) {
  await page.goto("/planner");
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await expect(page.getByRole("heading", { name: "Weekmenu" })).toBeVisible({ timeout: 60_000 });
}

async function planActie(page: Page, gerecht: string, menu: string) {
  await expect(async () => {
    if (!(await page.getByRole("menu").isVisible()))
      await page
        .getByRole("button", { name: `Acties voor ${gerecht}` })
        .filter({ visible: true })
        .first()
        .click();
    await expect(page.getByRole("menuitem", { name: menu })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByRole("menuitem", { name: menu }).click();
}

/** "Wie eet mee?" op het stoofvlees van vandaag: Gust aan of uit (4 ↔ 3 porties). */
async function gustWissel(page: Page, verwacht: number) {
  await planActie(page, "Stoofvlees met frietjes", "Wie eet mee?");
  const blad = page.getByRole("dialog", { name: "Wie eet mee?" });
  await blad
    .getByRole("group", { name: "Wie eet mee: Stoofvlees met frietjes" })
    .getByRole("button", { name: "Gust" })
    .click();
  await expect.poll(personen).toBe(verwacht);
  await page.keyboard.press("Escape");
  await expect(blad).toBeHidden();
}

/** De kost op de lijst (scherm) = schatLijst op de open regels uit de databank. */
async function kostKlopt(page: Page) {
  await page.goto("/boodschappen");
  const regels = (await lijst()).filter((i) => !i.checked);
  const verwacht = schatLijst(regels);
  const zin = page.getByText(/nog te kopen: €/).first();
  await expect(zin).toContainText(`nog te kopen: ${euro(verwacht.totaal)}`);
  // Het prijslabel staat in dezelfde zin (D-02): richtprijzen, nooit "winkelprijs".
  await expect(page.locator('[data-prijslabel="geschat"]').first()).toBeVisible();
  await expect(zin).toContainText("richtprijzen, geen winkelprijzen");
  return verwacht.totaal;
}

/** Het testmandje toont dezelfde regel (hoeveelheid + naam) als de lijst. */
async function inMandje(page: Page, regel: Pick<Regel, "name" | "quantity" | "unit">) {
  await page.goto("/mandje");
  await expect(page.getByText("Lijst:")).toContainText("Boodschappen");
  await expect(page.getByText("Testmodus: nog niet te koop.")).toBeVisible();
  const tekst = [toonBelgischeMaat(regel.quantity, regel.unit), regel.name]
    .filter(Boolean)
    .join(" ");
  await expect(page.locator("main")).toContainText(tekst);
}

test("porties → ingrediënten → lijst → kost (met label) → mandje, en terug", async ({
  page,
  extern,
}) => {
  await meldAan(page);
  await weekmenu(page);
  // Gust eet niet mee: 4 → 3 porties. De lijst volgt het gerecht (automatisch, beslissing 5).
  await gustWissel(page, 3);
  await expect.poll(async () => (await vanStoofvlees("boter"))?.quantity).toBeTruthy();
  const boter3 = (await vanStoofvlees("boter"))!;
  const friet3 = (await vanStoofvlees("frietaardappelen"))!;
  const kost3 = await kostKlopt(page);
  await inMandje(page, boter3);

  // Gust eet toch mee: 3 → 4 porties. Het gerecht vraagt 30 g boter voor 4 (de lijstregel telt
  // ook de boter van het witloof later deze week mee): + 7,5 g. Frietaardappelen × 4/3.
  await weekmenu(page);
  await gustWissel(page, 4);
  await expect
    .poll(async () => (await vanStoofvlees("boter"))?.quantity ?? 0)
    .toBeCloseTo(boter3.quantity! + 7.5, 1);
  const friet4 = (await vanStoofvlees("frietaardappelen"))!;
  expect(friet4.quantity!).toBeCloseTo((friet3.quantity! * 4) / 3, 1);
  // Nooit een dubbele regel voor hetzelfde product.
  const namen = (await lijst()).filter((i) => !i.checked).map((i) => i.name);
  expect(new Set(namen).size).toBe(namen.length);
  // Kost: zelfde bron, nu hoger; mandje: de nieuwe hoeveelheid.
  const kost4 = await kostKlopt(page);
  expect(kost4).toBeGreaterThan(kost3);
  await inMandje(page, (await vanStoofvlees("boter"))!);
  expect(await axeErnstig(page)).toEqual([]);
  expect(extern).toEqual([]);
});

test("recept uit de week → lijst en mandje passen aan (eigen regels blijven)", async ({ page }) => {
  await meldAan(page);
  await weekmenu(page);
  await gustWissel(page, 3);
  await expect.poll(async () => (await vanStoofvlees("boter"))?.quantity).toBeTruthy();
  const eigenVoor = (await lijst())
    .filter((i) => !i.recipe_id)
    .map((i) => i.name)
    .sort();

  await planActie(page, "Stoofvlees met frietjes", "Uit planning halen");
  await expect(page.getByText(/Stoofvlees met frietjes uit je weekmenu · lijst: /)).toBeVisible();
  await expect
    .poll(async () => (await tabel("meal_plan")).some((p) => p["id"] === PLAN_VANDAAG))
    .toBe(false);
  // Alles van het stoofvlees is van de lijst; wat je zelf toevoegde blijft staan.
  await expect
    .poll(async () => (await lijst()).filter((i) => i.recipe_id === STOOFVLEES).length)
    .toBe(0);
  expect(
    (await lijst())
      .filter((i) => !i.recipe_id)
      .map((i) => i.name)
      .sort(),
  ).toEqual(eigenVoor);
  // Boter blijft, maar alleen nog voor het witloof (40 g); frietaardappelen zijn weg.
  const boter = (await lijst()).find((i) => i.name === "boter" && !i.checked);
  expect(boter?.quantity).toBe(40);
  await kostKlopt(page);
  await inMandje(page, boter!);
  await expect(page.locator("main")).not.toContainText("frietaardappelen");
  await expect(page.locator("main")).not.toContainText("peperkoek");
});

test("ingrediënt vervangen in een gepland recept → lijst en kost opnieuw berekend (BUG-251)", async ({
  page,
}) => {
  await meldAan(page);
  await weekmenu(page);
  await gustWissel(page, 3);
  await expect.poll(async () => (await vanStoofvlees("boter"))?.quantity).toBeTruthy();
  const kostVoor = await kostKlopt(page);

  // Boter vervangen door zonnebloemolie in het recept zelf.
  await page.goto(`/recepten/${STOOFVLEES}/bewerken`);
  const ingr = page.getByLabel(/Ingrediënten — één per regel/);
  await expect(ingr).toHaveValue(/boter/, { timeout: 60_000 });
  const regels = (await ingr.inputValue()).split("\n");
  expect(regels.filter((r) => /\bboter\b/.test(r))).toHaveLength(1);
  await ingr.fill(regels.map((r) => (/\bboter\b/.test(r) ? "3 el zonnebloemolie" : r)).join("\n"));
  await page
    .getByRole("button", { name: /^(Klaar|Bewaren)$/ })
    .filter({ visible: true })
    .first()
    .click();
  const controle = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Klopt alles?" }) });
  if (await controle.isVisible().catch(() => false))
    await controle.getByRole("button", { name: "Bewaren", exact: true }).click();
  await expect(page.getByText(/Recept opgeslagen · lijst: .*erbij/)).toBeVisible();

  // Boter: alleen nog wat het witloof nodig heeft (40 g), niet meer voor het stoofvlees.
  await expect
    .poll(async () => (await lijst()).find((i) => i.name === "boter" && !i.checked)?.quantity)
    .toBe(40);
  expect(await vanStoofvlees("boter")).toBeUndefined();
  await expect.poll(async () => (await vanStoofvlees("zonnebloemolie"))?.quantity).toBeTruthy();
  // 3 el voor het recept (4 porties) → 3 porties = 2,25 el.
  expect((await vanStoofvlees("zonnebloemolie"))!.quantity).toBeCloseTo(2.25, 2);
  const kostNa = await kostKlopt(page);
  expect(kostNa).not.toBe(kostVoor);
});

test("voorraad in huis → niet opnieuw kopen (lijst en kost)", async ({ page }) => {
  await voorraadBijhouden(page);
  // Alleen de regels van het gerecht tellen: Maries eigen lijst begint leeg.
  await fetch(`${NEP}/shopping_items?list_id=eq.${LIJST}`, { method: "DELETE" });
  await meldAan(page);
  await weekmenu(page);
  await gustWissel(page, 3);
  await expect.poll(async () => (await vanStoofvlees("frietaardappelen"))?.quantity).toBeTruthy();
  // Rundvlees (1 kg) en uien (4) liggen in de voorraad: niet op de lijst.
  const namen = (await lijst()).map((i) => i.name.toLowerCase());
  expect(namen.some((n) => n.includes("rundvlees"))).toBe(false);
  expect(namen.some((n) => /\buien?\b|\bajuin/.test(n))).toBe(false);
  await kostKlopt(page);
});

test("allergie → nergens onveilig: planner, assistent, goedkoper-voorstel en lijst-voorstel", async ({
  page,
  extern,
}) => {
  // Op de lijst: parmezaan (goedkoper alternatief zou Grana Padano zijn: ei en melk).
  await seedDb({
    shopping_items: [
      {
        id: "ffffffff-0000-4000-8000-0000000000a1",
        user_id: MARIE,
        list_id: LIJST,
        name: "parmezaan",
        quantity: 200,
        unit: "g",
        checked: false,
        recipe_id: null,
        note: null,
        created_at: new Date().toISOString(),
      },
    ],
  });
  await meldAan(page);
  // Zonder allergie stelt Lijst slimmer Grana Padano voor (zo weten we dat de controle iets meet).
  await page.goto("/boodschappen");
  await page
    .getByRole("button", { name: /Maak mijn lijst slimmer/ })
    .first()
    .click();
  const zonder = page.getByRole("dialog", { name: "Maak mijn lijst slimmer" });
  await expect(zonder).toContainText(/Grana Padano/);
  await page.keyboard.press("Escape");
  await page.goto("/mijn-voeding");
  await page.getByRole("button", { name: "Gluten", exact: true }).click();
  await page.getByRole("button", { name: "Eieren", exact: true }).click();
  await page.getByRole("button", { name: "Bewaren", exact: true }).click();
  await page.getByRole("button", { name: "Ja, bewaar op mijn account" }).click();
  await expect(page.getByText(/Bewaard op je account/)).toBeVisible();

  // 1. Planner: voorstellen voor volgende week zonder gluten.
  await weekmenu(page);
  const weekKnop = page.getByRole("button", { name: /— kies een week in de kalender$/ });
  await expect(async () => {
    if ((await weekKnop.innerText()).startsWith("Deze week"))
      await page.getByRole("button", { name: "Volgende week", exact: true }).click();
    expect(await weekKnop.innerText()).toMatch(/^Volgende week/);
  }).toPass({ timeout: 30_000 });
  const kaart = page.getByRole("region", { name: "Vul aan met voorstellen" });
  await expect(kaart.getByRole("button", { name: /^Plan / }).first()).toBeVisible({
    timeout: 30_000,
  });
  const titels = await kaart
    .getByRole("button", { name: /^Plan / })
    .evaluateAll((els) =>
      els.map((e) => (e.getAttribute("aria-label") ?? "").replace(/^Plan (.*) op .*$/, "$1")),
    );
  expect(titels.length).toBeGreaterThan(0);
  for (const t of MET_GLUTEN) expect(titels).not.toContain(t);

  // 2 + 3. Assistent: een week maken en de week goedkoper maken — nooit een gerecht met gluten erbij.
  await page.goto("/assistent?van=week");
  for (const zin of ["Plan volgende week goedkoop", "Maak mijn week goedkoper"]) {
    const veld = page.getByRole("textbox", { name: "Of typ zelf je vraag" });
    await veld.fill(zin);
    await page.getByRole("button", { name: "Vraag", exact: true }).click();
    const voorstel = page.locator("[data-voorstel]").last();
    await expect(voorstel.getByRole("heading").first()).toBeVisible({ timeout: 30_000 });
    const nieuw = await voorstel
      .locator('ul[aria-label="Wat er verandert in je weekmenu"] li strong')
      .allInnerTexts();
    for (const t of MET_GLUTEN) expect(nieuw, zin).not.toContain(t);
    const ideeen = await voorstel.getByRole("list", { name: "Ideeën uit je recepten" }).count();
    if (ideeen) {
      const ideeTekst = await voorstel
        .getByRole("list", { name: "Ideeën uit je recepten" })
        .innerText();
      for (const t of MET_GLUTEN) expect(ideeTekst, zin).not.toContain(t);
    }
  }

  // 4. Lijst-voorstel (Maak mijn lijst slimmer): geen Grana Padano bij een eiallergie (BUG-250).
  await page.goto("/boodschappen");
  await page
    .getByRole("button", { name: /Maak mijn lijst slimmer/ })
    .first()
    .click();
  const slim = page.getByRole("dialog", { name: "Maak mijn lijst slimmer" });
  await expect(slim).toBeVisible();
  // Het voorstel is geladen (de winkelvolgorde staat er) maar zonder Grana Padano.
  await expect(slim.getByRole("region", { name: "Volgorde van je winkel" })).toBeVisible();
  await expect(slim).not.toContainText(/Grana Padano/i);
  expect(extern).toEqual([]);
});

test("C-10: 'Wat kost mijn week?' = zelfde getal en label als het Week-scherm", async ({
  page,
}) => {
  await meldAan(page);
  await weekmenu(page);
  const week = page.getByRole("region", { name: "Budget deze week" });
  await expect(week).toContainText("Geschatte kost:");
  const kop = (await week.getByText(/^Geschatte kost:/).innerText()).trim();
  expect(kop).toMatch(/^Geschatte kost: €\s\d+,\d\d/);

  await page.goto("/assistent?van=week");
  const veld = page.getByRole("textbox", { name: "Of typ zelf je vraag" });
  await veld.fill("Wat kost mijn week?");
  await page.getByRole("button", { name: "Vraag", exact: true }).click();
  const voorstel = page.locator("[data-voorstel]").last();
  await expect(voorstel.getByRole("heading", { name: "Wat kost je week?" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(voorstel).toContainText(kop);
  await expect(voorstel).toContainText("Schatting met vaste richtprijzen, geen winkelprijzen");
  await expect(voorstel.locator('[data-prijslabel="geschat"]')).toHaveText("Schatting");
  // Alleen lezen: geen "Doe maar", wel de weg naar het budgetoverzicht.
  await expect(voorstel.getByRole("button", { name: "Doe maar" })).toHaveCount(0);
  await voorstel.getByRole("link", { name: "Open het budgetoverzicht" }).click();
  await expect(page).toHaveURL(/\/budget/);
});
