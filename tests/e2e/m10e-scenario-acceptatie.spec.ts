/**
 * M10-E (DEEL 10) — de vier scenario's die nog geen eigen spec met de volledige gegevensstroom
 * hadden. Alles tegen de nep-databank; er vertrekt geen verkeer naar een winkel of een AI-dienst.
 *
 * - Scenario 6  producten matchen: lijst in de databank → koppeling in de testwinkel (aantal
 *   verpakkingen, overschot, prijs per kilo/liter) → andere keuze → mandje → de regels in de
 *   databank zijn precies wat de gebruiker koos; wat de winkel niet kent, blijft op de lijst.
 * - Scenario 21 prijs verouderd (nagebootst: de klok staat 100 dagen later): dezelfde eigen prijzen
 *   heten nu "Oudere prijs", met de uitleg; nooit nog "Jouw prijs" of "Winkelprijs".
 * - Scenario 23 bestelling niet bevestigd: meegenomen naar een webwinkel, er komt nooit een
 *   bevestiging; ook een vervalste status "bevestigd" op het toestel maakt er geen bestelling van.
 * - Scenario 24 gebruiker zonder AI-sleutel (de testserver draait met LOVABLE_API_KEY=""): recept
 *   uit tekst → nakijken "zonder slimme hulp" → bewaren in de databank, zonder credits of AI-gebruik.
 */
import { DEMO_USER_ID } from "./demo-data.mjs";
import { axeErnstig, expect, meldAan, nepDb, resetDemo, seedDb, test, zetKlok } from "./helpers";
import { inhoudTeBreed, klikZonderOpenen } from "./hulp-scenario";

const DATUM = "2026-12-09";
const LIJST = "22222222-2222-4222-8222-222222222222";

test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page }) => {
  await resetDemo(`${DATUM}T12:00:00`);
  await meldAan(page);
});

/** Geen enkele tekst op het scherm zegt dat iets besteld, geplaatst of bevestigd is. */
async function nooitBesteld(page: import("@playwright/test").Page) {
  const tekst = (await page.locator("main").innerText()).replace(/niets besteld/gi, "");
  expect(tekst).not.toMatch(/\bbesteld\b|geplaatst|bevestigd/i);
}

test("scenario 6: producten matchen — van lijst tot mandjeregels in de databank", async ({
  page,
  extern,
}) => {
  // Een product dat de testwinkel niet kent, rechtstreeks in de databank op de lijst.
  await seedDb({
    shopping_items: [
      {
        id: "e6e6e6e6-0000-4000-8000-000000000001",
        list_id: LIJST,
        user_id: DEMO_USER_ID,
        name: "pindakaas",
        quantity: 1,
        unit: "pot",
        checked: false,
        created_at: `${DATUM}T09:00:00Z`,
      },
    ],
  });
  await zetKlok(page, 14, DATUM);
  await page.goto("/mandje");
  await expect(page.getByText("Testmodus: nog niet te koop.")).toBeVisible();

  const kaart = (naam: string) =>
    page
      .locator("li")
      .filter({ has: page.locator("fieldset") })
      .filter({ hasText: naam });

  // 1 kg stoofvlees → twee pakjes van 500 g; prijs per kilo erbij.
  const vlees = kaart("rundvlees (stoofvlees)");
  await expect(vlees).toContainText("1 kg rundvlees (stoofvlees)");
  await expect(vlees.getByRole("radio", { name: /Runderstoofvlees \(test\)/ })).toBeChecked();
  await expect(vlees).toContainText("€ 17,98 per kilo");
  await expect(vlees.locator("[aria-live=polite]")).toHaveText("2");
  // Andere keuze: het familiepak van 1 kg → één verpakking.
  await vlees.getByRole("radio", { name: /familiepak/ }).check();
  await expect(vlees.locator("[aria-live=polite]")).toHaveText("1");

  // 50 cl bier → twee flesjes van 33 cl, met wat er overblijft.
  const bier = kaart("donker bier");
  await expect(bier.locator("[aria-live=polite]")).toHaveText("2");
  await expect(bier).toContainText("16 cl over");

  // Brood laten we thuis: het telt niet mee.
  await kaart("brood").getByRole("button", { name: "Niet meenemen" }).click();
  await expect(kaart("brood").getByRole("button", { name: "Toch meenemen" })).toBeVisible();
  // BUG-282: de kaart wordt niet doorzichtig (contrast), maar zegt het in woorden.
  await expect(kaart("brood")).toContainText("Neem je niet mee: telt niet mee in het mandje");

  // Niet gevonden: citroen (demo) en pindakaas (net in de databank gezet), nooit met een bedrag.
  const niet = page.getByRole("region", { name: /Niet gevonden/ });
  await expect(niet).toContainText("citroen");
  await expect(niet).toContainText("pindakaas");
  await expect(niet).not.toContainText("€");
  expect(await axeErnstig(page)).toEqual([]);
  expect(await inhoudTeBreed(page)).toEqual([]);

  await page.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
  await expect(page.getByTestId("mandje-status")).toContainText("Testmandje: niets besteld");

  // De databank bewaart precies wat gekozen is.
  await expect.poll(async () => ((await nepDb()).winkel_mandjes ?? []).length).toBe(1);
  const m = (await nepDb()).winkel_mandjes![0]!;
  expect(m["test"]).toBe(true);
  expect(String(m["referentie"])).toMatch(/^TEST-\d{6}$/);
  const regels = m["regels"] as { lijst: string; product: string; aantal: number }[];
  expect(regels.find((r) => r.lijst === "rundvlees (stoofvlees)")).toMatchObject({
    product: "Runderstoofvlees, familiepak (test)",
    aantal: 1,
  });
  expect(regels.find((r) => r.lijst === "donker bier")).toMatchObject({ aantal: 2 });
  expect(regels.some((r) => r.lijst === "brood")).toBe(false);
  expect(m["niet_gevonden"]).toEqual(expect.arrayContaining(["citroen", "pindakaas"]));
  // De lijst zelf is niet veranderd (niets afgevinkt, niets weg).
  const items = ((await nepDb()).shopping_items ?? []).filter((i) => i["list_id"] === LIJST);
  expect(items.find((i) => i["name"] === "brood")?.["checked"]).toBe(false);
  expect(items.some((i) => i["name"] === "pindakaas")).toBe(true);
  void extern;
});

