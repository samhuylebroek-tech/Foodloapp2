/**
 * M10-B (DEEL 6, B-01) — "Vind ik leuk" op een openbaar recept van een maker, tegen de nep-databank
 * (nabootsing van voorstel 0033, niet uitgevoerd in productie):
 * - liken en weer weghalen; alleen je eigen rij in de databank;
 * - de telling is een totaal, onder 5 nooit exact; nooit wie;
 * - open melding → geen knop en geen telling;
 * - zonder de tabel (productie vóór 0033) → niets, de rest van de pagina werkt.
 */
import type { Page } from "@playwright/test";
import { DEMO_USER_ID, MAKER_USERS } from "./demo-data.mjs";
import {
  axeErnstig,
  expect,
  heeftHorizontaleScroll,
  meldAan,
  nepDb,
  resetDemo,
  seedDb,
  storing,
  test,
} from "./helpers";
import { m10bBeeld, m10bThema } from "./m10b-beeld";

test.describe.configure({ timeout: 120_000 });

const RECEPT = "a7a7a7a7-0000-4000-8000-000000000001"; // Wortelsoep met sinaasappel (Lotte, openbaar)
const pagina = (page: Page) => page.goto(`/recepten/${RECEPT}`);
const likes = async () =>
  ((await nepDb()).recept_likes ?? []).filter((l) => l["recipe_id"] === RECEPT);

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await m10bThema(page);
  await meldAan(page);
});

test("liken en weghalen: alleen een totaal, onder 5 nooit exact, alleen je eigen rij", async ({
  page,
  extern,
}) => {
  await pagina(page);
  const blok = page.getByTestId("vind-ik-leuk");
  await expect(blok).toBeVisible({ timeout: 30_000 });
  await expect(blok).toContainText("Nog niemand vindt dit leuk");
  const knop = blok.getByRole("button", { name: "Vind ik leuk" });
  await expect(knop).toHaveAttribute("aria-pressed", "false");
  expect(await axeErnstig(page)).toEqual([]);
  expect(await heeftHorizontaleScroll(page)).toBe(false);
  const maat = await knop.boundingBox();
  expect(maat!.height).toBeGreaterThanOrEqual(44);

  await knop.click();
  await expect(blok.getByRole("button", { name: "Je vindt dit leuk" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(blok).toContainText("Minder dan 5 mensen vinden dit leuk");
  await expect.poll(async () => (await likes()).length).toBe(1);
  expect((await likes())[0]!["user_id"]).toBe(DEMO_USER_ID);
  // Nooit een naam of lijst van wie.
  await expect(blok).not.toContainText(/Marie|Lotte|Jan/);

  // Na herladen blijft het staan (uit de databank).
  await page.reload();
  await expect(
    page.getByTestId("vind-ik-leuk").getByRole("button", { name: "Je vindt dit leuk" }),
  ).toBeVisible({
    timeout: 30_000,
  });
  await page.getByTestId("vind-ik-leuk").getByRole("button", { name: "Je vindt dit leuk" }).click();
  await expect(
    page.getByTestId("vind-ik-leuk").getByRole("button", { name: "Vind ik leuk" }),
  ).toBeVisible();
  await expect.poll(async () => (await likes()).length).toBe(0);
  expect(extern).toEqual([]);
});

test("vanaf 5 likes het getal; open melding → geen knop en geen telling", async ({
  page,
  extern,
}) => {
  const anderen = Object.values(MAKER_USERS);
  await seedDb({
    recept_likes: [
      ...anderen,
      "aaaa0001-0000-4000-8000-000000000001",
      "aaaa0001-0000-4000-8000-000000000002",
      "aaaa0001-0000-4000-8000-000000000003",
    ].map((u, i) => ({
      id: `1ce10000-0000-4000-8000-00000000000${i}`,
      recipe_id: RECEPT,
      user_id: u,
    })),
  });
  await pagina(page);
  const blok = page.getByTestId("vind-ik-leuk");
  await expect(blok).toContainText("6 mensen vinden dit leuk", { timeout: 30_000 });
  await blok.getByRole("button", { name: "Vind ik leuk" }).click();
  await expect(blok).toContainText("7 mensen vinden dit leuk");
  await m10bBeeld(page, "m10b-vind-ik-leuk", blok.locator(".."));

  await seedDb({
    content_meldingen: [
      {
        id: "1ce1aaaa-0000-4000-8000-000000000001",
        melder_id: anderen[0],
        soort: "recept",
        doel_id: RECEPT,
        reden: "onveilig",
        status: "open",
      },
    ],
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Wortelsoep met sinaasappel").first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("vind-ik-leuk")).toHaveCount(0);
  expect(extern).toEqual([]);
});

test("zonder de tabel (productie vóór voorstel 0033): geen knop, de receptpagina werkt", async ({
  page,
  extern,
}) => {
  await storing({ pad: "/rest/v1/recept_likes", soort: "ontbreekt", keer: 50 });
  await pagina(page);
  await expect(page.getByText("Wortelsoep met sinaasappel").first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("button", { name: /^Bewaar(d)? in/ }).first()).toBeVisible();
  await expect(page.getByTestId("vind-ik-leuk")).toHaveCount(0);
  expect(extern).toEqual([]);
});
