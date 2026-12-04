/**
 * M6 — wat zonder externe toegang af kan (alleen nep-databank, verzonnen gegevens).
 * A-010 restjesdag en variatie over weken · A-056 gedeelde foto via het deelmenu · A-008 compacte
 * lege vakken · A-029 lijstkeuze · A-057 credits per foto · Vraag Foodlo na herladen.
 */
import type { Page } from "@playwright/test";
import { DEMO_USER_ID } from "./demo-data.mjs";
import { expect, meldAan, nepDb, resetDemo, test, zetKlok } from "./helpers";

const NEP = "http://127.0.0.1:54439/rest/v1";
const ZALM = "aaaaaaaa-0000-4000-8000-000000000003";
const iso = (d: Date) => d.toLocaleDateString("sv-SE");
const plus = (datum: string, n: number) => {
  const d = new Date(`${datum}T12:00:00`);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const maandag = (d = new Date()) => {
  const m = new Date(d);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return iso(m);
};

test.describe.configure({ timeout: 180_000 });

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 14);
});

async function stelSamen(page: Page) {
  await page.getByRole("button", { name: /^Stel mijn menu samen/ }).click();
  await expect(page.locator("li[data-voorstel]").first()).toBeVisible({ timeout: 60_000 });
}

test("A-010: Foodlo stelt een restjesdag voor met je restje, één tik en klaar", async ({
  page,
  extern,
}) => {
  const vandaag = iso(new Date());
  await page.addInitScript(
    ([sleutel, waarde]) => {
      if (!window.localStorage.getItem(sleutel!)) window.localStorage.setItem(sleutel!, waarde!);
    },
    [
      `foodlo:restjes:${DEMO_USER_ID}`,
      JSON.stringify([
        {
          id: "r-m6",
          titel: "Zalm van gisteren",
          receptId: ZALM,
          porties: 2,
          gekookt: Date.now() - 86400000,
        },
      ]),
    ],
  );
  await page.goto("/week-samenstellen");
  const dag = page.locator(`li[data-dag="${vandaag}"]`);
  await expect(dag).toBeVisible({ timeout: 30_000 });
  // Vandaag staat in de demo misschien al iets gepland: eerst "Plannen" aanzetten.
  const plannen = dag.getByRole("checkbox", { name: "Plannen" });
  if (!(await plannen.isChecked())) await plannen.check();

  const voorstel = page.getByTestId("restjesdag-voorstel");
  await expect(voorstel).toBeVisible();
  await expect(voorstel).toHaveAttribute("data-datum", vandaag);
  await expect(voorstel).toContainText("Zalm van gisteren (2 porties)");
  await voorstel.getByRole("button", { name: /wordt een restjesdag$/ }).click();
  await expect(dag.getByRole("button", { name: "Restjesdag", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Eén restjesdag volstaat: het voorstel verdwijnt.
  await expect(voorstel).toHaveCount(0);

  await stelSamen(page);
  const kaart = page.locator(`li[data-voorstel="${vandaag}"]`).first();
  await expect(kaart).toHaveAttribute("data-status", "restjes");
  await expect(kaart.locator("[data-restjes-dag]")).toContainText("Zalm van gisteren");
  expect(extern).toEqual([]);
});

test("A-010: wat de vorige weken op het menu stond, komt niet meteen terug", async ({ page }) => {
  // Lege geschiedenis: alleen wat deze test zelf plant.
  await fetch(`${NEP}/meal_plan?user_id=eq.${DEMO_USER_ID}`, { method: "DELETE" });
  const week1 = plus(maandag(), 7);
  const week3 = plus(maandag(), 21);

  const titels = async () =>
    (await page.locator("li[data-voorstel] [data-titel]").allInnerTexts()).map((t) => t.trim());

  await page.goto(`/week-samenstellen?week=${week1}`);
  await stelSamen(page);
  const eerste = await titels();
  expect(eerste.length).toBeGreaterThanOrEqual(5);
  await page.getByRole("button", { name: "Bewaar dit menu" }).click();
  await expect(page.getByRole("heading", { name: "Je menu staat in Week" })).toBeVisible({
    timeout: 30_000,
  });
  await expect
    .poll(
      async () =>
        ((await nepDb()).meal_plan ?? []).filter(
          (p) => p["user_id"] === DEMO_USER_ID && String(p["plan_date"]) >= week1,
        ).length,
    )
    .toBe(eerste.length);

  // Twee weken later: dezelfde gerechten zakken (variatie over 3 weken).
  await page.goto(`/week-samenstellen?week=${week3}`);
  await stelSamen(page);
  const later = await titels();
  expect(later.length).toBeGreaterThanOrEqual(5);
  const herhaald = later.filter((t) => eerste.includes(t));
  expect(herhaald, `herhaald: ${herhaald.join(", ")}`).toEqual([]);
});

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("A-056: een foto via het deelmenu komt mee (service worker, alleen op dit toestel)", async ({
  page,
  extern,
}) => {
  await page.goto("/");
  // De service worker moet deze pagina beheren (zoals op een telefoon met de app geïnstalleerd).
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 })
    .toBe(true);

  // Het deelmenu doet een POST-navigatie (multipart) naar /api/delen, met twee foto's.
  const naar = page.waitForURL(/\/recepten\/nieuw\?gedeeldefoto=/);
  await page.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/api/delen";
    form.enctype = "multipart/form-data";
    const veld = document.createElement("input");
    veld.type = "file";
    veld.name = "bestanden";
    veld.multiple = true;
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "bladzijde-1.png", { type: "image/png" }));
    dt.items.add(new File([bytes], "bladzijde-2.png", { type: "image/png" }));
    veld.files = dt.files;
    form.appendChild(veld);
    document.body.appendChild(form);
    form.submit();
  }, PNG);
  await naar;

  await expect(page.getByRole("button", { name: /Foto van recept/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("gedeelde-foto")).toContainText("Je gedeelde foto's staan klaar");
  await expect(page.getByTestId("gekozen-fotos")).toContainText("2 foto's");
  await expect(page.getByRole("img", { name: "Foto 2" })).toBeVisible();
  // Geen uitleg "kies de foto nog eens": de foto kwam mee.
  await expect(page.getByTestId("import-fout")).toHaveCount(0);
  // A-057: vooraf gezegd wat het lezen kost (demo: testmodus, kost niets).
  await expect(page.getByTestId("foto-kost")).toContainText("elke foto één keer");
  // Opgehaald = gewist: niets blijft in de cache van het toestel.
  await expect
    .poll(() =>
      page.evaluate(async () => (await (await caches.open("foodlo-gedeeld-v1")).keys()).length),
    )
    .toBe(0);
  // Na herladen is de foto weg (en zegt Foodlo eerlijk dat je ze opnieuw kiest).
  await page.reload();
  await expect(page.getByTestId("import-fout")).toContainText("Je deelde een foto");
  expect(extern).toEqual([]);
});

