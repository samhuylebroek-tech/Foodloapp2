/**
 * M10-B (DEEL 3C/4D) — "Zet dit menu in mijn weekmenu" vanaf /budget, tegen de nep-databank:
 * - recepten uit de Foodlo-keuken komen eerst als eigen kopie in je kookboek (label "Foodlo-keuken");
 * - elk gerecht op een vrije avond vanaf morgen; een avond met al iets gepland blijft ongemoeid;
 * - "Ongedaan maken" haalt de plannen én de nieuwe kopieën weer weg.
 * Bewijst het gedrag met richtprijzen in de demo, geen echte winkel of databank.
 */
import type { Page } from "@playwright/test";
import {
  axeErnstig,
  expect,
  heeftHorizontaleScroll,
  meldAan,
  nepDb,
  resetDemo,
  seedDb,
  test,
  zetKlok,
} from "./helpers";
import { m10bBeeld, m10bThema } from "./m10b-beeld";

test.describe.configure({ timeout: 120_000 });

const DEMO = "11111111-1111-4111-8111-111111111111";
const iso = (d: Date) => d.toLocaleDateString("sv-SE");
const dagPlus = (n: number) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return iso(d);
};

const sectie = (page: Page) => page.getByRole("region", { name: "Menu binnen mijn budget" });

async function eigenPlannen() {
  return ((await nepDb()).meal_plan ?? []).filter(
    (p) => p["user_id"] === DEMO && !p["group_id"] && String(p["plan_date"]) >= dagPlus(1),
  );
}

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await m10bThema(page);
  await meldAan(page);
  await zetKlok(page, 14);
});

test("budgetmenu → weekmenu: kopie in je kookboek, bezette avond overgeslagen, ongedaan maken", async ({
  page,
  extern,
}) => {
  // Een lege planning, behalve overmorgen: daar staat al iets, en dat blijft staan.
  await fetch("http://127.0.0.1:54439/rest/v1/meal_plan?id=neq.0", { method: "DELETE" });
  const recepten = (await nepDb()).recipes ?? [];
  const eigen = recepten.find((r) => r["user_id"] === DEMO && !r["deleted_at"])!;
  await seedDb({
    meal_plan: [
      {
        id: "d1d1d1d1-0000-4000-8000-000000000001",
        user_id: DEMO,
        recipe_id: eigen["id"],
        plan_date: dagPlus(2),
        meal_type: "avondeten",
        personen: 2,
        custom_title: null,
        soort: null,
        group_id: null,
      },
    ],
  });
  const voorPlannen = await eigenPlannen();
  const voorRecepten = ((await nepDb()).recipes ?? []).length;

  await page.goto("/budget");
  const s = sectie(page);
  await expect(s.getByRole("button", { name: "Maak mijn menu" })).toBeEnabled({ timeout: 30_000 });
  await s.getByRole("button", { name: "3 avonden" }).click();
  await s.getByLabel("Hoeveel wil je uitgeven?").fill("80");
  await s.getByRole("button", { name: "Maak mijn menu" }).click();
  const lijst = s.getByTestId("budgetmenu-lijst");
  await expect(lijst.locator("li")).toHaveCount(3);
  const titels = (await lijst.locator("li a").allInnerTexts()).map((t) => t.trim());

  const plan = s.getByTestId("budgetmenu-plannen");
  await expect(plan).toContainText(
    "Staat er op een avond al iets, dan slaat Foodlo die avond over",
  );
  expect(await axeErnstig(page)).toEqual([]);
  expect(await heeftHorizontaleScroll(page)).toBe(false);
  await plan.getByRole("button", { name: "Zet dit menu in mijn weekmenu" }).click();
  const status = plan.getByTestId("budgetmenu-gepland");
  await expect(status).toContainText("3 gerechten staan in je weekmenu");
  await expect(status).toContainText("1 avond was al gepland en bleef zoals ze was");
  await m10bBeeld(page, "m10b-budgetmenu-gepland", plan);

  await expect.poll(async () => (await eigenPlannen()).length).toBe(voorPlannen.length + 3);
  const na = await eigenPlannen();
  // De bezette avond is ongewijzigd; de nieuwe gerechten staan op morgen, +3 en +4.
  const bezet = na.filter((p) => p["plan_date"] === dagPlus(2));
  expect(bezet).toHaveLength(1);
  expect(bezet[0]!["id"]).toBe("d1d1d1d1-0000-4000-8000-000000000001");
  const nieuw = na.filter((p) => !voorPlannen.some((v) => v["id"] === p["id"]));
  expect(nieuw.map((p) => p["plan_date"]).sort()).toEqual([dagPlus(1), dagPlus(3), dagPlus(4)]);
  for (const p of nieuw) {
    expect(p["meal_type"]).toBe("avondeten");
    expect(p["personen"]).toBe(2);
  }
  // Elk gepland recept is van jou (een catalogusrecept werd eerst gekopieerd, met de bron).
  const db = await nepDb();
  for (const p of nieuw) {
    const r = (db.recipes ?? []).find((x) => x["id"] === p["recipe_id"])!;
    expect(r, `recept ${String(p["recipe_id"])} bestaat`).toBeTruthy();
    expect(r["user_id"]).toBe(DEMO);
    expect(titels).toContain(String(r["title"]));
  }
  const kopieen = (db.recipes ?? []).length - voorRecepten;
  if (kopieen) {
    await expect(status).toContainText("uit de Foodlo-keuken in je kookboek gezet");
    const nieuweRecepten = (db.recipes ?? []).filter((r) =>
      nieuw.some((p) => p["recipe_id"] === r["id"]),
    );
    expect(nieuweRecepten.some((r) => (r["tags"] as string[]).includes("Foodlo-keuken"))).toBe(
      true,
    );
  }

  // Ongedaan maken: plannen en nieuwe kopieën weg, de bezette avond blijft.
  await page.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect(status).toContainText("Teruggezet");
  await expect.poll(async () => (await eigenPlannen()).length).toBe(voorPlannen.length);
  const db2 = await nepDb();
  const actief = (db2.recipes ?? []).filter((r) => !r["deleted_at"]).length;
  expect(actief).toBeLessThanOrEqual(voorRecepten);
  expect(
    (await eigenPlannen()).some((p) => p["id"] === "d1d1d1d1-0000-4000-8000-000000000001"),
  ).toBe(true);
  expect(extern).toEqual([]);
});
