/**
 * M10-D (restpunt M10-B): wie kookt per maaltijd (voorstel 0034, alleen nep-databank).
 * Demo-gezin: Marie, Jan, Lotte en Gust. Vandaag: "Stoofvlees met frietjes".
 * - Met de kolom: bewaard op het account (meal_plan.kok_lid_id), met "Ongedaan maken".
 * - Zonder de kolom (productie vóór 0034): bewaard op dit toestel, met die uitleg.
 */
import { axeErnstig, expect, meldAan, nepDb, resetDemo, storing, test, zetKlok } from "./helpers";
import { m10bBeeld, m10bThema } from "./m10b-beeld";

const PLAN_VANDAAG = "cccccccc-0000-4000-8000-000000000000";
const JAN = "aeaeaeae-0000-4000-8000-000000000002";

const kokVan = async (planId: string) =>
  ((await nepDb()).meal_plan ?? []).find((p) => p.id === planId)?.kok_lid_id ?? null;

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await m10bThema(page);
  await meldAan(page);
  await zetKlok(page, 14);
});

async function openBlad(page: import("@playwright/test").Page) {
  await page.goto("/planner");
  await page
    .getByRole("button", { name: "Acties voor Stoofvlees met frietjes" })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Wie eet mee?" }).click();
  return page.getByRole("dialog", { name: "Wie eet mee?" });
}

test("Week: Jan kookt, bewaard op het account, zichtbaar op de weekkaart en ongedaan te maken", async ({
  page,
  extern,
}) => {
  const blad = await openBlad(page);
  const wie = blad.getByTestId("wie-kookt");
  await expect(wie.getByTestId("kookt-tekst")).toHaveText("Nog niet gekozen wie kookt");
  await wie.getByRole("button", { name: /^Wie kookt\?/ }).click();
  const keuze = wie.getByRole("radiogroup", { name: "Wie kookt: Stoofvlees met frietjes" });
  await expect(keuze.getByRole("radio")).toHaveCount(5);
  await keuze.getByRole("radio", { name: "Jan" }).click();
  await expect(keuze.getByRole("radio", { name: "Jan" })).toHaveAttribute("aria-checked", "true");
  await expect(wie.getByTestId("kookt-tekst")).toHaveText("Kookt: Jan");
  await expect(wie.getByTestId("kok-toestel")).toHaveCount(0);
  await expect.poll(() => kokVan(PLAN_VANDAAG)).toBe(JAN);
  expect(await axeErnstig(page)).toEqual([]);
  await m10bBeeld(page, "m10d-wie-kookt", blad);
  // Touch targets: elke keuze minstens 44 px hoog.
  for (const r of await keuze.getByRole("radio").all())
    expect((await r.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await page.reload();
  await expect(page.getByTestId("kookt-tekst").filter({ visible: true }).first()).toHaveText(
    "Kookt: Jan",
  );

  // Ongedaan maken (de melding sluit het blad, zoals bij "Wie eet mee?").
  const blad2 = await openBlad(page);
  await blad2.getByRole("button", { name: /^Wie kookt\?/ }).click();
  await blad2.getByRole("radio", { name: "Nog niemand" }).click();
  await expect.poll(() => kokVan(PLAN_VANDAAG)).toBeNull();
  await page.getByRole("button", { name: "Ongedaan maken" }).click();
  await expect.poll(() => kokVan(PLAN_VANDAAG)).toBe(JAN);
  await page.reload();
  await expect(page.getByTestId("kookt-tekst").filter({ visible: true }).first()).toHaveText(
    "Kookt: Jan",
  );
  void extern;
});

test("Week: 'Nog niemand' wist de kok weer", async ({ page, extern }) => {
  const blad = await openBlad(page);
  const wie = blad.getByTestId("wie-kookt");
  await wie.getByRole("button", { name: /^Wie kookt\?/ }).click();
  await wie.getByRole("radio", { name: "Jan" }).click();
  await expect.poll(() => kokVan(PLAN_VANDAAG)).toBe(JAN);
  await wie.getByRole("radio", { name: "Nog niemand" }).click();
  await expect.poll(() => kokVan(PLAN_VANDAAG)).toBeNull();
  await expect(wie.getByTestId("kookt-tekst")).toHaveText("Nog niet gekozen wie kookt");
  void extern;
});

test("zonder kolom kok_lid_id (vóór 0034): bewaard op dit toestel, geen fout", async ({
  page,
  extern,
}) => {
  await storing({
    pad: "/rest/v1/meal_plan",
    soort: "kolom-ontbreekt",
    kolom: "kok_lid_id",
    keer: 999,
  });
  const blad = await openBlad(page);
  const wie = blad.getByTestId("wie-kookt");
  await wie.getByRole("button", { name: /^Wie kookt\?/ }).click();
  await wie.getByRole("radio", { name: "Jan" }).click();
  await expect(wie.getByTestId("kookt-tekst")).toHaveText("Kookt: Jan");
  await expect(wie.getByTestId("kok-toestel")).toHaveText("Bewaard op dit toestel.");
  await expect(page.getByText(/kon niet bewaard worden/)).toHaveCount(0);
  expect(await kokVan(PLAN_VANDAAG)).toBeNull();
  // De rest van het weekmenu werkt gewoon.
  await expect(blad.getByTestId("eet-mee")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("kookt-tekst").filter({ visible: true }).first()).toHaveText(
    "Kookt: Jan",
  );
  void extern;
});

test("databank faalt: duidelijke melding, niets veranderd", async ({ page, extern }) => {
  const blad = await openBlad(page);
  await storing({ pad: "/rest/v1/meal_plan", soort: "fout", methode: "PATCH", keer: 1 });
  const wie = blad.getByTestId("wie-kookt");
  await wie.getByRole("button", { name: /^Wie kookt\?/ }).click();
  await wie.getByRole("radio", { name: "Jan" }).click();
  await expect(
    page.getByText("Wie kookt, kon niet bewaard worden. Probeer het opnieuw."),
  ).toBeVisible();
  await expect(wie.getByTestId("kookt-tekst")).toHaveText("Nog niet gekozen wie kookt");
  expect(await kokVan(PLAN_VANDAAG)).toBeNull();
  void extern;
});
