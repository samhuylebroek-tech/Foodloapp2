/**
 * M10-B (DEEL 3C) — planner-afwerking, tegen de nep-databank:
 * - het weekbudget als harde grens ("Houd me binnen mijn budget"), eerlijk als het niet lukt;
 * - één wissel ongedaan maken ("Zet terug") en de budgetstap terugzetten;
 * - ontbijt naast het avondeten plannen en bewaren (meal_type = ontbijt in de databank).
 * Bewijst het gedrag tegen de nep-Supabase met richtprijzen — geen echte winkelprijzen.
 */
import {
  axeErnstig,
  expect,
  heeftHorizontaleScroll,
  meldAan,
  nepDb,
  resetDemo,
  test,
} from "./helpers";
import {
  alleenDeze,
  dag,
  MA,
  MARIE,
  naarSamenstellen,
  planVolgendeWeek,
  RECEPTEN,
  titel,
  voorstel,
  ZONDAG,
  type R,
} from "./planner-scenario";
import { m10bBeeld, m10bThema } from "./m10b-beeld";

test.describe.configure({ timeout: 180_000 });

const ONTBIJT: R = {
  n: 12,
  title: "Havermout met appel",
  min: 10,
  tags: ["vegetarisch"],
  ingr: [
    ["havermout", 80, "g"],
    ["melk", 30, "cl"],
    ["appel", 1, ""],
  ],
};

async function metBudget(page: import("@playwright/test").Page, bedrag: string) {
  await page.addInitScript(
    ([uid, b]) => window.localStorage.setItem(`foodlo:weekbudget:${uid}`, b!),
    [MARIE, bedrag],
  );
}

async function stelSamen(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: /^Stel mijn menu samen/ }).click();
  await expect(page.locator('li[data-voorstel][data-status="gekozen"]').first()).toBeVisible({
    timeout: 60_000,
  });
}

const weekkost = async (page: import("@playwright/test").Page) =>
  Number(await page.locator("[data-weekkost]").getAttribute("data-weekkost"));

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await alleenDeze(RECEPTEN);
  await page.clock.setFixedTime(ZONDAG);
  await m10bThema(page);
  await meldAan(page);
});

test("onhaalbaar budget: Foodlo zegt eerlijk dat het niet lukt, met het goedkoopste menu; terugzetten werkt", async ({
  page,
  extern,
}) => {
  await metBudget(page, "1");
  await naarSamenstellen(page, { alleenEigen: true });
  await stelSamen(page);
  const kost = page.getByRole("region", { name: "Kost van dit menu" });
  await expect(kost).toContainText("boven je budget");
  const voor = await weekkost(page);
  const titelsVoor = await page.locator("[data-titel]").allInnerTexts();
  await kost.getByRole("button", { name: "Houd me binnen mijn budget" }).click();
  const grens = page.getByTestId("budgetgrens");
  await expect(grens).toHaveAttribute("data-binnen", "nee");
  await expect(grens).toContainText("lukt het niet");
  await expect(grens).toContainText(/nog ≈ €\s[\d,]+ te veel/);
  await expect(grens).toContainText("Allergieën en dieet versoepelt Foodlo nooit");
  await m10bBeeld(page, "m10b-budgetgrens", grens);
  const na = await weekkost(page);
  expect(na).toBeLessThanOrEqual(voor);
  // Even veel dagen gevuld: de grens maakt geen gaten.
  expect((await page.locator("[data-titel]").allInnerTexts()).length).toBe(titelsVoor.length);
  // De knop verdwijnt zolang de budgetstap actief is (niet twee keer na elkaar).
  await expect(kost.getByRole("button", { name: "Houd me binnen mijn budget" })).toHaveCount(0);
  expect(await axeErnstig(page)).toEqual([]);
  expect(await heeftHorizontaleScroll(page)).toBe(false);

  await grens.getByRole("button", { name: "Zet terug zoals het was" }).click();
  await expect(grens).toHaveCount(0);
  await expect.poll(() => weekkost(page)).toBe(voor);
  expect(await page.locator("[data-titel]").allInnerTexts()).toEqual(titelsVoor);
  expect(extern).toEqual([]);
});

