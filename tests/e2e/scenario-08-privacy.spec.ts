/**
 * M9-G acceptatiescenario 8 — privacy in de echte schermen: gebruiker B (een ander huishouden)
 * ziet niets van gebruiker A (Marie, het demogezin): geen weekmenu, geen boodschappen, geen
 * voorraad, geen privérecepten (ook niet via een rechtstreekse link), geen gezinsleden of
 * allergieën. Openbare, goedgekeurde makerrecepten ziet B wel.
 *
 * De nep-Supabase kent standaard geen RLS; deze spec zet de strikte nabootsing aan
 * (/__privacy?aan=1, zie fake-supabase.mjs). Die is strenger dan productie (delen tussen
 * accounts wordt niet nagebootst). De echte databankregels (A/B, verschillende gezinnen,
 * partner, maker) zijn bewezen met PGlite in tests/rls/acceptatie-08.mjs.
 * Status G: niets; alles hier is emuleerbaar.
 */
import type { Page } from "@playwright/test";
import { expect, meldAan, NEP_SUPABASE, resetDemo, test, zetKlok } from "./helpers";

const B = "b8b8b8b8-0000-4000-8000-000000000001";
const STOOFVLEES = "aaaaaaaa-0000-4000-8000-000000000001";

async function streng() {
  await fetch(`${NEP_SUPABASE}/__privacy?aan=1`);
}

/** Wacht tot de pagina geladen is (geen laadbalk/skeleton meer in main). */
async function geladen(page: Page) {
  await expect(page.locator("main")).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
}

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await streng();
  await zetKlok(page, 14);
});

test("controle: A (Marie) ziet met de strikte regels gewoon haar eigen gegevens", async ({
  page,
  extern,
}) => {
  await meldAan(page);
  await page.goto("/boodschappen");
  await expect(page.getByRole("checkbox", { name: "melk als gekocht aanvinken" })).toBeVisible({
    timeout: 30_000,
  });
  await page.goto(`/recepten/${STOOFVLEES}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Stoofvlees met frietjes" }),
  ).toBeVisible({ timeout: 30_000 });
  await page.goto("/gezin");
  await expect(page.getByText("Gust").first()).toBeVisible({ timeout: 30_000 });
  void extern;
});

test("B ziet niets van A: week, lijst, voorraad, recepten, rechtstreekse link, gezin", async ({
  page,
  extern,
}) => {
  await meldAan(page, B);

  // Week: geen enkele geplande maaltijd van Marie.
  await page.goto("/planner");
  await geladen(page);
  await expect(page.getByRole("tab", { name: /gepland/ })).toHaveCount(0);
  await expect(page.getByText("Stoofvlees met frietjes")).toHaveCount(0);

  // Lijst: geen producten van Marie.
  await page.goto("/boodschappen");
  await geladen(page);
  for (const p of ["melk", "brood", "zalmfilet", "jonge kaas"])
    await expect(page.getByRole("checkbox", { name: `${p} als gekocht aanvinken` })).toHaveCount(0);

  // Voorraad: niets van Marie.
  await page.goto("/voorraad");
  await geladen(page);
  for (const p of ["olijfolie", "pompoen"])
    await expect(page.locator("main").getByText(p, { exact: true })).toHaveCount(0);

  // Recepten: Maries privérecepten niet in het kookboek ...
  await page.goto("/recepten");
  await geladen(page);
  for (const t of ["Stoofvlees met frietjes", "Romige pompoensoep", "Chocolademousse"])
    await expect(page.getByText(t)).toHaveCount(0);

  // ... en ook niet via een rechtstreekse link: geen titel, geen ingrediënten.
  await page.goto(`/recepten/${STOOFVLEES}`);
  await geladen(page);
  await expect(page.getByRole("heading", { name: "Stoofvlees met frietjes" })).toHaveCount(0);
  await expect(page.getByText("donker bier")).toHaveCount(0);

  // Gezin: Maries gezinsleden en hun allergieën/dieet zijn onzichtbaar.
  await page.goto("/gezin");
  await geladen(page);
  for (const n of ["Gust", "Lotte", "Jan"])
    await expect(page.locator("main").getByText(n, { exact: true })).toHaveCount(0);

  // Openbaar, goedgekeurd makerrecept: wel zichtbaar.
  await page.goto("/recepten/a7a7a7a7-0000-4000-8000-000000000001");
  await expect(
    page.getByRole("heading", { level: 1, name: "Wortelsoep met sinaasappel" }),
  ).toBeVisible({ timeout: 30_000 });

  void extern;
});
