/**
 * M5 — axe op alle gebruikersschermen, in het lichte thema en in "Extra duidelijk" met tekst 200 %.
 * Doel: 0 meldingen "serious"/"critical" (WCAG 2.2 AA-tags) en niet horizontaal scrollen.
 * Alleen nep-databank. Beheerschermen: zie a11y-volledig.spec.ts.
 */
import { axeErnstig, expect, heeftHorizontaleScroll, meldAan, resetDemo, test } from "./helpers";

test.describe.configure({ timeout: 900_000 });

const ZALM = "/recepten/aaaaaaaa-0000-4000-8000-000000000001";
const PADEN = [
  "/",
  "/planner",
  "/week-samenstellen",
  "/boodschappen",
  "/aanvullen",
  "/gerechten",
  "/voorraad",
  ZALM,
  `${ZALM}?koken=1`,
  "/recepten/nieuw",
  "/inspiratie",
  "/makers",
  "/meer",
  "/instellingen",
  "/instellingen/privacy",
  "/instellingen/beveiliging",
  "/instellingen/ai-gebruik",
  "/instellingen/suggesties",
  "/mijn-keuken",
  "/mijn-voeding",
  "/gezin",
  "/vrienden",
  "/kaarten",
  "/assistent?van=week",
  "/meldingen",
  "/premium",
  "/abonnement",
  "/credits",
  "/maker",
  "/mandje",
  "/hulp",
  "/feedback",
  "/info",
  "/installeren",
];

async function wacht(page: import("@playwright/test").Page) {
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, {
      timeout: 15_000,
    })
    .catch(() => undefined);
  await page.waitForTimeout(400);
}

for (const groot of [false, true])
  test(`alle gebruikersschermen: axe ${groot ? "Extra duidelijk 200 %" : "licht"}`, async ({
    page,
  }) => {
    await resetDemo();
    if (groot)
      await page.addInitScript(() => {
        window.localStorage.setItem("thema", "contrast");
        document.addEventListener("DOMContentLoaded", () => {
          document.documentElement.style.fontSize = "200%";
        });
      });
    await meldAan(page);
    const fouten: string[] = [];
    for (const pad of PADEN) {
      await page.goto(pad);
      await wacht(page);
      if (await heeftHorizontaleScroll(page)) fouten.push(`${pad}: scrolt opzij`);
      for (const a of await axeErnstig(page)) fouten.push(`${pad}: ${a}`);
    }
    expect(fouten).toEqual([]);
  });
