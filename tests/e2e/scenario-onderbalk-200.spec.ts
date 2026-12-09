/**
 * BUG-247 (M9-C): bij tekst 200 % was de onderbalk (Snelmenu) breder dan een telefoon. De echte
 * oorzaak zat in de kop: "Nieuw" en "Meer" als woord maakten de kop ± 500 px breed, waardoor de
 * hele pagina (en elke vaste balk) opzij schoof. Nu: bij heel grote tekst alleen pictogrammen
 * (de naam blijft voor schermlezers). Alleen nepgegevens.
 */
import { expect, meldAan, resetDemo, test } from "./helpers";
import { grootDuidelijk } from "./hulp-scenario";

const SCHERMEN = [
  "/",
  "/planner",
  "/boodschappen",
  "/gerechten",
  "/inspiratie",
  "/budget",
  "/mandje",
];

for (const breedte of [360, 390, 412]) {
  test(`geen enkel scherm breder dan ${breedte} px bij Extra duidelijk + tekst 200 %`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "telefoon" && breedte !== 390, "telefoon meet alle breedtes");
    await page.setViewportSize({ width: breedte, height: 800 });
    await resetDemo();
    await grootDuidelijk(page);
    await meldAan(page);
    for (const pad of SCHERMEN) {
      await page.goto(pad);
      // Smaller dan 768 px: altijd de onderbalk (ook in de desktop- en tabletbrowser).
      await expect(page.getByRole("navigation", { name: "Snelmenu" })).toBeVisible();
      await expect(page.locator("main h1, main [role=heading]").first()).toBeVisible();
      const m = await page.evaluate(() => ({
        vp: window.innerWidth,
        breed: document.documentElement.scrollWidth,
        balk:
          document.querySelector('nav[aria-label="Snelmenu"]')?.getBoundingClientRect().right ?? 0,
      }));
      expect(m.vp, `${pad}: lay-outbreedte`).toBe(breedte);
      expect(m.breed, `${pad}: pagina scrolt niet opzij`).toBeLessThanOrEqual(breedte);
      expect(m.balk, `${pad}: onderbalk binnen het scherm`).toBeLessThanOrEqual(breedte);
    }
    // Knoppen in de kop blijven benoemd voor schermlezers.
    await expect(
      page.locator("header").getByRole("button", { name: "Nieuw", exact: true }),
    ).toBeVisible();
    await expect(
      page.locator("header").getByRole("link", { name: "Meer", exact: true }),
    ).toBeVisible();
  });
}
