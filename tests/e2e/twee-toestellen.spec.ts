/**
 * M2 (A-035) — Twee toestellen, zelfde account (Marie). Alleen nep-databank: daar bestaat de tabel
 * `persoonlijke_voeding` (voorstel 0009); in productie pas na de migratie (zie MIGRATIE-RUNBOOK).
 * - allergie op toestel A → geldt op toestel B (receptdetail, kookstand, planner), zonder herladen;
 * - tegelijk wijzigen → samengevoegd (unie) met melding, niets verloren;
 * - toestemming intussen ingetrokken → niet stil opnieuw aangemaakt;
 * - lijst, voorraad en weekmenu: wijziging op A → B bijgewerkt; offline afvinken → later verstuurd;
 * - tabel ontbreekt → eerlijk "wacht op activatie", waarschuwingen werken op het toestel.
 */
import type { Browser, Page } from "@playwright/test";
import { DEMO_USER_ID } from "./demo-data.mjs";
import { expect, meldAan, nepDb, resetDemo, seedDb, storing, test, zetKlok } from "./helpers";

const BOLOGNESE = "aaaaaaaa-0000-4000-8000-000000000004"; // spaghetti (gluten), selder

test.describe.configure({ timeout: 150_000 });

async function toestelB(page: Page) {
  const browser = page.context().browser() as Browser;
  const ctx = await browser.newContext({
    baseURL: "http://127.0.0.1:4339",
    locale: "nl-BE",
    timezoneId: "Europe/Brussels",
    viewport: page.viewportSize() ?? { width: 412, height: 915 },
  });
  const p = await ctx.newPage();
  await p.route("**/*", (route) => {
    const host = new URL(route.request().url()).hostname;
    return host === "127.0.0.1" || host === "localhost"
      ? route.continue()
      : route.abort("blockedbyclient");
  });
  await meldAan(p);
  return { p, ctx };
}

/** Zoals terugkeren naar de app (tab of telefoon weer zichtbaar): de app haalt vers op. */
const terugInApp = (p: Page) =>
  p.evaluate(() => {
    window.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });

const voeding = async () =>
  ((await nepDb())["persoonlijke_voeding"] ?? []).filter((r) => r["user_id"] === DEMO_USER_ID);

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
});