test("scenario 21: prijs verouderd — 100 dagen later heten dezelfde prijzen 'Oudere prijs'", async ({
  page,
  extern,
}) => {
  // Vandaag: Colruyt heeft recente eigen prijzen.
  await zetKlok(page, 14, DATUM);
  await page.goto("/vergelijken");
  const colruyt = page.getByTestId("winkel-Colruyt");
  await expect(colruyt).toContainText("Jouw prijs");
  await expect(colruyt).not.toContainText("Oudere prijs");

  // Nagebootst: de tijd gaat 100 dagen verder, er kwam geen nieuwe prijs bij.
  await zetKlok(page, 14, "2027-03-19");
  await page.reload();
  const later = page.getByTestId("winkel-Colruyt");
  await expect(later).toContainText("Oudere prijs");
  await expect(later).not.toContainText("Jouw prijs");
  // Met de datum erbij (ander jaar → met jaartal), zodat je ziet hoe oud de prijs is.
  await expect(later).toContainText(/Oudere prijs \(6 dec\. 2026\)/);
  await expect(page.getByTestId("winkel-Delhaize")).toContainText("Oudere prijs");
  expect(await axeErnstig(page)).toEqual([]);

  // Een nieuwe prijs invullen maakt hem weer actueel; de oude blijft in de databank staan.
  const voor = ((await nepDb()).prijs_waarnemingen ?? []).length;
  await page.getByLabel("Product", { exact: true }).fill("melk");
  await page.getByLabel("Winkel", { exact: true }).selectOption("Colruyt");
  await page.getByLabel("Prijs (in euro)").fill("1,15");
  await page.getByRole("button", { name: "Bewaar deze prijs" }).click();
  await expect(page.getByText(/Bewaard: melk €\s1,15/)).toBeVisible();
  await expect.poll(async () => ((await nepDb()).prijs_waarnemingen ?? []).length).toBe(voor + 1);
  const nieuw = ((await nepDb()).prijs_waarnemingen ?? []).find(
    (p) => p["product"] === "melk" && p["winkel"] === "Colruyt" && p["prijs_cent"] === 115,
  );
  expect(String(nieuw?.["waargenomen_op"])).toMatch(/^2027-03-19/);
  void extern;
});

