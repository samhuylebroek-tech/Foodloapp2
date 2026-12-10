/**
 * Visuele rondgang: de echte schermen van Foodloapp, zoals een gebruiker ze ziet (alleen met
 * SCHERMEN=1, via `npm run schermen`). Alleen nepdata (lokale nep-Supabase), nooit productie.
 * Zelfde rondgang vóór en na een UX-wijziging, zodat de eigenaar het verschil ziet.
 * Bestanden: docs/foodloapp-v2/schermen/actueel/<thema>-<nr>-<naam>.jpg + galerij (README.md).
 */
import type { Page } from "@playwright/test";
import { DEMO_USER_ID } from "./demo-data.mjs";
import { meldAan, resetDemo, test, voorraadBijhouden, zetKlok } from "./helpers";

test.skip(!process.env["SCHERMEN"], "alleen met SCHERMEN=1");
test.describe.configure({ timeout: 300_000 });

const NEP = "http://127.0.0.1:54439/rest/v1";
const MAP = process.env["SCHERMEN_MAP"] ?? "docs/foodloapp-v2/schermen/actueel";
const ZALM = "/recepten/aaaaaaaa-0000-4000-8000-000000000003";
const GROOT = Number(process.env["SCHERMEN_GROOT"] ?? 150);
/**
 * BUG-272: vaste datum (woensdag), zowel in de browser als in de demodata. Zonder die datum gaf elke
 * dag andere schermen (weekdagen, "Staat al", restjes) en toonde een voor/na-galerij vals "veranderd".
 * Andere datum (bv. om een weekend te bekijken): SCHERMEN_DATUM=JJJJ-MM-DD.
 */
const DATUM = /^\d{4}-\d{2}-\d{2}$/.test(process.env["SCHERMEN_DATUM"] ?? "")
  ? process.env["SCHERMEN_DATUM"]!
  : "2026-12-09";

async function klaar(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 15_000 })
    .catch(() => undefined);
  // BUG-272: elke foto geladen (ook "lazy" onder de vouw), anders verschilt een volledige
  // schermafbeelding van run tot run (gezien: één receptfoto wel/niet geladen).
  await page.evaluate(() => {
    for (const img of Array.from(document.images)) img.loading = "eager";
  });
  await page
    .waitForFunction(() => Array.from(document.images).every((i) => i.complete), null, {
      timeout: 10_000,
    })
    .catch(() => undefined);
  await page.waitForTimeout(700);
}

for (const thema of ["licht", "extra-duidelijk"] as const)
  test(`rondgang ${thema}`, async ({ page }) => {
    await resetDemo(`${DATUM}T12:00:00`);
    if (thema === "extra-duidelijk")
      await fetch(`${NEP}/profiles?id=eq.${DEMO_USER_ID}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ thema: "contrast" }),
      });
    await meldAan(page);
    await voorraadBijhouden(page);
    await zetKlok(page, 17, DATUM);
    if (thema === "extra-duidelijk")
      await page.addInitScript((groot) => {
        window.localStorage.setItem("thema", "contrast");
        document.addEventListener("DOMContentLoaded", () => {
          // M7: SCHERMEN_GROOT=200 voor de controle bij 200 % (zelf bekijken, niet committen).
          document.documentElement.style.fontSize = `${groot}%`;
        });
      }, GROOT);

    let nr = 0;
    const foto = async (naam: string) => {
      await klaar(page);
      nr++;
      await page.screenshot({
        path: `${MAP}/${thema}-${String(nr).padStart(2, "0")}-${naam}.jpg`,
        fullPage: true,
        // Compact genoeg om per wijziging te bewaren (± 100–300 kB per scherm).
        type: "jpeg",
        quality: 80,
        scale: "css",
        // BUG-272: geen lopende overgangen in het beeld (gezien: knoprand in de kookstand).
        animations: "disabled",
        style: 'nav[aria-label="Snelmenu"]{position:static!important}',
      });
    };

    await page.goto("/");
    await foto("vandaag");
    await page.goto("/planner");
    await foto("week");
    await page.goto("/boodschappen");
    await foto("lijst");
    await page.getByRole("button", { name: "Ik ga winkelen" }).click();
    await foto("winkelmodus");
    await page.goto(ZALM);
    await foto("recept");
    await page.getByRole("button", { name: "Start koken" }).first().click();
    await page.getByRole("button", { name: "Begin met koken" }).click();
    await foto("kookstand");
    await page.goto("/voorraad");
    await foto("keuken");
    await page.goto("/inspiratie");
    await foto("ontdek");
    await page.goto("/instellingen");
    await foto("instellingen");
    // Fase 9: de belangrijkste nieuwe schermen (fase 3–8).
    await page.goto("/week-samenstellen");
    await foto("week-samenstellen");
    await page.goto("/mijn-keuken");
    await foto("mijn-keuken");
    await page.goto("/assistent");
    await foto("assistent");
    await page.goto("/abonnement");
    await foto("abonnement");
    await page.goto("/makers/chef-ahmed");
    await foto("maker");
    await page.goto("/instellingen/privacy");
    await foto("privacy");
    // M7: de overige kernschermen uit de kwaliteitsronde.
    await page.goto("/gerechten");
    await foto("recepten");
    await page.goto("/recepten/nieuw");
    await foto("nieuw-recept");
    await page.goto("/mijn-voeding");
    await foto("mijn-allergieen");
    await page.goto("/gezin");
    await foto("gezin");
    await page.goto("/makers");
    await foto("makers");
    // M9-D: winkels, prijzen en budget.
    await page.goto("/mandje");
    await foto("mandje");
    await page.goto("/vergelijken");
    await foto("vergelijken");
    await page.goto("/budget");
    await foto("budget");
    // M9-F: de eigen makerpagina met statistiek (verzonnen maker; cijfers als testgegevens).
    await fetch(`${NEP}/creators`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "c9c9c9c9-0000-4000-8000-0000000000aa",
        user_id: DEMO_USER_ID,
        handle: "marie-kookt",
        naam: "Marie kookt",
        bio: "Desserts en Belgische klassiekers.",
        specialisaties: [],
        omslag_url: null,
        avatar_url: null,
        geverifieerd: false,
        created_at: "2026-11-01T10:00:00Z",
      }),
    });
    await page.goto("/maker");
    await foto("makersstatistiek");
  });
