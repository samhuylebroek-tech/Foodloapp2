/**
 * M9 E-03 — een gesponsord recept draagt zijn label tot in elke plek: planner-voorstel, lijst en
 * winkelmodus (Ontdek, recept en kookstand hadden het al: A-020). Sponsoring verandert niets
 * aan wat er voorgesteld wordt (dat bewijzen de unittests in partners.test.ts).
 * Gezin Peeters (nep-databank, verzonnen partner); klok op een zondag.
 */
import { expect, meldAan, resetDemo, seedDb, test } from "./helpers";
import { alleenDeze, naarSamenstellen, RECEPTEN, rid, ZONDAG } from "./planner-scenario";

test.describe.configure({ timeout: 180_000 });

const HERFST = "5c5c5c5c-0000-4000-8000-000000000001";
const PASTA = RECEPTEN.find((r) => r.n === 4)!;
const SOEP = RECEPTEN.find((r) => r.n === 5)!;

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await alleenDeze([PASTA, SOEP]);
  // De lopende demo-campagne sponsort (verzonnen) ook de pompoensoep.
  await seedDb({
    gesponsorde_items: [
      {
        id: "5e5e5e5e-0000-4000-8000-000000000099",
        campagne_id: HERFST,
        soort: "recept",
        recipe_id: rid(SOEP.n),
        product_naam: null,
        label_tekst: "Gesponsord",
      },
    ],
  });
  await page.clock.setFixedTime(ZONDAG);
  await meldAan(page);
});

test("E-03: gesponsord label in het planner-voorstel, op de lijst en in de winkelmodus", async ({
  page,
}) => {
  await naarSamenstellen(page, { alleenEigen: true });
  await page.getByRole("button", { name: /^Stel mijn menu samen/ }).click();
  const kaarten = page.locator('li[data-status="gekozen"]');
  await expect(kaarten.first()).toBeVisible({ timeout: 30_000 });

  // Elke kaart met de soep draagt het label; geen enkele andere kaart.
  const soep = kaarten.filter({ has: page.locator("[data-titel]", { hasText: SOEP.title }) });
  const pasta = kaarten.filter({ has: page.locator("[data-titel]", { hasText: PASTA.title }) });
  await expect(soep.first()).toBeVisible();
  for (const kaart of await soep.all()) {
    const badge = kaart.getByTestId("gesponsord-badge");
    await expect(badge).toContainText("Gesponsord");
    await expect(badge).toContainText("In samenwerking met Boerderij Hoeve Groen");
  }
  for (const kaart of await pasta.all())
    await expect(kaart.getByTestId("gesponsord-badge")).toHaveCount(0);

  await page.getByRole("button", { name: "Bewaar dit menu" }).click();
  await expect(page.getByRole("heading", { name: "Je menu staat in Week" })).toBeVisible({
    timeout: 30_000,
  });

  // Op de lijst: wat voor de soep nodig is, met label; wat voor de pasta is, zonder.
  await page.goto("/boodschappen");
  const voor = (titel: string) =>
    page
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: new RegExp(`Voor ${titel}$`) }) });
  await expect(voor(SOEP.title).first()).toBeVisible({ timeout: 30_000 });
  for (const rij of await voor(SOEP.title).all()) {
    const badge = rij.getByTestId("gesponsord-badge");
    await expect(badge).toContainText("Gesponsord");
    // Kort op de lijstregel: de partner blijft voor schermlezers en als tooltip.
    await expect(badge).toHaveAttribute("title", /Boerderij Hoeve Groen/);
    await expect(badge).toContainText("Boerderij Hoeve Groen");
  }
  await expect(voor(PASTA.title).first()).toBeVisible();
  for (const rij of await voor(PASTA.title).all())
    await expect(rij.getByTestId("gesponsord-badge")).toHaveCount(0);

  // In de winkelmodus blijft het label staan.
  await page.getByRole("button", { name: "Ik ga winkelen" }).click();
  const winkel = page.getByRole("dialog", { name: "Winkelmodus" });
  await expect(winkel).toBeVisible();
  // Afdeling per afdeling: de room (voor de soep) ligt bij zuivel.
  const room = winkel.getByRole("button", { name: /^room/ }).first();
  for (let i = 0; i < 8 && !(await room.isVisible()); i++)
    await winkel
      .getByRole("button", { name: /Volgende afdeling|Verder/ })
      .first()
      .click();
  await expect(winkel.getByTestId("gesponsord-badge").first()).toContainText("Gesponsord");
});
