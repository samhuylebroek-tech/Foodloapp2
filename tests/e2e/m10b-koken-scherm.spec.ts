/**
 * M10-B (DEEL 3E) — kookstand in de browser, met een nagebootste Wake Lock en spraak:
 * - met Wake Lock: Foodlo vraagt "screen" aan, geen tip; bij stoppen wordt het vrijgegeven;
 * - zonder Wake Lock: een nette tip ("zet de schermvergrendeling even uit"), koken werkt gewoon;
 * - zonder spraakherkenning: geen spraakknop, de knoppen blijven (terugval);
 * - hervatten na herladen staat in kookstand.spec ("Verder koken bij stap 3").
 * Bewijst het gedrag in Chromium met nagebootste API's; geen echt toestel, geen echte microfoon.
 */
import { axeErnstig, expect, meldAan, resetDemo, test } from "./helpers";
import { m10bBeeld, m10bThema } from "./m10b-beeld";

const STOOFVLEES = "/recepten/aaaaaaaa-0000-4000-8000-000000000001";
const TIP = "Tip: zet de automatische schermvergrendeling even uit tijdens het koken.";

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await m10bThema(page);
  await meldAan(page);
});

async function begin(page: import("@playwright/test").Page, voorStart?: () => Promise<void>) {
  await page.goto(STOOFVLEES);
  await page.getByRole("button", { name: "Start koken" }).first().click();
  await expect(page.getByRole("button", { name: "Begin met koken" })).toBeVisible();
  // De tip staat bij de voorbereiding ("Neem eerst alles wat je nodig hebt").
  if (voorStart) await voorStart();
  await page.getByRole("button", { name: "Begin met koken" }).click();
  await expect(page.getByText("Stap 1 van 6")).toBeVisible();
}

test("met Wake Lock: scherm blijft aan, geen tip; na het koken vrijgegeven", async ({
  page,
  extern,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __wl: { aangevraagd: number; vrij: number } };
    w.__wl = { aangevraagd: 0, vrij: 0 };
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: {
        request: async (soort: string) => {
          if (soort === "screen") w.__wl.aangevraagd++;
          return {
            released: false,
            release: async () => {
              w.__wl.vrij++;
            },
            addEventListener() {},
          };
        },
      },
    });
  });
  await begin(page, async () => {
    await expect(page.getByText(TIP)).toHaveCount(0);
  });
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __wl: { aangevraagd: number } }).__wl.aangevraagd,
      ),
    )
    .toBeGreaterThan(0);
  // Chromium kent spraakherkenning: de knop staat er (luisteren pas na toestemming).
  await expect(
    page.getByTestId("kookstand-spraak").getByRole("button", { name: "Bedien met je stem" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Volgende" }).click();
  await expect(page.getByText("Stap 2 van 6")).toBeVisible();
  // Stoppen met koken (knop "Stoppen", dan bevestigen) geeft het scherm vrij.
  await page.getByRole("button", { name: "Stoppen" }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Stoppen" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __wl: { vrij: number } }).__wl.vrij))
    .toBeGreaterThan(0);
  expect(extern).toEqual([]);
});

test("zonder Wake Lock en zonder spraak: nette tip, koken met knoppen werkt", async ({
  page,
  extern,
}) => {
  await page.addInitScript(() => {
    // Zoals een browser zonder Wake Lock: de eigenschap bestaat niet.
    delete (Navigator.prototype as unknown as Record<string, unknown>)["wakeLock"];
    const w = window as unknown as Record<string, unknown>;
    w["SpeechRecognition"] = undefined;
    w["webkitSpeechRecognition"] = undefined;
  });
  await begin(page, async () => {
    await expect(page.getByText(TIP)).toBeVisible();
    await m10bBeeld(page, "m10b-kookstand-tip", page.getByText(TIP).locator(".."));
  });
  // Geen spraakknop zonder spraakherkenning; de knoppen blijven.
  await expect(page.getByTestId("kookstand-spraak")).toHaveCount(0);
  await page.getByRole("button", { name: "Volgende" }).click();
  await expect(page.getByText("Stap 2 van 6")).toBeVisible();
  await page.getByRole("button", { name: "Vorige" }).click();
  await expect(page.getByText("Stap 1 van 6")).toBeVisible();
  expect(await axeErnstig(page)).toEqual([]);
  expect(extern).toEqual([]);
});
