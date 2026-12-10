/**
 * M10-D (DEEL 3B/6): "Populair" op Ontdek op basis van likes (nabootsing van voorstel 0035).
 * - volgorde op aantal likes, alleen vanaf 5, nooit wie;
 * - harde filter op allergie en dieet (veiligheid.ts) met uitleg zonder te zeggen welk recept;
 * - open melding → niet in Populair;
 * - zonder de databankfunctie (productie vóór 0035) → geen rij, Ontdek werkt gewoon.
 */
import type { Page } from "@playwright/test";
import { DEMO_USER_ID, MAKER_RECEPT } from "./demo-data.mjs";
import {
  axeErnstig,
  expect,
  heeftHorizontaleScroll,
  meldAan,
  resetDemo,
  seedDb,
  storing,
  test,
} from "./helpers";
import { m10bBeeld, m10bThema } from "./m10b-beeld";

test.describe.configure({ timeout: 120_000 });

const gebruiker = (i: number) => `bbbb0000-0000-4000-8000-0000000000${String(i).padStart(2, "0")}`;

async function likes(aantallen: Record<string, number>) {
  let n = 0;
  const rijen = Object.entries(aantallen).flatMap(([recipe_id, aantal]) =>
    Array.from({ length: aantal }, (_, i) => ({
      id: `1ce20000-0000-4000-8000-0000000000${String(n++).padStart(2, "0")}`,
      recipe_id,
      user_id: gebruiker(i),
    })),
  );
  await seedDb({ recept_likes: rijen });
}

async function kennismaking(page: Page, k: { allergieen: string[]; dieet?: string }) {
  await page.addInitScript(
    ([id, waarde]) => window.localStorage.setItem(`foodlo:kennismaking:${id}`, waarde),
    [DEMO_USER_ID, JSON.stringify(k)] as const,
  );
}

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await m10bThema(page);
  await meldAan(page);
  await likes({
    [MAKER_RECEPT.tajine]: 7,
    [MAKER_RECEPT.wortelsoep]: 6,
    [MAKER_RECEPT.stoemp]: 5,
    [MAKER_RECEPT.linzen]: 3,
  });
});

test("Populair: meeste likes eerst, alleen vanaf 5, nooit wie", async ({ page, extern }) => {
  await page.goto("/inspiratie");
  const rij = page.getByTestId("populair");
  await expect(rij.getByRole("heading", { name: "Populair" })).toBeVisible({ timeout: 30_000 });
  const items = rij.getByRole("list", { name: "Populaire recepten" }).getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("Kip-tajine met abrikozen");
  await expect(items.nth(0)).toContainText("7 mensen vinden dit leuk");
  await expect(items.nth(1)).toContainText("Wortelsoep met sinaasappel");
  await expect(items.nth(2)).toContainText("Stoemp met prei en spekjes");
  await expect(rij).not.toContainText("Linzensalade");
  await expect(rij.getByTestId("populair-verborgen")).toHaveCount(0);
  expect(await heeftHorizontaleScroll(page)).toBe(false);
  expect(await axeErnstig(page)).toEqual([]);
  await m10bBeeld(page, "m10d-populair", rij);
  await items.nth(1).getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/recepten/${MAKER_RECEPT.wortelsoep}`));
  expect(extern).toEqual([]);
});

test("Populair: notenallergie en vegetarisch filteren hard, met uitleg", async ({
  page,
  extern,
}) => {
  await kennismaking(page, { allergieen: ["noten"], dieet: "vegetarisch" });
  await page.goto("/inspiratie");
  const rij = page.getByTestId("populair");
  await expect(rij.getByRole("heading", { name: "Populair" })).toBeVisible({ timeout: 30_000 });
  const items = rij.getByRole("list", { name: "Populaire recepten" }).getByRole("listitem");
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText("Wortelsoep met sinaasappel");
  await expect(rij).not.toContainText("tajine");
  await expect(rij).not.toContainText("Stoemp");
  await expect(rij.getByTestId("populair-verborgen")).toHaveText(
    "2 populaire recepten tonen we niet: ze passen niet bij je allergieën of eetwijze.",
  );
  expect(extern).toEqual([]);
});

test("Populair: open melding → niet in de rij", async ({ page, extern }) => {
  await seedDb({
    content_meldingen: [
      {
        id: "1ce2aaaa-0000-4000-8000-000000000001",
        melder_id: gebruiker(1),
        soort: "recept",
        doel_id: MAKER_RECEPT.tajine,
        reden: "onveilig",
        status: "open",
      },
    ],
  });
  await page.goto("/inspiratie");
  const rij = page.getByTestId("populair");
  await expect(rij.getByRole("listitem")).toHaveCount(2, { timeout: 30_000 });
  await expect(rij).not.toContainText("tajine");
  expect(extern).toEqual([]);
});

test("zonder databankfunctie (vóór voorstel 0035): geen rij, Ontdek werkt", async ({
  page,
  extern,
}) => {
  await storing({ pad: "/rest/v1/rpc/populaire_recepten", soort: "functie-ontbreekt", keer: 50 });
  await page.goto("/inspiratie");
  await expect(page.getByRole("list", { name: "Alle ideeën" })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("populair")).toHaveCount(0);
  await expect(page.getByText(/kon niet geladen worden/)).toHaveCount(0);
  expect(extern).toEqual([]);
});
