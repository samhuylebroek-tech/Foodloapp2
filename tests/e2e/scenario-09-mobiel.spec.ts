/**
 * M9-G acceptatiescenario 9 — mobiel gedrag dat in een browser te emuleren is:
 * PWA (manifest, iconen, service worker met offline-scherm), offline-melding en herstel op de
 * lijst, delen via het deelmenu van het toestel (Web Share, nagebootst) met kopiëren als
 * terugval, en het deelmenu naar Foodlo (Web Share Target) dat alleen voorvult.
 *
 * Status G (niet emuleerbaar, niet gefaket): installeren op een echt toestel (iOS/Android),
 * het echte deelmenu van het besturingssysteem, de camera (foto van een recept, barcode),
 * echte pushmeldingen, VoiceOver/TalkBack en een echt mobiel netwerk.
 */
import { expect, meldAan, nepDb, resetDemo, test, zetKlok } from "./helpers";

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
  await zetKlok(page, 14);
});

test("PWA: manifest, iconen en service worker met offline-scherm", async ({ page, extern }) => {
  await page.goto("/");
  // De pagina verwijst naar het manifest en heeft een themakleur.
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  const m = (await (await page.request.get("/manifest.webmanifest")).json()) as {
    name: string;
    start_url: string;
    display: string;
    lang: string;
    icons: { src: string; sizes: string; purpose: string }[];
    share_target?: { action: string; method: string };
  };
  expect(m).toMatchObject({ name: "Foodlo", start_url: "/", display: "standalone", lang: "nl" });
  for (const maat of ["192x192", "512x512"])
    for (const doel of ["any", "maskable"])
      expect(
        m.icons.some((i) => i.sizes === maat && i.purpose === doel),
        `${maat} ${doel}`,
      ).toBe(true);
  for (const i of m.icons) {
    const r = await page.request.get(i.src);
    expect(r.status(), i.src).toBe(200);
    expect(r.headers()["content-type"]).toContain("image/png");
  }
  expect(m.share_target).toMatchObject({ action: "/api/delen", method: "POST" });

  // Service worker actief en het offline-scherm vooraf bewaard.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          for (const n of await caches.keys())
            if (await (await caches.open(n)).match("/offline.html")) return true;
          return false;
        }),
      { timeout: 30_000 },
    )
    .toBe(true);
  void extern;
});

test("offline: de lijst blijft bruikbaar, afvinken wordt na herstel verstuurd", async ({
  page,
  context,
  extern,
}) => {
  await page.goto("/boodschappen");
  const melk = page.getByRole("checkbox", { name: "melk als gekocht aanvinken" });
  await expect(melk).toBeVisible({ timeout: 30_000 });
  await context.setOffline(true);
  await expect(page.getByTestId("offline-band")).toContainText(
    "wijzigingen worden bewaard en straks verstuurd",
  );
  await melk.click();
  await context.setOffline(false);
  // Het voorleesgebied blijft bestaan; de melding zelf (role="status") verdwijnt.
  await expect(page.getByTestId("offline-band").getByRole("status")).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect
    .poll(
      async () =>
        ((await nepDb()).shopping_items ?? []).find((i) => i["name"] === "melk")?.["checked"],
      { timeout: 30_000 },
    )
    .toBe(true);
  void extern;
});

test("delen: deelmenu van het toestel (nagebootst), anders kopiëren", async ({ page, extern }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __gedeeld: unknown[]; __klembord: string };
    w.__gedeeld = [];
    w.__klembord = "";
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (d: unknown) => {
        w.__gedeeld.push(d);
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (t: string) => {
          w.__klembord = t;
        },
      },
    });
  });
  await page.goto("/mandje");
  await page.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
  const overdragen = page.getByTestId("overdragen");
  await overdragen.getByRole("button", { name: "Deel", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __gedeeld: unknown[] }).__gedeeld))
    .toHaveLength(1);
  const gedeeld = (await page.evaluate(
    () => (window as unknown as { __gedeeld: { title: string; text: string }[] }).__gedeeld[0],
  ))!;
  expect(gedeeld.text).toContain("brood");
  expect(gedeeld.text).toMatch(/Je bestelt en betaalt zelf bij de winkel\.$/);

  // Zonder deelmenu (bv. een desktopbrowser): kopiëren als terugval, met een melding.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
  });
  await overdragen.getByRole("button", { name: "Deel", exact: true }).click();
  await expect(page.getByText("Je lijst staat op het klembord.")).toBeVisible();
  const kopie = await page.evaluate(() => (window as unknown as { __klembord: string }).__klembord);
  expect(kopie).toBe(gedeeld.text);
  void extern;
});

test("deelmenu naar Foodlo (Web Share Target): alleen voorvullen, niets bewaren", async ({
  page,
  extern,
}) => {
  const voor = ((await nepDb()).recipes ?? []).length;
  const r = await page.request.post("/api/delen", {
    multipart: {
      title: "Stoemp van oma",
      text: "Stoemp met wortelen",
      url: "https://voorbeeld.be/recept/stoemp",
    },
    maxRedirects: 0,
  });
  expect(r.status()).toBe(303);
  const doel = r.headers()["location"]!;
  expect(doel).toMatch(/^\/recepten\/nieuw\?/);
  await page.goto(doel);
  await expect(page.getByText(/We hebben wat je deelde alvast overgenomen/)).toBeVisible();
  await expect(page.getByLabel("Link naar het recept")).toHaveValue(
    "https://voorbeeld.be/recept/stoemp",
  );
  await page.waitForTimeout(1000);
  expect(((await nepDb()).recipes ?? []).length).toBe(voor);
  void extern;
});
