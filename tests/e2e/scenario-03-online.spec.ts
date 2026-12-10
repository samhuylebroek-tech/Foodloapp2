/**
 * M9-D scenario 3 — online boodschappen tot aan de overdracht: lijst → testmandje (productkeuze,
 * prijs per kilo, overschot, TEST-label) → overdracht (kopiëren, afdrukken, webwinkel openen) →
 * status en geschiedenis. Foodlo bestelt nooit zelf en zegt nooit "besteld". Er vertrekt geen
 * verkeer naar een winkel: externe verzoeken zijn geblokkeerd en de webwinkel-link opent niet echt.
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import { axeErnstig, expect, meldAan, nepDb, resetDemo, test, zetKlok } from "./helpers";
import { grootDuidelijk, inhoudTeBreed, klikZonderOpenen } from "./hulp-scenario";

const GEZINSLIJST = "c9c9c9c9-0000-4000-8000-000000000000";

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 14);
  // Klembord en afdrukvenster nabootsen: de test leest wat de app kopieerde.
  await page.addInitScript(() => {
    const w = window as unknown as { __klembord: string; __afgedrukt: number };
    w.__klembord = "";
    w.__afgedrukt = 0;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (t: string) => {
          w.__klembord = t;
        },
      },
    });
    window.print = () => {
      w.__afgedrukt += 1;
    };
  });
});

/** Geen enkele tekst op het scherm zegt dat iets besteld of geplaatst is. */
async function nooitBesteld(page: import("@playwright/test").Page) {
  const tekst = await page.locator("main").innerText();
  expect(tekst.replace(/niets besteld/gi, "")).not.toMatch(/\bbesteld\b|geplaatst/i);
}

test("lijst → testmandje → overdracht naar een webwinkel, zonder ooit 'besteld'", async ({
  page,
}) => {
  await page.goto("/boodschappen");
  await page.getByRole("link", { name: /Stuur naar winkel \(testmodus\)/ }).click();
  await expect(page).toHaveURL(/\/mandje/);
  await expect(page.getByText("Lijst:")).toContainText("Boodschappen");
  await expect(page.getByText("Testmodus: nog niet te koop.")).toBeVisible();
  // Testprijzen zijn overal duidelijk verzonnen, en er is een prijs per kilo of liter.
  await expect(page.getByText("Testprijs (verzonnen)").first()).toBeVisible();
  await expect(page.getByText(/€\s\d+,\d\d per (kilo|liter)/).first()).toBeVisible();

  // Productkeuze volgens een voorkeur (bio): de keuze blijft na herladen niet als "besteld" staan.
  await page.getByLabel("Welke producten kiest Foodlo voor je?").selectOption("bio");
  await expect(page.getByLabel("Welke producten kiest Foodlo voor je?")).toHaveValue("bio");
  expect(await axeErnstig(page)).toEqual([]);
  await nooitBesteld(page);

  await page.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
  await expect(page.getByText(/Je testmandje staat klaar \(kenmerk TEST-\d{6}\)/)).toBeVisible();
  await expect(page.getByTestId("mandje-status")).toContainText("Testmandje: niets besteld");
  await nooitBesteld(page);

  // Overdracht: kopiëren (zonder prijzen), afdrukken, webwinkel openen.
  const overdragen = page.getByTestId("overdragen");
  await overdragen.getByRole("button", { name: "Kopieer mijn lijst" }).click();
  await expect(page.getByText("Je lijst staat op het klembord.")).toBeVisible();
  const kopie = await page.evaluate(() => (window as unknown as { __klembord: string }).__klembord);
  expect(kopie).toContain("Boodschappen");
  expect(kopie).toMatch(/Je bestelt en betaalt zelf bij de winkel\.$/);
  expect(kopie).not.toMatch(/€/);

  await overdragen.getByRole("button", { name: "Druk af" }).click();
  await expect(page.getByTestId("afdrukversie")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __afgedrukt: number }).__afgedrukt))
    .toBe(1);

  await overdragen.getByLabel("Bij welke winkel bestel je?").selectOption({ label: "Delhaize" });
  const link = overdragen.getByRole("link", { name: "Open de webwinkel van Delhaize" });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link).toHaveAttribute("href", /^https:\/\/[^/]*delhaize\.be/);
  await klikZonderOpenen(page, "Open de webwinkel van Delhaize");
  await expect(page.getByTestId("mandje-status")).toContainText("Delhaize");
  await expect(page.getByTestId("mandje-status")).toContainText(/je bestelt zelf/);
  await nooitBesteld(page);

  // Het mandje is bewaard (account), met de status; na herladen in "Je vorige mandjes".
  await expect
    .poll(async () => ((await nepDb()).winkel_mandjes ?? []).length)
    .toBeGreaterThanOrEqual(1);
  await page.reload();
  const vorige = page.getByRole("region", { name: "Je vorige mandjes" });
  await expect(vorige).toContainText("testtotaal");
  await expect(vorige).toContainText(/Delhaize/);
  await nooitBesteld(page);
});

test("BUG-243: het mandje volgt de actieve lijst (niet altijd de eerste)", async ({ page }) => {
  await page.addInitScript(
    ([uid, lijst]) => window.localStorage.setItem(`foodlo:actieve-lijst:${uid}`, lijst!),
    [DEMO_USER_ID, GEZINSLIJST],
  );
  await page.goto("/mandje");
  await expect(page.getByText("Lijst:")).toContainText("Gezinslijst");
});

test("overdracht met Extra duidelijk + tekst 200 % en alleen het toetsenbord", async ({ page }) => {
  // BUG-262: het mandje herrenderde eindeloos ("Maximum update depth exceeded"); daardoor kwam de
  // klembordmelding onder belasting soms te laat. Geen enkele zo'n fout meer toegestaan.
  const lussen: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /Maximum update depth/.test(m.text())) lussen.push(m.text());
  });
  await grootDuidelijk(page);
  await page.goto("/mandje");
  await expect(page.getByText("Testmodus: nog niet te koop.")).toBeVisible();
  const knop = page.getByRole("button", { name: "Zet in mandje (testmodus)" });
  await knop.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("mandje-status")).toContainText("Testmandje: niets besteld");
  // De app zet de focus (na 50 ms) op de bevestiging. Eerst daarop wachten: anders kon die
  // verplaatsing onder belasting ná onze focus komen en ging Enter naar de bevestiging (BUG-263).
  await expect(
    page.getByRole("status").filter({ hasText: "Je testmandje staat klaar" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Kopieer mijn lijst" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Je lijst staat op het klembord.")).toBeVisible();
  expect(await inhoudTeBreed(page)).toEqual([]);
  await page.waitForTimeout(800);
  expect(await axeErnstig(page)).toEqual([]);
  expect(lussen).toEqual([]);
});
