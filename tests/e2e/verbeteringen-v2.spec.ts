/**
 * Productaudit V2, deel 2: de opgeloste bevindingen (A-0xx) als gebruikersstromen. Nepdata (demo).
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import { expect, meldAan, resetDemo, test } from "./helpers";

const PESTO_IDEE = "/inspiratie/eeeeeeee-0000-4000-8000-000000000014";

test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
});

test("A-019: Ontdek-detail met pesto waarschuwt voor Lotte (notenallergie), zoals het receptdetail", async ({
  page,
}) => {
  await page.goto(PESTO_IDEE);
  await expect(page.getByRole("heading", { name: /Pasta met pesto/ })).toBeVisible();
  const controle = page.getByTestId("ontdek-controle");
  const melding = controle.getByTestId("eters-oordeel");
  await expect(melding).toBeVisible({ timeout: 20_000 });
  await expect(melding).toHaveAttribute("data-niveau", "hard");
  await expect(melding).toContainText("Niet geschikt voor");
  await expect(melding).toContainText("Lotte");
  // Gust (vegetarisch) mag dit gerecht wel: hij staat niet in de waarschuwing.
  await expect(melding).not.toContainText("Gust");
});

test("A-019: eigen notenallergie op Ontdek-detail noemt pesto 'kan noten bevatten'", async ({
  page,
}) => {
  await page.addInitScript(
    ([id]) =>
      window.localStorage.setItem(
        `foodlo:kennismaking:${id}`,
        JSON.stringify({ allergieen: ["noten"] }),
      ),
    [DEMO_USER_ID] as const,
  );
  await page.goto(PESTO_IDEE);
  const waarschuwing = page.getByRole("note", { name: "Allergieën" });
  await expect(waarschuwing).toContainText("Let op: mogelijk allergenen");
  await expect(waarschuwing).toContainText("pesto (kan noten bevatten)");
});