test("A-008: lege ontbijt- en middagvakken zijn klein; het avondeten staat boven de vouw", async ({
  page,
}) => {
  await page.goto("/planner");
  const breed = (page.viewportSize()?.width ?? 0) >= 1280;
  if (breed) {
    // Desktop: 7 kolommen. Lege momenten zijn kleine knoppen, de avondmaaltijden blijven zichtbaar.
    const week = page.getByRole("region", { name: "Weekoverzicht" });
    await expect(week).toBeVisible({ timeout: 30_000 });
    const leeg = week
      .getByTestId("nog-vrij-raster")
      .getByRole("button", { name: /^Gerecht toevoegen: (ontbijt|middageten)/ });
    await expect(leeg.first()).toBeVisible();
    const maat = await leeg.first().boundingBox();
    expect(maat!.height).toBeGreaterThanOrEqual(44);
    expect(maat!.height).toBeLessThan(60);
    // Elk gepland gerecht begint boven de vouw (geen lege vakken ervoor).
    const gerechten = week.getByRole("link");
    await expect(gerechten.first()).toBeVisible();
    const hoogte = page.viewportSize()!.height;
    for (const g of await gerechten.all()) expect((await g.boundingBox())!.y).toBeLessThan(hoogte);
    return;
  }
  // Telefoon: lege momenten als kleine knoppen onder het geplande gerecht ("Nog vrij").
  await page
    .getByRole("button", { name: /Hele week|Toon de hele week/ })
    .first()
    .click();
  const vrij = page.getByTestId("nog-vrij").filter({ visible: true }).first();
  await expect(vrij).toBeVisible({ timeout: 30_000 });
  await expect(vrij).toContainText("Nog vrij:");
  const knop = vrij.getByRole("button", { name: /^Gerecht toevoegen: / }).first();
  const maat = await knop.boundingBox();
  expect(maat!.height).toBeGreaterThanOrEqual(44);
  expect(maat!.height).toBeLessThan(60);
});

