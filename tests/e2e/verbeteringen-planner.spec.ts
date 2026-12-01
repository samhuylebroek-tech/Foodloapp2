/**
 * Productaudit V2, deel 2 — de planner: lege dagen zeggen waarom en wat je kan doen (A-002/A-003).
 * Gezin Peeters met maar 3 recepten (nep-databank); klok op een zondag.
 */
import { expect, meldAan, resetDemo, test } from "./helpers";
import { alleenDeze, naarSamenstellen, RECEPTEN, ZONDAG } from "./planner-scenario";

test.describe.configure({ timeout: 180_000 });

test.beforeEach(async ({ page }) => {
  await resetDemo();
  // Twee vlees, één vegetarisch: Gust (vegetarisch) eet mee, dus veel lege dagen.
  await alleenDeze([RECEPTEN[0]!, RECEPTEN[1]!, RECEPTEN[3]!]);
  await page.clock.setFixedTime(ZONDAG);
  await meldAan(page);
});

test("A-002/A-003: lege dagen bovenaan samengevat, per dag waarom, en een uitweg", async ({
  page,
}) => {
  await naarSamenstellen(page);
  await page.getByRole("button", { name: /^Stel mijn menu samen/ }).click();
  const samenvatting = page.getByTestId("lege-dagen");
  await expect(samenvatting).toBeVisible({ timeout: 30_000 });
  await expect(samenvatting.getByRole("heading")).toHaveText(
    /^Voor \d+ (dagen|maaltijden|dag) vond Foodlo niets$/,
  );
  await expect(samenvatting.getByRole("link", { name: "Ideeën uit Ontdek" })).toHaveAttribute(
    "href",
    "/inspiratie",
  );
  await expect(samenvatting.getByRole("link", { name: "Recept toevoegen" })).toBeVisible();
  // De kost zegt voor hoeveel dagen hij geldt.
  await expect(page.getByRole("region", { name: "Kost van dit menu" })).toContainText(
    /voor \d+ van \d+ (dagen|maaltijden)/,
  );
  // Per lege dag: hoeveel van je 3 recepten passen.
  const leeg = page.locator('li[data-status="leeg"]').first();
  await expect(leeg.getByTestId("lege-dag-uitleg")).toContainText("van je 3 recepten");

  // "Mag een gerecht twee keer" vult lege dagen (nooit iets onveiligs).
  const voor = await page.locator('li[data-status="leeg"]').count();
  const tweeKeer = samenvatting.getByRole("button", { name: "Mag een gerecht twee keer" });
  if (await tweeKeer.count()) {
    await tweeKeer.click();
    await expect
      .poll(async () => page.locator('li[data-status="leeg"]').count())
      .toBeLessThan(voor);
  }
});
