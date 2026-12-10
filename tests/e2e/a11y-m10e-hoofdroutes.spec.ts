/**
 * M10-E (DEEL 8) — axe-sweep over ALLE gebruikersroutes (src/routes zonder beheer/api), in het
 * lichte thema en in "Extra duidelijk" met tekst 200 %. Draait op mobiel-390 (en desktop).
 * Per groep een eigen test, zodat een fout meteen zegt waar. Doel: 0 meldingen "serious" of
 * "critical" (WCAG 2.2 AA-tags) en nergens opzij scrollen. Alleen nep-databank.
 * Beheerschermen: a11y-volledig.spec.ts. De M5-lijst (a11y-m5-alle) blijft daarnaast bestaan.
 */
import type { Page } from "@playwright/test";
import { PARTNER_IDS } from "./demo-data.mjs";
import { axeErnstig, expect, heeftHorizontaleScroll, meldAan, resetDemo, test } from "./helpers";

test.describe.configure({ timeout: 600_000 });

const ZALM = "/recepten/aaaaaaaa-0000-4000-8000-000000000001";
const PARTNER_GEBRUIKER = "5a5a5a5a-0000-4000-8000-000000000001";

const GROEPEN: { naam: string; paden: string[]; wie: "demo" | "partner" | "afgemeld" }[] = [
  {
    naam: "koken en boodschappen",
    wie: "demo",
    paden: [
      "/",
      "/planner",
      "/week-samenstellen",
      "/boodschappen",
      "/aanvullen",
      "/gerechten",
      "/voorraad",
      ZALM,
      `${ZALM}?koken=1`,
      `${ZALM}/bewerken`,
      "/recepten/nieuw",
      "/mandje",
      "/vergelijken",
      "/budget",
    ],
  },
  {
    naam: "ontdekken en makers",
    wie: "demo",
    paden: [
      "/inspiratie",
      "/inspiratie/eeeeeeee-0000-4000-8000-000000000014",
      "/makers",
      "/makers/chef-ahmed",
      "/verzamelingen/e7e7e7e7-0000-4000-8000-000000000003",
      `/partners/${PARTNER_IDS.hoeve}`,
      "/assistent",
      "/assistent?van=week",
      "/maker",
    ],
  },
  {
    naam: "account en gezin",
    wie: "demo",
    paden: [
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
      "/meldingen",
      "/premium",
      "/abonnement",
      "/credits",
      "/privacy",
    ],
  },
  {
    naam: "hulp en eerste stappen",
    wie: "demo",
    paden: [
      "/hulp",
      "/hulp/tutorials",
      "/hulp/vandaag",
      "/feedback",
      "/info",
      "/installeren",
      "/eerste-stappen",
      "/eerste-week",
      "/rondleiding",
      "/kennismaking",
      "/deel",
    ],
  },
  {
    naam: "afgemeld",
    wie: "afgemeld",
    paden: ["/aanmelden", "/wachtwoord-herstellen", "/welkom", "/uitnodiging", "/privacy", "/info"],
  },
  {
    naam: "partnerportaal",
    wie: "partner",
    paden: [
      "/partner",
      "/partner/profiel",
      "/partner/producten",
      "/partner/campagnes",
      "/partner/gesponsord",
      "/partner/samenwerkingen",
      "/partner/rapportage",
      "/partner/team",
      "/partner/abonnement",
    ],
  },
];

async function wacht(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, {
      timeout: 15_000,
    })
    .catch(() => undefined);
  await page.waitForTimeout(400);
}

for (const groep of GROEPEN)
  for (const groot of [false, true])
    test(`axe ${groep.naam}: ${groot ? "Extra duidelijk 200 %" : "licht"}`, async ({ page }) => {
      await resetDemo("2026-12-09T12:00:00");
      if (groot)
        await page.addInitScript(() => {
          window.localStorage.setItem("thema", "contrast");
          document.addEventListener("DOMContentLoaded", () => {
            document.documentElement.style.fontSize = "200%";
          });
        });
      if (groep.wie === "demo") await meldAan(page);
      if (groep.wie === "partner") await meldAan(page, PARTNER_GEBRUIKER);
      const fouten: string[] = [];
      for (const pad of groep.paden) {
        const antwoord = await page.goto(pad);
        await wacht(page);
        if ((antwoord?.status() ?? 200) >= 500) fouten.push(`${pad}: status ${antwoord?.status()}`);
        if (await heeftHorizontaleScroll(page)) fouten.push(`${pad}: scrolt opzij`);
        for (const a of await axeErnstig(page)) fouten.push(`${pad}: ${a}`);
      }
      expect(fouten).toEqual([]);
    });
