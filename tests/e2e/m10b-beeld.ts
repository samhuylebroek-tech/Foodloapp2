/**
 * M10-B — beelden van de nieuwe onderdelen voor de voor/na-galerij (alleen met M10B_BEELDEN=<map>).
 * Zonder die variabele doet dit niets: de tests blijven gewone tests.
 * M10B_THEMA=extra → "Extra duidelijk" (contrast) met grote tekst (M10B_GROOT, standaard 200 %).
 */
import type { Locator, Page } from "@playwright/test";
import { DEMO_USER_ID } from "./demo-data.mjs";

const MAP = process.env["M10B_BEELDEN"];
const EXTRA = process.env["M10B_THEMA"] === "extra";
const GROOT = Number(process.env["M10B_GROOT"] ?? 200);

/** Vóór meldAan aanroepen (na resetDemo). */
export async function m10bThema(page: Page) {
  if (!MAP || !EXTRA) return;
  await fetch(`http://127.0.0.1:54439/rest/v1/profiles?id=eq.${DEMO_USER_ID}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ thema: "contrast" }),
  });
  await page.addInitScript((groot) => {
    window.localStorage.setItem("thema", "contrast");
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.style.fontSize = `${groot}%`;
    });
  }, GROOT);
}

export async function m10bBeeld(page: Page, naam: string, deel?: Locator) {
  if (!MAP) return;
  const pad = `${MAP}/${EXTRA ? "extra-duidelijk" : "licht"}-${naam}.jpg`;
  const opties = { path: pad, type: "jpeg" as const, quality: 80, scale: "css" as const };
  if (deel) {
    await deel.scrollIntoViewIfNeeded();
    await deel.screenshot(opties);
  } else await page.screenshot(opties);
}
