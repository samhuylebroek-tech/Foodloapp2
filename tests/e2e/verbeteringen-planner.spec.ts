/**
 * Productaudit V2, deel 2 — de planner: lege dagen zeggen waarom en wat je kan doen (A-002/A-003).
 * Gezin Peeters met maar 3 recepten (nep-databank); klok op een zondag.
 */
import { expect, meldAan, nepDb, resetDemo, test } from "./helpers";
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
  // Alleen je eigen 3 recepten (A-001: aanvullen uit), anders zijn er geen lege dagen meer.
  await naarSamenstellen(page, { alleenEigen: true });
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

test("A-004: volgende week bewaren vraagt 'Nu al op je lijst zetten?' en doet het ook", async ({
  page,
}) => {
  await alleenDeze(RECEPTEN);
  await naarSamenstellen(page);
  // Twee weken: de tweede week ligt zeker verder dan 7 dagen vooruit.
  await page.getByRole("button", { name: "Twee weken" }).click();
  await page.getByRole("button", { name: /^Stel mijn menu samen/ }).click();
  await expect(page.locator('li[data-status="gekozen"]').first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Bewaar dit menu" }).click();
  const vraag = page.getByTestId("nu-op-lijst");
  await expect(vraag).toBeVisible({ timeout: 30_000 });
  await expect(vraag).toContainText("verder dan 7 dagen vooruit");
  const voor = ((await nepDb())["shopping_items"] ?? []).length;
  await vraag.getByRole("button", { name: "Ja, zet ze op mijn lijst" }).click();
  await expect(page.getByText(/Op je lijst gezet/)).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(async () => ((await nepDb())["shopping_items"] ?? []).length)
    .toBeGreaterThan(voor);
});