test("allergie op toestel A geldt meteen op toestel B: recept, kookstand en veiligheidsregels", async ({
  page,
  extern,
}) => {
  const b = await toestelB(page);
  try {
    // B staat al open op het recept: nog geen allergie.
    await b.p.goto(`/recepten/${BOLOGNESE}`);
    await expect(b.p.getByRole("heading", { name: "Spaghetti bolognese" }).first()).toBeVisible();
    await expect(b.p.getByText(/Mogelijk gluten/)).toHaveCount(0);

    // A: gluten aanduiden en op het account bewaren (met toestemming).
    await page.goto("/mijn-voeding");
    await expect(page.getByTestId("voeding-stand")).toHaveText("Nog niets ingevuld");
    await page.getByRole("button", { name: "Gluten", exact: true }).click();
    await page.getByRole("button", { name: "Bewaren", exact: true }).click();
    await page.getByRole("button", { name: "Ja, bewaar op mijn account" }).click();
    await expect(page.getByText(/Bewaard op je account/)).toBeVisible();
    await expect(page.getByTestId("voeding-stand")).toHaveText("Op al je toestellen");
    await expect.poll(async () => (await voeding())[0]?.["allergieen"]).toEqual(["gluten"]);

    // B: terug in de app → zonder herladen bijgewerkt, met een melding.
    await terugInApp(b.p);
    await expect(
      b.p.getByText("Je allergieën en voorkeuren zijn bijgewerkt vanaf je account."),
    ).toBeVisible();
    await expect(b.p.getByRole("note", { name: "Allergieën" })).toContainText(/gluten/i);

    // Kookstand op B waarschuwt.
    await b.p.goto(`/recepten/${BOLOGNESE}?koken=1`);
    await expect(b.p.getByText(/gluten/i).first()).toBeVisible();

    // Planner op B: het weekvoorstel stelt geen gerecht met gluten voor.
    await b.p.goto("/mijn-voeding");
    await expect(b.p.getByTestId("voeding-stand")).toHaveText("Op al je toestellen");
    await expect(b.p.getByRole("button", { name: "Gluten", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const veilig = await b.p.evaluate(
      async ([id]) => {
        const k = await import("/src/lib/kennismaking.ts");
        return k.leesKennismaking(id).allergieen;
      },
      [DEMO_USER_ID] as const,
    );
    expect(veilig).toContain("gluten");

    // B start zonder internet opnieuw: de laatst bekende allergie blijft gelden (offline kopie).
    const kopie = await b.p.evaluate(
      (id) => window.localStorage.getItem(`foodlo:kennismaking:account:${id}`),
      DEMO_USER_ID,
    );
    expect(JSON.parse(kopie ?? "{}").allergieen).toEqual(["gluten"]);
  } finally {
    await b.ctx.close();
  }
  void extern;
});

test("planner op toestel B blokkeert een gerecht met de allergie van toestel A", async ({
  page,
  extern,
}) => {
  await seedDb({
    persoonlijke_voeding: [
      {
        user_id: DEMO_USER_ID,
        allergieen: ["gluten"],
        intoleranties: [],
        dieet: null,
        uitsluitingen: [],
        toestemming_op: "2026-12-01T10:00:00.000Z",
        bijgewerkt_op: "2026-12-01T10:00:00.000Z",
      },
    ],
  });
  const b = await toestelB(page);
  try {
    await b.p.goto("/planner");
    await b.p.getByRole("button", { name: "Gerecht toevoegen" }).last().click();
    await b.p.getByRole("button", { name: /Verder naar maaltijd/ }).click();
    const venster = b.p.getByRole("dialog");
    const spaghetti = venster.getByRole("button", { name: /Spaghetti bolognese/ });
    await expect(spaghetti).toContainText(/gluten/i);
    void page;
  } finally {
    await b.ctx.close();
  }
  void extern;
});

test("tegelijk wijzigen op twee toestellen: samengevoegd, niets verloren", async ({
  page,
  extern,
}) => {
  await seedDb({
    persoonlijke_voeding: [
      {
        user_id: DEMO_USER_ID,
        allergieen: ["noten"],
        intoleranties: [],
        dieet: null,
        uitsluitingen: [],
        toestemming_op: "2026-12-01T10:00:00.000Z",
        bijgewerkt_op: "2026-12-01T10:00:00.000Z",
      },
    ],
  });
  const b = await toestelB(page);
  try {
    await page.goto("/mijn-voeding");
    await b.p.goto("/mijn-voeding");
    await expect(page.getByTestId("voeding-stand")).toHaveText("Op al je toestellen");
    await expect(b.p.getByTestId("voeding-stand")).toHaveText("Op al je toestellen");

    // A voegt sesam toe en bewaart.
    await page.getByRole("button", { name: "Sesam", exact: true }).click();
    await page.getByRole("button", { name: "Bewaren", exact: true }).click();
    await expect(page.getByText("Bewaard op al je toestellen")).toBeVisible();

    // B (nog op de oude versie) voegt vis toe en bewaart: geen stil overschrijven.
    await b.p.getByRole("button", { name: "Vis", exact: true }).click();
    await b.p.getByRole("button", { name: "Bewaren", exact: true }).click();
    await expect(
      b.p.getByText(/We hebben beide samengevoegd: Sesam staat er nu ook bij/),
    ).toBeVisible();
    await expect
      .poll(async () => [...((await voeding())[0]?.["allergieen"] as string[])].sort())
      .toEqual(["noten", "sesam", "vis"]);
    await expect(b.p.getByRole("button", { name: "Sesam", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // A trekt de toestemming in; B bewaart daarna nog iets → opnieuw toestemming vragen.
    await page.reload();
    page.once("dialog", (d) => void d.accept());
    await page
      .getByRole("button", { name: "Toestemming intrekken en wissen van mijn account" })
      .click();
    await expect(page.getByText(/Gewist van je account/)).toBeVisible();
    await expect.poll(async () => (await voeding()).length).toBe(0);
    await b.p.getByRole("button", { name: "Melk (lactose)", exact: true }).click();
    await b.p.getByRole("button", { name: "Bewaren", exact: true }).click();
    await expect(b.p.getByText(/toestemming net ingetrokken/)).toBeVisible();
    await expect(
      b.p.getByRole("heading", { name: "Mogen we dit bewaren op je account?" }),
    ).toBeVisible();
    expect(await voeding()).toHaveLength(0);
  } finally {
    await b.ctx.close();
  }
  void extern;
});

test("toestel weet meer dan het account: jij kiest, nooit stil overschreven", async ({
  page,
  extern,
}) => {
  await seedDb({
    persoonlijke_voeding: [
      {
        user_id: DEMO_USER_ID,
        allergieen: ["noten"],
        intoleranties: [],
        dieet: null,
        uitsluitingen: [],
        toestemming_op: "2026-12-01T10:00:00.000Z",
        bijgewerkt_op: "2026-12-01T10:00:00.000Z",
      },
    ],
  });
  await page.addInitScript(
    (id) =>
      window.localStorage.setItem(
        `foodlo:kennismaking:${id}`,
        JSON.stringify({ allergieen: ["pindas"] }),
      ),
    DEMO_USER_ID,
  );
  await page.goto("/mijn-voeding");
  const keuze = page.getByRole("region", { name: "Dit toestel weet iets meer dan je account" });
  await expect(keuze).toContainText("Op dit toestel staat ook: Pinda's");
  expect((await voeding())[0]?.["allergieen"]).toEqual(["noten"]);
  await keuze.getByRole("button", { name: "Ook op mijn account zetten" }).click();
  await expect
    .poll(async () => [...((await voeding())[0]?.["allergieen"] as string[])].sort())
    .toEqual(["noten", "pindas"]);
  await expect(keuze).toHaveCount(0);
  void extern;
});

test("lijst, voorraad en weekmenu: wijziging op A staat op B; offline afvinken wordt later verstuurd", async ({
  page,
  context,
  extern,
}) => {
  await zetKlok(page, 14);
  const b = await toestelB(page);
  try {
    // ---- Lijst: A vinkt melk af → B ziet het afgevinkt.
    await page.goto("/boodschappen");
    await b.p.goto("/boodschappen");
    await expect(page.getByText("donker bier").first()).toBeVisible({ timeout: 30_000 });
    await expect(b.p.getByText("donker bier").first()).toBeVisible({ timeout: 30_000 });
    const vinkA = page.getByRole("checkbox", { name: "melk als gekocht aanvinken" });
    await vinkA.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await vinkA.click();
    await expect
      .poll(
        async () =>
          ((await nepDb())["shopping_items"] ?? []).find((i) => i["name"] === "melk")?.["checked"],
      )
      .toBe(true);
    await terugInApp(b.p);
    await expect(b.p.getByRole("checkbox", { name: /^melk als gekocht/ })).toHaveCount(0);

    // ---- Offline op A: citroen afvinken → wachtrij → online → verstuurd → B ziet het.
    await page.waitForTimeout(800);
    await context.setOffline(true);
    await expect(page.getByTestId("offline-band")).toContainText("Je bent offline");
    const citroen = page.getByRole("checkbox", { name: "citroen als gekocht aanvinken" });
    await citroen.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await citroen.click();
    await expect(page.getByTestId("offline-band")).toContainText("1 wijziging");
    expect(
      ((await nepDb())["shopping_items"] ?? []).find((i) => i["name"] === "citroen")?.["checked"],
    ).toBe(false);
    await context.setOffline(false);
    await expect
      .poll(
        async () =>
          ((await nepDb())["shopping_items"] ?? []).find((i) => i["name"] === "citroen")?.[
            "checked"
          ],
        { timeout: 30_000 },
      )
      .toBe(true);
    await terugInApp(b.p);
    await expect(b.p.getByRole("checkbox", { name: /^citroen als gekocht/ })).toHaveCount(0);

    // ---- Voorraad: A voegt iets toe → B ziet het.
    await page.goto("/voorraad");
    await b.p.goto("/voorraad");
    await page.getByLabel("Nieuw product").fill("500 g pure chocolade");
    await page.getByRole("button", { name: "Toevoegen", exact: true }).click();
    await expect
      .poll(async () =>
        ((await nepDb())["pantry_items"] ?? []).some((p) => /chocolade/.test(String(p["naam"]))),
      )
      .toBe(true);
    await terugInApp(b.p);
    await expect(
      b.p.getByRole("list", { name: "In huis", exact: true }).getByText(/pure chocolade/),
    ).toBeVisible();

    // ---- Weekmenu: A haalt vandaag iets anders → B ziet het nieuwe gerecht.
    await page.goto("/planner");
    await b.p.goto("/planner");
    await expect(
      b.p.getByText("Stoofvlees met frietjes").filter({ visible: true }).first(),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Acties voor Stoofvlees met frietjes" })
      .filter({ visible: true })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Ander gerecht" }).click();
    const blad = page.getByRole("dialog", { name: "Ander gerecht" });
    await blad.getByRole("textbox", { name: "Zoek in je recepten" }).fill("Griekse salade");
    await blad
      .getByRole("button", { name: /Griekse salade/i })
      .first()
      .click();
    await expect
      .poll(async () =>
        ((await nepDb())["meal_plan"] ?? []).some(
          (p) =>
            p["id"] === "cccccccc-0000-4000-8000-000000000000" &&
            p["recipe_id"] === "aaaaaaaa-0000-4000-8000-000000000006",
        ),
      )
      .toBe(true);
    await terugInApp(b.p);
    await expect(b.p.getByText("Griekse salade").filter({ visible: true }).first()).toBeVisible();
  } finally {
    await b.ctx.close();
  }
  void extern;
});

test("tabel ontbreekt: eerlijk 'wacht op activatie', waarschuwing werkt op het toestel", async ({
  page,
  extern,
}) => {
  await storing({ pad: "/rest/v1/persoonlijke_voeding", soort: "ontbreekt", keer: 200 });
  await page.goto("/mijn-voeding");
  await expect(page.getByTestId("voeding-stand")).toHaveText(
    "Alleen op dit toestel (wacht op activatie)",
  );
  await page.getByRole("button", { name: "Gluten", exact: true }).click();
  await page.getByRole("button", { name: "Bewaren", exact: true }).click();
  await expect(page.getByText("Bewaard op dit toestel")).toBeVisible();
  await expect(page.getByTestId("voeding-stand")).toHaveText(
    "Alleen op dit toestel (wacht op activatie)",
  );
  await page.goto("/instellingen");
  await expect(page.getByText(/Alleen op dit toestel \(wacht op activatie\)/)).toBeVisible();
  await page.goto(`/recepten/${BOLOGNESE}`);
  await expect(page.getByRole("note", { name: "Allergieën" })).toContainText(/gluten/i);
  expect(await voeding()).toHaveLength(0);
  await storing({ pad: "/rest/v1/persoonlijke_voeding", soort: "ontbreekt", keer: 0 });
  void extern;
});