test("scenario 23: bestelling niet bevestigd — meegenomen blijft 'je bestelt zelf', ook later", async ({
  page,
  extern,
}) => {
  await zetKlok(page, 14, DATUM);
  await page.goto("/mandje");
  await page.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
  await expect(page.getByTestId("mandje-status")).toContainText("Testmandje: niets besteld");
  const overdragen = page.getByTestId("overdragen");
  await overdragen.getByLabel("Bij welke winkel bestel je?").selectOption({ label: "Colruyt" });
  await klikZonderOpenen(page, /Open de webwinkel van Colruyt/);
  await expect(page.getByTestId("mandje-status")).toContainText(/Colruyt: je bestelt zelf/);
  await nooitBesteld(page);

  // Twee dagen later: er kwam geen bevestiging (die bestaat in deze build niet).
  await zetKlok(page, 10, "2026-12-11");
  await page.reload();
  const vorige = page.getByRole("region", { name: "Je vorige mandjes" });
  await expect(vorige).toContainText(/Meegenomen naar Colruyt: je bestelt zelf/);
  await nooitBesteld(page);

  // Nagebootste fout: een vervalste status "bevestigd" op het toestel.
  const m = (await nepDb()).winkel_mandjes![0]!;
  await page.evaluate(
    ([uid, id]) =>
      window.localStorage.setItem(
        `foodlo:mandje-overdracht:${uid}`,
        JSON.stringify({
          [id!]: { status: "bevestigd", winkel: "Colruyt", op: new Date().toISOString() },
        }),
      ),
    [DEMO_USER_ID, String(m["id"])],
  );
  await page.reload();
  await expect(page.getByRole("region", { name: "Je vorige mandjes" })).toContainText(
    "Testmandje: niets besteld",
  );
  await nooitBesteld(page);
  // In de databank: altijd een testmandje met een TEST-kenmerk, zonder bestelstatus.
  for (const rij of (await nepDb()).winkel_mandjes ?? []) {
    expect(rij["test"]).toBe(true);
    expect(rij["provider"]).toBe("test");
    expect(String(rij["referentie"])).toMatch(/^TEST-\d{6}$/);
    expect(rij).not.toHaveProperty("status");
  }
  void extern;
});

test("scenario 24: zonder AI-sleutel — tekst → nakijken → bewaren, zonder credits", async ({
  page,
  extern,
}) => {
  await zetKlok(page, 14, DATUM);
  const tel = async () => {
    const db = await nepDb();
    return Object.entries(db)
      .filter(([t]) => /credit|ai_gebruik|ai_usage|ai_cache/.test(t))
      .reduce((s, [, r]) => s + r.length, 0);
  };
  const aiVoor = await tel();
  const receptenVoor = ((await nepDb()).recipes ?? []).length;

  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Tekst plakken/ }).click();
  await page
    .getByLabel("Tekst van het recept")
    .fill(
      "Tomatensoep van de week\n1 kg tomaten\n1 ui\n1 l groentebouillon\nFruit de ui.\nVoeg tomaten en bouillon toe en kook 20 minuten.",
    );
  await page.getByRole("button", { name: "Recept eruit halen" }).click();
  const venster = page.getByRole("dialog", { name: "Kijk je recept na" });
  await expect(venster).toBeVisible({ timeout: 30_000 });
  await expect(venster.getByTestId("nakijk-bron")).toContainText("zonder slimme hulp");
  await expect(venster.getByLabel("Naam")).toHaveValue("Tomatensoep van de week");
  await expect(venster.getByLabel(/Ingrediënten/)).toHaveValue(/tomaten/);
  // De regelparser twijfelt over de korte stap "Fruit de ui." en zegt dat (nakijken, niet stil).
  await expect(venster.getByTestId("nakijk-onzeker")).toContainText("Fruit de ui.");
  // Nog niets bewaard zolang de gebruiker niet nakeek.
  expect(((await nepDb()).recipes ?? []).length).toBe(receptenVoor);

  await venster.getByRole("button", { name: "Bewaar bij mijn recepten" }).click();
  await expect(page).toHaveURL(/\/recepten\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  const nieuw = ((await nepDb()).recipes ?? []).find((r) => r["id"] === id)!;
  expect(nieuw["title"]).toBe("Tomatensoep van de week");
  expect(nieuw["user_id"]).toBe(DEMO_USER_ID);
  // De ingrediënten staan in hun eigen tabel, aan dit recept gekoppeld.
  await expect
    .poll(async () =>
      ((await nepDb()).recipe_ingredients ?? [])
        .filter((i) => i["recipe_id"] === id)
        .map((i) => String(i["name"])),
    )
    .toEqual(expect.arrayContaining(["tomaten", "ui", "groentebouillon"]));
  // Geen AI-gebruik of credits geboekt.
  expect(await tel()).toBe(aiVoor);
  expect(extern.filter((h) => /lovable|openai|anthropic|googleapis/.test(h))).toEqual([]);
});