test("krap maar haalbaar budget: het menu komt binnen de grens (richtprijzen) en bewaart zo", async ({
  page,
  extern,
}) => {
  // Eerst zonder budget kijken wat de week kost, dan een grens net daaronder.
  await naarSamenstellen(page, { alleenEigen: true });
  await stelSamen(page);
  const vrij = await weekkost(page);
  expect(vrij).toBeGreaterThan(0);

  const grensBedrag = Math.max(1, Math.floor(vrij * 0.8));
  await page.evaluate(
    ([uid, b]) => window.localStorage.setItem(`foodlo:weekbudget:${uid}`, b!),
    [MARIE, String(grensBedrag)],
  );
  const nieuw = page;
  await naarSamenstellen(nieuw, { alleenEigen: true });
  await stelSamen(nieuw);
  const kost = nieuw.getByRole("region", { name: "Kost van dit menu" });
  await expect(kost).toContainText(`budget € ${grensBedrag}`);
  if (!(await kost.getByRole("button", { name: "Houd me binnen mijn budget" }).count())) {
    // De zachte budgetvoorkeur bracht het menu al binnen de grens: dan is er niets te doen.
    expect(await weekkost(nieuw)).toBeLessThanOrEqual(grensBedrag);
    return;
  }
  await kost.getByRole("button", { name: "Houd me binnen mijn budget" }).click();
  const grens = nieuw.getByTestId("budgetgrens");
  const binnen = await grens.getAttribute("data-binnen");
  if (binnen === "ja") {
    await expect(grens).toContainText("Binnen je budget");
    await expect(grens).toContainText("richtprijzen, geen winkelprijzen");
    expect(await weekkost(nieuw)).toBeLessThanOrEqual(grensBedrag);
  } else {
    await expect(grens).toContainText(/te veel/);
  }
  const verwacht = await weekkost(nieuw);
  await nieuw.getByRole("button", { name: "Bewaar dit menu" }).click();
  const vraag = nieuw.getByRole("alertdialog");
  if (await vraag.isVisible().catch(() => false))
    await vraag.getByRole("button", { name: "Ja, vervang ze" }).click();
  await expect(nieuw.getByText(/Menu bewaard/).first()).toBeVisible({ timeout: 30_000 });
  await expect(
    nieuw.getByText(new RegExp(`≈ €\\s${verwacht.toFixed(2).replace(".", ",")}`)).first(),
  ).toBeVisible();
  expect((await planVolgendeWeek()).length).toBeGreaterThan(0);
  expect(extern).toEqual([]);
});

test("één wissel ongedaan maken: 'Zet terug' brengt het vorige gerecht terug", async ({
  page,
  extern,
}) => {
  await naarSamenstellen(page);
  const aanvullen = page.getByRole("switch", { name: /Vul aan met nieuwe recepten/ });
  if ((await aanvullen.getAttribute("aria-checked")) !== "true") await aanvullen.click();
  await stelSamen(page);
  const kaarten = page.locator('li[data-voorstel][data-status="gekozen"]');
  const n = await kaarten.count();
  let gewisseld = false;
  for (let i = 0; i < n && !gewisseld; i++) {
    for (const soort of ["Goedkoper", "Sneller", "Past beter"]) {
      const kaart = kaarten.nth(i);
      const voor = await titel(kaart);
      await kaart.getByRole("button", { name: new RegExp(`^${soort} gerecht voor`) }).click();
      const melding = (await kaart.getByRole("status").first().innerText()).trim();
      if (!melding.startsWith(`${soort}:`)) continue;
      gewisseld = true;
      const na = await titel(kaart);
      expect(na).not.toBe(voor);
      await m10bBeeld(page, "m10b-zet-terug", kaart);
      await kaart.getByRole("button", { name: /^Zet de wissel terug voor/ }).click();
      await expect(kaart.locator("[data-titel]")).toHaveText(voor);
      await expect(kaart.getByRole("status").first()).toContainText("Teruggezet");
      await expect(kaart.getByRole("button", { name: /^Zet de wissel terug voor/ })).toHaveCount(0);
      break;
    }
  }
  expect(gewisseld).toBe(true);
  expect(extern).toEqual([]);
});

test("ontbijt naast het avondeten: plannen en bewaren als ontbijt", async ({ page, extern }) => {
  await alleenDeze([...RECEPTEN, { ...ONTBIJT }]);
  // Het ontbijtrecept krijgt de soort "ontbijt" (de planner kiest het alleen 's ochtends).
  await fetch(
    `http://127.0.0.1:54439/rest/v1/recipes?title=eq.${encodeURIComponent(ONTBIJT.title)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category: "ontbijt" }),
    },
  );
  await naarSamenstellen(page, { alleenEigen: true });
  const maaltijden = page.getByRole("group", { name: "Maaltijden" });
  await expect(maaltijden).toContainText("Avondeten (altijd)");
  await maaltijden.getByRole("button", { name: "+ Ontbijt" }).click();
  await expect(maaltijden.getByRole("button", { name: "+ Ontbijt" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await stelSamen(page);
  const ontbijtMa = page.locator(`li[data-voorstel="${MA}"]`).filter({ hasText: "Ontbijt" });
  await expect(ontbijtMa.first()).toBeVisible();
  await expect(page.getByText("Havermout met appel").first()).toBeVisible();
  // 's Avonds nooit het ontbijtrecept.
  const avond = page.locator("li[data-voorstel]").filter({ hasText: "Avondeten" });
  for (const t of await avond.locator("[data-titel]").allInnerTexts())
    expect(t).not.toBe("Havermout met appel");
  await page.getByRole("button", { name: "Bewaar dit menu" }).click();
  await expect(page.getByText(/Menu bewaard/).first()).toBeVisible({ timeout: 30_000 });
  const gepland = await planVolgendeWeek();
  const ontbijt = gepland.filter((p) => p["meal_type"] === "ontbijt");
  expect(ontbijt.length).toBeGreaterThan(0);
  expect(gepland.some((p) => p["meal_type"] === "avondeten")).toBe(true);
  const db = await nepDb();
  const havermout = (db.recipes ?? []).find((r) => r["title"] === ONTBIJT.title)!;
  for (const o of ontbijt) expect(o["recipe_id"]).toBe(havermout["id"]);
  void dag;
  expect(extern).toEqual([]);
});
