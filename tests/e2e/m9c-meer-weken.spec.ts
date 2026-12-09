/**
 * M9 C-07 — meerdere weken plannen: na het bewaren van volgende week meteen de week erna
 * samenstellen. De net bewaarde week telt mee voor variatie; beide weken staan in je weekmenu.
 * Gezin Peeters (nep-databank); klok op een zondag.
 */
import { expect, meldAan, nepDb, resetDemo, test } from "./helpers";
import { alleenDeze, naarSamenstellen, RECEPTEN, VOLGENDE, ZONDAG } from "./planner-scenario";

test.describe.configure({ timeout: 240_000 });

const WEEK_ERNA = VOLGENDE.map((d) => {
  const x = new Date(`${d}T12:00:00`);
  x.setDate(x.getDate() + 7);
  return x.toLocaleDateString("sv-SE");
});

const receptenIn = async (dagen: string[]) =>
  ((await nepDb()).meal_plan ?? [])
    .filter((p) => dagen.includes(String(p["plan_date"])) && p["recipe_id"])
    .map((p) => String(p["recipe_id"]));

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await alleenDeze(RECEPTEN);
  await page.clock.setFixedTime(ZONDAG);
  await meldAan(page);
});

test("C-07: 'Plan ook de week erna' stelt de volgende week samen, met variatie", async ({
  page,
}) => {
  await naarSamenstellen(page);
  await page.getByRole("button", { name: /^Stel mijn menu samen/ }).click();
  await expect(page.locator('li[data-status="gekozen"]').first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Bewaar dit menu" }).click();
  await expect(page.getByRole("heading", { name: "Je menu staat in Week" })).toBeVisible({
    timeout: 30_000,
  });
  await expect.poll(async () => (await receptenIn(VOLGENDE)).length).toBeGreaterThan(0);
  const week1 = await receptenIn(VOLGENDE);

  // De knop brengt je terug naar stap 1, met de week erna gekozen.
  await page.getByRole("button", { name: "Plan ook de week erna" }).click();
  await expect(page.getByRole("heading", { name: "Welke week?" })).toBeVisible();
  const gekozen = page.getByRole("group", { name: "Week" }).getByRole("button", {
    pressed: true,
  });
  await expect(gekozen).toHaveText(/^Week van \d+ \w+/);
  await expect(page.locator(`li[data-dag="${WEEK_ERNA[0]}"]`)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(`li[data-dag="${VOLGENDE[0]}"]`)).toHaveCount(0);

  await page.getByRole("button", { name: /^Stel mijn menu samen/ }).click();
  await expect(page.locator('li[data-status="gekozen"]').first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Bewaar dit menu" }).click();
  await expect(page.getByRole("heading", { name: "Je menu staat in Week" })).toBeVisible({
    timeout: 30_000,
  });
  await expect.poll(async () => (await receptenIn(WEEK_ERNA)).length).toBeGreaterThan(0);

  // Week 1 is niet aangeraakt; week 2 is geen kopie van week 1.
  expect(await receptenIn(VOLGENDE)).toEqual(week1);
  const week2 = await receptenIn(WEEK_ERNA);
  const nieuw = week2.filter((id) => !week1.includes(id));
  expect(nieuw.length).toBeGreaterThan(0);
  expect(new Set(week2).size).toBe(week2.length);
});
