/** Hulp voor de M9-D-scenario's (budget, online boodschappen, vergelijken, foutafhandeling). */
import type { Page } from "@playwright/test";

/** Thema "Extra duidelijk" en tekst 200 %, zoals een senior het instelt (zie kwaliteit-20). */
export async function grootDuidelijk(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("thema", "contrast");
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.style.fontSize = "200%";
    });
  });
}

/**
 * Elementen in de inhoud (main) die buiten het scherm uitsteken. De vaste navigatiebalk telt niet
 * mee: die is bij 200 % al breder dan een telefoon (bestaand, los van M9-D; zie BUG-REGISTER).
 */
export async function inhoudTeBreed(page: Page) {
  return page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    return [...document.querySelectorAll("main *")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.right > w + 1;
      })
      .slice(0, 5)
      .map((e) => `${e.tagName.toLowerCase()} "${(e.textContent ?? "").trim().slice(0, 40)}"`);
  });
}

/**
 * Een link naar een webwinkel aanklikken zonder echt te openen: de klik (en de React-handler)
 * gebeurt, maar de browser navigeert niet. Zo vertrekt er geen verkeer naar een winkel.
 */
export async function klikZonderOpenen(page: Page, naam: string | RegExp) {
  const link = page.getByRole("link", { name: naam }).first();
  await link.evaluate((a) => a.addEventListener("click", (e) => e.preventDefault()));
  await link.click();
}
