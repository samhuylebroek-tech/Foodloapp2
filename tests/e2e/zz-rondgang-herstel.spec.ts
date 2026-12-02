import type { Page } from "@playwright/test";
import { DEMO_USER_ID } from "./demo-data.mjs";
import { meldAan, resetDemo, test, zetKlok } from "./helpers";

test.skip(!process.env["HERSTEL_SHOTS"], "alleen handmatig");
test.describe.configure({ timeout: 300_000 });
const NEP = "http://127.0.0.1:54439/rest/v1";
const MAP = process.env["HERSTEL_SHOTS"]!;
const SCHERMEN = (process.env["HERSTEL_PADEN"] ?? "/planner").split(",");

async function klaar(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(1200);
}
for (const thema of ["licht", "extra-duidelijk"] as const)
  test(`herstel ${thema}`, async ({ page }) => {
    await resetDemo();
    if (thema === "extra-duidelijk")
      await fetch(`${NEP}/profiles?id=eq.${DEMO_USER_ID}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ thema: "contrast" }),
      });
    await meldAan(page);
    await zetKlok(page, 17);
    if (thema === "extra-duidelijk")
      await page.addInitScript(() => {
        window.localStorage.setItem("thema", "contrast");
        document.addEventListener("DOMContentLoaded", () => {
          document.documentElement.style.fontSize = "200%";
        });
      });
    for (const pad of SCHERMEN) {
      await page.goto(pad);
      await klaar(page);
      const naam = pad.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "vandaag";
      await page.screenshot({
        path: `${MAP}/${thema}-${naam}-vouw.jpg`,
        type: "jpeg",
        quality: 75,
      });
      await page.screenshot({
        path: `${MAP}/${thema}-${naam}-vol.jpg`,
        fullPage: true,
        type: "jpeg",
        quality: 75,
        style: 'nav[aria-label="Snelmenu"]{position:static!important}',
      });
    }
  });
