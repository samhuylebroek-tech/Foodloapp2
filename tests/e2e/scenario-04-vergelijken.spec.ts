/**
 * M9-D scenario 4 — winkels vergelijken met eigen prijzen (nepgegevens): een eerlijke winnaar
 * alleen met genoeg gemeenschappelijke prijzen, "te weinig gegevens" anders, een prijs invullen,
 * een voorkeurswinkel kiezen en de gezinslijst per product verdelen (met ongedaan maken).
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import { axeErnstig, expect, meldAan, nepDb, resetDemo, seedDb, test, zetKlok } from "./helpers";
import { grootDuidelijk, inhoudTeBreed } from "./hulp-scenario";

const GEZINSLIJST = "c9c9c9c9-0000-4000-8000-000000000000";
const dag = (terug: number) => new Date(Date.now() - terug * 86400000).toISOString().slice(0, 10);

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 14);
});

test("vergelijken: Colruyt goedkoopst; met Albert Heijn te weinig gegevens; prijs invullen", async ({
  page,
}) => {
  await page.goto("/boodschappen");
  await page.getByRole("link", { name: "Vergelijk winkels" }).first().click();
  await expect(page).toHaveURL(/\/vergelijken/);
  await expect(page.getByRole("note")).toContainText("Geen enkele winkel deelt haar prijzen");

  const keuze = page.getByRole("group", { name: "Welke winkels vergelijk je?" });
  await expect(keuze.getByRole("button", { name: "Colruyt" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(keuze.getByRole("button", { name: "Delhaize" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const uitkomst = page.getByTestId("vergelijk-uitkomst");
  await expect(uitkomst.getByRole("status")).toContainText("Colruyt is het goedkoopst voor de 5");
  await expect(page.getByTestId("winkel-Delhaize")).toContainText("Geen prijs voor: citroen");
  await expect(page.getByTestId("winkel-Colruyt")).toContainText("Jouw prijs");
  expect(await axeErnstig(page)).toEqual([]);

  // Albert Heijn erbij: maar 2 van de 6 producten overal gekend → geen winnaar.
  await keuze.getByRole("button", { name: "Albert Heijn" }).click();
  await expect(page.getByTestId("te-weinig")).toContainText("Er is dus geen winnaar");
  await expect(page.getByRole("button", { name: /\(goedkoopste\)/ })).toHaveCount(0);
  // Prijzen van 80 dagen oud: "Oudere prijs", nooit als actuele winkelprijs.
  await expect(page.getByTestId("winkel-Albert Heijn")).toContainText("Oudere prijs");
  await keuze.getByRole("button", { name: "Albert Heijn" }).click();
  await expect(page.getByTestId("te-weinig")).toHaveCount(0);

  // Zelf een prijs invullen (vergevingsgezind), met ongedaan maken.
  await page.getByLabel("Product", { exact: true }).fill("citroen");
  await page.getByLabel("Winkel", { exact: true }).selectOption("Delhaize");
  await page.getByLabel("Prijs (in euro)").fill("gratis");
  await page.getByRole("button", { name: "Bewaar deze prijs" }).click();
  await expect(page.locator("#prijs-fout")).toBeVisible();
  await page.getByLabel("Prijs (in euro)").fill("0,39");
  await page.getByRole("button", { name: "Bewaar deze prijs" }).click();
  await expect(page.getByText(/Bewaard: citroen €\s0,39 bij Delhaize/)).toBeVisible();
  await expect(page.getByTestId("winkel-Delhaize")).not.toContainText("Geen prijs voor");
  await expect(uitkomst.getByRole("status")).toContainText("goedkoopst voor de 6");
  await expect
    .poll(async () =>
      ((await nepDb()).prijs_waarnemingen ?? []).some(
        (r) => r["product"] === "citroen" && r["winkel"] === "Delhaize" && r["prijs_cent"] === 39,
      ),
    )
    .toBe(true);

  // Voorkeurswinkel kiezen.
  await page.getByRole("button", { name: "Kies Colruyt (goedkoopste)" }).click();
  await expect(page.getByText("Colruyt is nu je voorkeurswinkel.")).toBeVisible();
  await expect
    .poll(async () =>
      ((await nepDb()).stores ?? []).some((r) => r["naam"] === "Colruyt" && r["voorkeur"] === true),
    )
    .toBe(true);
});

test("gezinslijst verdelen: per product de goedkoopste winkel, en ongedaan maken", async ({
  page,
}) => {
  await page.addInitScript(
    ([uid, lijst]) => window.localStorage.setItem(`foodlo:actieve-lijst:${uid}`, lijst!),
    [DEMO_USER_ID, GEZINSLIJST],
  );
  // Prijzen voor de producten op de gezinslijst: appels goedkoper bij Delhaize, de rest bij Colruyt.
  await seedDb({
    prijs_waarnemingen: [
      ["Colruyt", "volkorenbrood", 240, null, ""],
      ["Colruyt", "appels", 45, null, ""],
      ["Colruyt", "jonge kaas", 1290, 1, "kg"],
      ["Delhaize", "volkorenbrood", 260, null, ""],
      ["Delhaize", "appels", 39, null, ""],
      ["Delhaize", "jonge kaas", 1390, 1, "kg"],
    ].map(([winkel, product, prijs_cent, hoeveelheid, eenheid], i) => ({
      id: `a9300000-0040-4000-8000-0000000000${10 + i}`,
      user_id: DEMO_USER_ID,
      product,
      sleutel: product,
      winkel,
      prijs_cent,
      hoeveelheid,
      eenheid,
      waargenomen_op: dag(2),
      bron: "eigen",
    })),
  });
  const winkelVan = async (naam: string) => {
    const db = await nepDb();
    const item = (db.shopping_items ?? []).find(
      (i) => i["list_id"] === GEZINSLIJST && i["name"] === naam,
    );
    return (db.lijst_toewijzingen ?? []).find((t) => t["item_id"] === item?.["id"])?.["winkel"];
  };
  expect(await winkelVan("volkorenbrood")).toBe("Bakker");

  await page.goto("/vergelijken");
  await expect(page.getByTestId("vergelijk-uitkomst").getByRole("status")).toContainText(
    "Colruyt is het goedkoopst",
  );
  await page
    .getByRole("button", { name: "Verdeel: per product de goedkoopste winkel op je lijst" })
    .click();
  await expect(page.getByText(/Bij 3 producten staat nu de goedkoopste winkel/)).toBeVisible();
  await expect.poll(() => winkelVan("appels")).toBe("Delhaize");
  await expect.poll(() => winkelVan("volkorenbrood")).toBe("Colruyt");

  await page.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect.poll(() => winkelVan("volkorenbrood")).toBe("Bakker");
});

test("vergelijken met Extra duidelijk + tekst 200 %, winkels kiezen met het toetsenbord", async ({
  page,
}) => {
  await grootDuidelijk(page);
  await page.goto("/vergelijken");
  const ah = page
    .getByRole("group", { name: "Welke winkels vergelijk je?" })
    .getByRole("button", { name: "Albert Heijn" });
  await ah.focus();
  await page.keyboard.press("Enter");
  await expect(ah).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("te-weinig")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(ah).toHaveAttribute("aria-pressed", "false");
  expect(await inhoudTeBreed(page)).toEqual([]);
  expect(await axeErnstig(page)).toEqual([]);
});
