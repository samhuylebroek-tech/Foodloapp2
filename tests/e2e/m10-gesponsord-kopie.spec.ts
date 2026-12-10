/**
 * M10 D-01 (P0) — het label "Gesponsord" + partnernaam blijft bij kopiëren, delen en afdrukken.
 * Nep-databank, verzonnen partner (Boerderij Hoeve Groen) en verzonnen campagne.
 * De kopie heeft een nieuw id zonder campagne: haar label komt uit het systeemlabel
 * (`src/lib/sponsor-herkomst.ts`), dus het blijft ook als de campagne stopt.
 */
import { expect, meldAan, resetDemo, test } from "./helpers";

test.describe.configure({ timeout: 150_000 });

const POMPOEN = "/recepten/a7a7a7a7-0000-4000-8000-000000000005";
const PARTNER = "In samenwerking met Boerderij Hoeve Groen";

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await page.addInitScript(() => {
    const w = window as unknown as { __klembord: string };
    w.__klembord = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (t: string) => {
          w.__klembord = t;
        },
        readText: async () => w.__klembord,
      },
    });
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
  });
  await meldAan(page);
});

async function klembord(page: import("@playwright/test").Page) {
  return page.evaluate(() => (window as unknown as { __klembord: string }).__klembord);
}

test("D-01: delen als tekst draagt 'Gesponsord' en de partner", async ({ page }) => {
  await page.goto(POMPOEN);
  await expect(page.getByTestId("gesponsord-label").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Delen" }).first().click();
  const venster = page.getByRole("dialog", { name: "Recept delen" });
  await expect(venster.getByTestId("deel-gesponsord")).toContainText("Gesponsord");
  await expect(venster.getByTestId("deel-gesponsord")).toContainText(PARTNER);
  await venster.getByRole("button", { name: "Als tekst delen" }).click();
  await expect.poll(() => klembord(page)).toContain(`Gesponsord · ${PARTNER}`);
  // Het label staat bovenaan, net onder de titel.
  expect((await klembord(page)).split("\n\n")[1]).toBe(`Gesponsord · ${PARTNER}`);
});

test("D-01: de kopie in mijn gerechten blijft gelabeld (ook delen en afdrukken)", async ({
  page,
}) => {
  await page.goto(POMPOEN);
  await expect(page.getByTestId("gesponsord-label").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Meer acties voor dit recept" }).first().click();
  await page.getByRole("menuitem", { name: "Zet in mijn gerechten" }).click();
  const vraag = page.getByRole("alertdialog");
  await expect(vraag.getByTestId("kopie-gesponsord")).toContainText(PARTNER);
  await vraag.getByRole("button", { name: "Zet in mijn gerechten" }).click();
  await expect(page).not.toHaveURL(/a7a7a7a7-0000-4000-8000-000000000005/, { timeout: 30_000 });

  // De kopie: nieuw id, geen campagne → label uit het systeemlabel.
  const label = page.getByTestId("gesponsord-label").first();
  await expect(label).toBeVisible({ timeout: 30_000 });
  await expect(label).toHaveAttribute("data-kopie", "ja");
  await expect(label).toContainText("Gesponsord");
  await expect(label).toContainText(PARTNER);
  // Het systeemlabel is nooit zichtbaar als gewoon label.
  await expect(page.getByText(/foodlo\.gesponsord/)).toHaveCount(0);

  // Afdrukken: het label blijft in de printweergave.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("gesponsord-label").first()).toBeVisible();
  await page.emulateMedia({ media: "screen" });

  // Delen van de kopie.
  await page.getByRole("button", { name: "Delen" }).first().click();
  const venster = page.getByRole("dialog", { name: "Recept delen" });
  await expect(venster.getByTestId("deel-gesponsord")).toContainText(PARTNER);
  await venster.getByRole("button", { name: "Als tekst delen" }).click();
  await expect.poll(() => klembord(page)).toContain(`Gesponsord · ${PARTNER}`);
  await page.keyboard.press("Escape");

  // Bewerken: het systeemlabel staat niet in het labelveld en blijft na bewaren.
  const url = page.url();
  await page.goto(`${url}/bewerken`);
  await page.getByRole("button", { name: /^Meer details/ }).click({ timeout: 30_000 });
  const veld = page.locator("#tags");
  await expect(veld).toBeVisible();
  await expect(veld).not.toHaveValue(/foodlo/);
});

test("D-01: een gewoon recept krijgt geen label bij delen", async ({ page }) => {
  await page.goto("/recepten/aaaaaaaa-0000-4000-8000-000000000002");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Delen" }).first().click();
  const venster = page.getByRole("dialog", { name: "Recept delen" });
  await expect(venster.getByTestId("deel-status")).toBeVisible();
  await expect(venster.getByTestId("deel-gesponsord")).toHaveCount(0);
  await venster.getByRole("button", { name: "Als tekst delen" }).click();
  await expect.poll(() => klembord(page)).toContain("Bekijk het in Foodlo");
  expect(await klembord(page)).not.toContain("Gesponsord");
});
