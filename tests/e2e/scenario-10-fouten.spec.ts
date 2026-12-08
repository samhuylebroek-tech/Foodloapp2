/**
 * M9-D scenario 10 — foutafhandeling rond winkels, prijzen en budget: geen netwerk, de (test)winkel
 * antwoordt niet, product niet gevonden, prijs onbekend, mandje mislukt, mandje niet op het account
 * te bewaren, tabel bestaat nog niet (terugval op dit toestel) en twee verschillende weekbudgetten.
 * Nooit "besteld" zonder echte bevestiging, nooit een onbekende prijs als bedrag.
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import {
  axeErnstig,
  expect,
  meldAan,
  nepDb,
  resetDemo,
  seedDb,
  storing,
  test,
  zetKlok,
} from "./helpers";

const TESTWINKEL_STORING = "foodlo:testwinkel-storing";

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 14);
});

const zetStoring = (page: import("@playwright/test").Page, soort: "weg" | "mandje") =>
  page.addInitScript(([k, v]) => window.localStorage.setItem(k!, v!), [TESTWINKEL_STORING, soort]);

test("geen netwerk: mandje en vergelijken zeggen het eerlijk, kopiëren blijft werken", async ({
  page,
  context,
}) => {
  await page.goto("/mandje");
  await expect(page.getByText("Testmodus: nog niet te koop.")).toBeVisible();
  await page.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
  await expect(page.getByTestId("mandje-status")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByTestId("overdragen")).toContainText(
    "Je bent offline. Kopiëren en afdrukken werken gewoon",
  );
  await context.setOffline(false);

  await page.goto("/vergelijken");
  await expect(page.getByTestId("vergelijk-uitkomst")).toBeVisible();
  await context.setOffline(true);
  await expect(
    page.getByText(/Je bent offline\. Dit zijn je laatst bekende prijzen/),
  ).toBeVisible();
  await context.setOffline(false);
});

test("de testwinkel antwoordt niet: lijst blijft, overdracht blijft mogelijk", async ({ page }) => {
  await zetStoring(page, "weg");
  await page.goto("/mandje");
  const weg = page.getByTestId("winkel-weg");
  await expect(weg).toContainText("De testwinkel antwoordt nu niet.");
  await expect(weg).toContainText("Je lijst blijft gewoon werken");
  await expect(weg.getByRole("button", { name: "Kopieer mijn lijst" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Zet in mandje (testmodus)" })).toHaveCount(0);
  expect(await axeErnstig(page)).toEqual([]);
});

test("mandje mislukt: niets besteld, niets bewaard, lijst onveranderd", async ({ page }) => {
  const voor = ((await nepDb()).shopping_items ?? []).length;
  await zetStoring(page, "mandje");
  await page.goto("/mandje");
  await page.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
  await expect(
    page.getByText(
      "Het mandje maken lukte niet. Er is niets besteld en je lijst is niet veranderd.",
    ),
  ).toBeVisible();
  await expect(page.getByTestId("mandje-status")).toHaveCount(0);
  const db = await nepDb();
  expect(db.winkel_mandjes ?? []).toEqual([]);
  expect((db.shopping_items ?? []).length).toBe(voor);
});

test("mandje niet op het account te bewaren: op dit toestel, dat zegt de app", async ({ page }) => {
  await storing({ pad: "/rest/v1/winkel_mandjes", soort: "fout", methode: "POST", keer: 5 });
  await page.goto("/mandje");
  await page.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
  await expect(page.getByText(/Je testmandje staat klaar/)).toBeVisible();
  await expect(page.getByText(/Bewaard op dit toestel/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Je vorige mandjes" })).toContainText("testtotaal");
});

test("product niet gevonden en prijs onbekend: apart getoond, nooit als bedrag", async ({
  page,
}) => {
  await page.goto("/mandje");
  await expect(page.getByRole("region", { name: /Niet gevonden/ })).toContainText("citroen");
  await expect(page.getByText("Geen prijs van de winkel").first()).toBeVisible();

  await page.goto("/vergelijken");
  const delhaize = page.getByTestId("winkel-Delhaize");
  await expect(delhaize).toContainText("Geen prijs voor: citroen");
  await delhaize.getByText("Per product").click();
  const citroen = delhaize.locator("li", { hasText: "citroen" });
  await expect(citroen).toContainText("Prijs onbekend");
  await expect(citroen).not.toContainText("€");
});

test("prijzentabel bestaat nog niet: prijzen op dit toestel, met dat label", async ({ page }) => {
  await storing({ pad: "/rest/v1/prijs_waarnemingen", soort: "ontbreekt", keer: 200 });
  await page.goto("/vergelijken");
  await expect(page.getByRole("note")).toContainText("Je prijzen staan op dit toestel");
  await page.getByLabel("Product", { exact: true }).fill("melk");
  await page.getByLabel("Prijs (in euro)").fill("1,09");
  await page.getByRole("button", { name: "Bewaar deze prijs" }).click();
  await expect(page.getByText(/Bewaard: melk €\s1,09.*\(op dit toestel\)/)).toBeVisible();
  const opToestel = await page.evaluate(
    (uid) => window.localStorage.getItem(`foodlo:eigen-prijzen:${uid}`) ?? "",
    DEMO_USER_ID,
  );
  expect(opToestel).toContain("melk");
});

test("twee verschillende weekbudgetten: de app vraagt welk, niets stil overschreven", async ({
  page,
}) => {
  await seedDb({ planprofiel: [{ user_id: DEMO_USER_ID, weekbudget: 120 }] });
  await page.addInitScript((uid) => {
    window.localStorage.setItem(`foodlo:weekbudget:${uid}`, "80");
    window.localStorage.setItem(`foodlo:weekbudget-basis:${uid}`, "100");
  }, DEMO_USER_ID);
  await page.goto("/budget");
  const keuze = page.getByTestId("budget-keuze");
  await expect(keuze).toContainText("Je weekbudget is op twee plaatsen anders");
  // Zolang je niet kiest, blijft het account staan.
  expect(((await nepDb()).planprofiel ?? [])[0]?.["weekbudget"]).toBe(120);
  expect(await axeErnstig(page)).toEqual([]);
  await keuze.getByRole("button", { name: /Houd €\s80,00 \(dit toestel\)/ }).click();
  await expect(page.getByTestId("budget-keuze")).toHaveCount(0);
  await expect.poll(async () => ((await nepDb()).planprofiel ?? [])[0]?.["weekbudget"]).toBe(80);
  await expect(page.getByTestId("budget-cijfers")).toContainText(/€\s80,00/);
});
