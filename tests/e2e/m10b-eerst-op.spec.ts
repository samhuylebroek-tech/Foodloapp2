/**
 * M10-B (DEEL 3D) — voorraad: "Gebruik eerst" / "Al … dagen in huis" (houdbaarheid als richtwaarde), "Bijna op" met één
 * tik op de lijst (en ongedaan maken), tegen de nep-databank met een vaste klok.
 * Bewijst het gedrag in de demo; geen echte houdbaarheidsdatum (Foodlo kent die niet).
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import {
  axeErnstig,
  expect,
  heeftHorizontaleScroll,
  meldAan,
  nepDb,
  resetDemo,
  seedDb,
  test,
  voorraadBijhouden,
  zetKlok,
} from "./helpers";

const NEP = "http://127.0.0.1:54439/rest/v1";
const klok = () => {
  const d = new Date();
  d.setHours(17, 0, 0, 0);
  return d.getTime();
};

test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page }) => {
  await resetDemo();
  // Rundvlees al 5 dagen in huis (vlees: drempel 2 dagen); mosterd bijna op (100 g).
  const geleden = new Date(klok() - 5 * 86400000).toISOString();
  await fetch(`${NEP}/pantry_items?naam=eq.rundvlees`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ created_at: geleden, updated_at: geleden }),
  });
  const nu = new Date(klok()).toISOString();
  await seedDb({
    pantry_items: [
      {
        id: "99999999-0000-4000-8000-0000000000a1",
        user_id: DEMO_USER_ID,
        naam: "mosterd",
        hoeveelheid: 100,
        eenheid: "g",
        created_at: nu,
        updated_at: nu,
      },
    ],
  });
  await meldAan(page);
  await voorraadBijhouden(page);
  await zetKlok(page, 17);
});

test("Gebruik eerst en Bijna op: richtwaarde, één tik op de lijst, ongedaan maken", async ({
  page,
  extern,
}) => {
  await page.goto("/voorraad");
  // Per product: "Al 5 dagen in huis" (richtwaarde), en bovenaan "Wat kan ik koken?" de notitie
  // "Gebruik eerst" met recepten die het opmaken bovenaan.
  const rund = page
    .getByRole("listitem")
    .filter({ hasText: /^rundvlees/ })
    .first();
  await expect(rund).toContainText("Al 5 dagen in huis", { timeout: 30_000 });
  const notitie = page.getByRole("note", { name: "Gebruik eerst" });
  await expect(notitie).toContainText("rundvlees");
  await expect(notitie).toContainText("staan bovenaan");
  // Mosterd is vers: geen "dagen in huis", wel "Bijna op".
  const mosterd = page
    .getByRole("listitem")
    .filter({ hasText: /^mosterd/ })
    .first();
  await expect(mosterd).toContainText("Bijna op");
  await expect(mosterd).not.toContainText("dagen in huis");
  expect(await axeErnstig(page)).toEqual([]);
  expect(await heeftHorizontaleScroll(page)).toBe(false);

  const opLijst = () =>
    (nepDb() as Promise<Record<string, Record<string, unknown>[]>>).then((db) =>
      (db.shopping_items ?? []).filter((i) => String(i["name"]).toLowerCase() === "mosterd"),
    );
  const voor = (await opLijst()).length;
  await page.getByRole("button", { name: "mosterd op mijn lijst" }).click();
  await expect(page.getByText("mosterd staat op je lijst")).toBeVisible();
  await expect.poll(async () => (await opLijst()).length).toBe(voor + 1);
  // Nog eens: niet dubbel.
  await page.getByRole("button", { name: "mosterd op mijn lijst" }).click();
  await expect(page.getByText("mosterd staat al op je lijst")).toBeVisible();
  expect((await opLijst()).length).toBe(voor + 1);
  await page.getByRole("button", { name: "Ongedaan maken" }).first().click();
  await expect.poll(async () => (await opLijst()).length).toBe(voor);
  expect(extern).toEqual([]);
});

test("Slimme voorstellen uit: geen 'Gebruik eerst'-notitie", async ({ page, extern }) => {
  await page.addInitScript(
    (id) => window.localStorage.setItem(`foodlo:slim:${id}`, "uit"),
    DEMO_USER_ID,
  );
  await page.goto("/voorraad");
  await expect(page.getByRole("heading", { name: "In huis" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("rundvlees").first()).toBeVisible();
  await expect(page.getByRole("note", { name: "Gebruik eerst" })).toHaveCount(0);
  expect(extern).toEqual([]);
});