test("A-029: de lijstkeuze staat er alleen als er meer dan één lijst is", async ({ page }) => {
  const LIJSTKEUZE = "andere lijst kiezen";
  await page.goto("/boodschappen");
  await expect(page.getByRole("checkbox", { name: "melk als gekocht aanvinken" })).toBeVisible({
    timeout: 30_000,
  });
  // Demo: een eigen lijst en de gezinslijst → keuze zichtbaar.
  await expect(page.getByRole("button", { name: new RegExp(LIJSTKEUZE) })).toHaveCount(1);

  // Alleen de eigen lijst: geen keuze, de titel "Boodschappen" maar één keer.
  const db = await nepDb();
  const eigen = (db.shopping_lists ?? []).find(
    (l) => l["user_id"] === DEMO_USER_ID && !l["group_id"],
  )!;
  await fetch(`${NEP}/shopping_lists?id=neq.${eigen["id"]}`, { method: "DELETE" });
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "melk als gekocht aanvinken" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("button", { name: new RegExp(LIJSTKEUZE) })).toHaveCount(0);
  await expect(page.getByText("Boodschappen", { exact: true })).toHaveCount(1);
});

test("Vraag Foodlo: het gesprek blijft na herladen, zonder voorstel en zonder gezondheidsgegevens", async ({
  page,
  extern,
}) => {
  await page.goto("/assistent");
  const veld = page.getByRole("textbox", { name: "Of typ zelf je vraag" });
  const gesprek = page.getByRole("list", { name: "Gesprek" });
  await veld.fill("Plan volgende week goedkoop");
  await page.getByRole("button", { name: "Vraag", exact: true }).click();
  await expect(page.locator("[data-voorstel]").last()).toBeVisible({ timeout: 30_000 });
  await veld.fill("Lotte is allergisch voor noten");
  await page.getByRole("button", { name: "Vraag", exact: true }).click();
  await expect(gesprek).toContainText("Lotte is allergisch voor noten");

  await page.reload();
  await expect(gesprek).toContainText("Plan volgende week goedkoop", { timeout: 30_000 });
  // Het voorstel van toen is niet meer uit te voeren: geen "Doe maar", wel uitleg.
  await expect(page.locator("[data-voorstel]")).toHaveCount(0);
  await expect(page.getByTestId("voorstel-na-herladen").first()).toBeVisible();
  // Wat over allergie ging, is niet bewaard.
  await expect(gesprek).not.toContainText("allergisch voor noten");
  await expect(gesprek).toContainText("Dat bewaren we niet na herladen");
  const opslag = await page.evaluate(() => JSON.stringify(window.sessionStorage));
  expect(opslag).not.toContain("allergisch");
  // Een vervolgvraag werkt nog.
  await veld.fill("Wat kan ik maken met kip en paprika?");
  await page.getByRole("button", { name: "Vraag", exact: true }).click();
  await expect(gesprek).toContainText("kip en paprika");
  expect(extern).toEqual([]);
});
