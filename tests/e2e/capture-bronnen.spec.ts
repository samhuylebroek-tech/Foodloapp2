/**
 * M4 — Foodlo Capture per bron, in het echte scherm (nep-databank, geen AI, geen internet):
 * PDF, Word, oud Word, scan-PDF, meerdere foto's (testmodus + tekst op het toestel nagebootst),
 * inspreken, links naar lokale testpagina's (*.foodlo.test → tests/e2e/fixtures/import),
 * het deelmenu (POST/GET naar /api/delen) en spraak in de kookstand.
 * Bestanden worden in de test zelf gemaakt (src/lib/capture/testbestanden.ts).
 */
import type { Page } from "@playwright/test";
import { expect, meldAan, nepDb, resetDemo, test } from "./helpers";
import {
  inhoudVoorRegels,
  maakDocx,
  maakOudWord,
  maakPdf,
} from "../../src/lib/capture/testbestanden";

const PREISOEP = [
  "Preisoep van oma",
  "Voor 4 personen · klaar in 35 min",
  "Ingrediënten",
  "3 preien",
  "2 aardappelen",
  "1 l groentebouillon",
  "Bereiding",
  "Snij de prei in ringen.",
  "Stoof de prei 5 minuten in boter.",
  "Voeg aardappelen en bouillon toe en kook 25 minuten.",
];
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const recepten = async () => (await nepDb()).recipes ?? [];
const nietConcept = async () => (await recepten()).filter((r) => r["is_concept"] !== true);
const venster = (page: Page) => page.getByRole("dialog", { name: "Kijk je recept na" });

/** Web Speech API nabootsen: `window.__zeg("…")` geeft een afgewerkte zin door. */
const NEP_SPRAAK = () => {
  const w = window as unknown as Record<string, unknown>;
  const lijst: Record<string, unknown>[] = [];
  class NepHerkenning {
    lang = "";
    continuous = false;
    interimResults = false;
    actief = false;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    constructor() {
      lijst.push(this as unknown as Record<string, unknown>);
    }
    start() {
      this.actief = true;
      w["__luistert"] = this.lang;
    }
    stop() {
      this.actief = false;
      window.setTimeout(() => this.onend?.(), 0);
    }
  }
  // Voorlezen meteen "klaar": anders hangt het af van de stemmen in de testbrowser (BUG-228).
  const nepSynth = {
    cancel() {},
    speak(u: { onend?: (() => void) | null }) {
      window.setTimeout(() => u.onend?.(), 0);
    },
  };
  Object.defineProperty(window, "speechSynthesis", { value: nepSynth, configurable: true });
  w["webkitSpeechRecognition"] = NepHerkenning;
  w["SpeechRecognition"] = NepHerkenning;
  w["__zeg"] = (tekst: string) => {
    const h = [...lijst].reverse().find((x) => x["actief"]) as unknown as NepHerkenning | undefined;
    if (!h?.onresult) return false;
    const r = Object.assign([{ transcript: tekst }], { isFinal: true });
    h.onresult({ resultIndex: 0, results: [r] });
    return true;
  };
};

async function zeg(page: Page, tekst: string) {
  await expect
    .poll(() =>
      page.evaluate((t) => (window as never as { __zeg: (x: string) => boolean }).__zeg(t), tekst),
    )
    .toBe(true);
}

async function kiesBestand(page: Page, naam: string, mimeType: string, buffer: Buffer) {
  await page.getByRole("button", { name: /PDF of Word/ }).click();
  await page.getByTestId("bestand-kiezen").setInputFiles({ name: naam, mimeType, buffer });
}

test.beforeEach(async ({ page }) => {
  await resetDemo();
  await meldAan(page);
});

test("PDF met tekstlaag → nakijken → bewaren → plan in → op de lijst", async ({ page, extern }) => {
  const pdf = Buffer.from(await maakPdf({ paginas: [inhoudVoorRegels(PREISOEP)], inpakken: true }));
  const voor = (await nietConcept()).length;
  await page.goto("/recepten/nieuw");
  await kiesBestand(page, "oma-preisoep.pdf", "application/pdf", pdf);

  const v = venster(page);
  await expect(v.getByTestId("nakijk-bron")).toContainText("Uit je bestand “oma-preisoep.pdf”");
  await expect(v.getByLabel("Naam")).toHaveValue("Preisoep van oma");
  await expect(v.getByLabel(/Ingrediënten/)).toHaveValue(/prei/);
  await expect(v.getByLabel(/Bereiding/)).toHaveValue(/Stoof de prei 5 minuten in boter\./);
  expect((await nietConcept()).length).toBe(voor);

  await v.getByRole("button", { name: "Bewaar bij mijn recepten" }).click();
  await expect(page).toHaveURL(/\/recepten\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  const nieuw = (await recepten()).find((r) => r["id"] === id)!;
  expect(String(nieuw["description"])).toContain("Bron: bestand “oma-preisoep.pdf”.");

  // Na bewaren meteen verder: Plan in / Zet op lijst / Kook nu.
  const verder = page.getByTestId("net-bewaard");
  await expect(verder).toBeVisible();
  await expect(verder.getByRole("button", { name: "Kook nu" })).toBeVisible();
  await verder.getByRole("button", { name: "Plan in" }).click();
  const kiezer = page.getByTestId("plan-kiezer");
  await kiezer
    .getByRole("button", { name: /Zet in planning|Zet het erbij/ })
    .first()
    .click();
  await expect
    .poll(async () => ((await nepDb())["meal_plan"] ?? []).some((m) => m["recipe_id"] === id))
    .toBe(true);

  await verder.getByRole("button", { name: "Zet op lijst" }).click();
  await page.getByRole("button", { name: /^(Toevoegen|Nog eens toevoegen)$/ }).click();
  const toch = page.getByRole("button", { name: "Toch toevoegen" });
  if (await toch.isVisible().catch(() => false)) await toch.click();
  await expect
    .poll(async () =>
      ((await nepDb())["shopping_items"] ?? [])
        .filter((i) => i["recipe_id"] === id)
        .map((i) => String(i["name"])),
    )
    .toEqual(
      expect.arrayContaining([expect.stringMatching(/prei/), expect.stringMatching(/aardappel/)]),
    );
  // Eenmalig: na herladen staat de keuze er niet meer.
  await page.reload();
  await expect(page.getByRole("button", { name: "Start koken" }).first()).toBeVisible();
  await expect(page.getByTestId("net-bewaard")).toHaveCount(0);
  void extern;
});

test("Word (.docx) → nakijken → bewaren; oud Word (.doc) → eerlijke melding", async ({
  page,
  extern,
}) => {
  await page.goto("/recepten/nieuw");
  await kiesBestand(page, "oud.doc", "application/msword", Buffer.from(maakOudWord()));
  await expect(page.getByTestId("import-fout")).toContainText("oud Word-bestand (.doc)");
  await expect(page.getByTestId("import-fout")).toContainText(".docx of PDF");

  const docx = Buffer.from(
    await maakDocx([
      "Hutsepot",
      "Voor 6 personen",
      "1 kg wortelen",
      "1 kg aardappelen",
      "2 uien",
      "Kook alles samen gaar.",
      "Stamp grof en kruid.",
    ]),
  );
  await page.getByTestId("bestand-kiezen").setInputFiles({
    name: "hutsepot.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: docx,
  });
  const v = venster(page);
  await expect(v.getByTestId("nakijk-bron")).toContainText("“hutsepot.docx”");
  await expect(v.getByLabel("Naam")).toHaveValue("Hutsepot");
  await v.getByRole("button", { name: "Bewaar bij mijn recepten" }).click();
  await expect(page).toHaveURL(/\/recepten\/[0-9a-f-]{36}$/);
  const nieuw = (await recepten()).find((r) => r["title"] === "Hutsepot")!;
  expect(String(nieuw["description"])).toContain("hutsepot.docx");
  void extern;
});

test("gescande PDF zonder tekst → doorgestuurd naar 'Foto van recept' met uitleg", async ({
  page,
  extern,
}) => {
  await page.goto("/recepten/nieuw");
  await kiesBestand(
    page,
    "scan.pdf",
    "application/pdf",
    Buffer.from(await maakPdf({ paginas: [""], scan: true })),
  );
  await expect(page.getByRole("button", { name: /Foto van recept/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("import-fout")).toContainText("Deze PDF is een scan of foto");
  await expect(page.getByTestId("import-fout")).toContainText("kost credits");
  void extern;
});

test("meerdere foto's: volgorde, weghalen, eerlijk zonder tekstherkenning, testmodus als één recept", async ({
  page,
  extern,
}) => {
  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Foto van recept/ }).click();
  await page.getByTestId("fotos-kiezen").setInputFiles([
    { name: "blad1.png", mimeType: "image/png", buffer: PNG },
    { name: "blad2.png", mimeType: "image/png", buffer: PNG },
    { name: "blad3.png", mimeType: "image/png", buffer: PNG },
  ]);
  const lijst = page.getByTestId("gekozen-fotos");
  await expect(lijst).toContainText("3 foto's — samen één recept");
  await lijst.getByRole("button", { name: "Foto 3 weghalen" }).click();
  await expect(lijst).toContainText("2 foto's");
  await expect(lijst.getByRole("button", { name: "Foto 1 hoger" })).toBeDisabled();
  await lijst.getByRole("button", { name: "Foto 2 hoger" }).click();
  // Deze browser kent geen TextDetector: eerlijk zeggen, geen knop die niets doet.
  await expect(page.getByTestId("ocr-niet-beschikbaar")).toContainText("niet beschikbaar");
  await expect(page.getByRole("button", { name: /Lees op dit toestel/ })).toHaveCount(0);
  await lijst
    .getByRole("button", { name: /Lees de foto's met de slimme hulp \(testmodus\)/ })
    .click();
  const v = venster(page);
  await expect(v.getByTestId("nakijk-bron")).toContainText("Gelezen van je 2 foto's");
  await expect(v.getByLabel("Naam")).toHaveValue("Pompoensoep (testvoorbeeld)");
  void extern;
});

test("foto's lezen op het toestel met TextDetector (nagebootst): gratis, zonder AI", async ({
  page,
  extern,
}) => {
  await page.addInitScript(() => {
    const paginas = [
      ["Tomatensoep", "Ingrediënten", "1 kg tomaten", "1 ui"],
      ["1 l bouillon", "Bereiding", "Kook alles 20 minuten.", "Mix fijn."],
    ];
    let n = 0;
    (window as unknown as Record<string, unknown>)["TextDetector"] = class {
      async detect() {
        const regels = paginas[n++ % paginas.length]!;
        return regels.map((rawValue, i) => ({
          rawValue,
          boundingBox: { x: 10, y: i * 40, width: 200, height: 30 },
        }));
      }
    };
  });
  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Foto van recept/ }).click();
  await page.getByTestId("fotos-kiezen").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: PNG },
    { name: "b.png", mimeType: "image/png", buffer: PNG },
  ]);
  await page.getByRole("button", { name: "Lees op dit toestel (gratis)" }).click();
  const v = venster(page);
  await expect(v.getByTestId("nakijk-bron")).toContainText("Gelezen op je toestel (2 foto's)");
  await expect(v.getByLabel("Naam")).toHaveValue("Tomatensoep");
  await expect(v.getByLabel(/Ingrediënten/)).toHaveValue(/bouillon/);
  await expect(v.getByLabel(/Bereiding/)).toHaveValue(/Kook alles 20 minuten\./);
  void extern;
});

test("inspreken: dicteren in het plakveld en per stap, bron 'gedicteerd'", async ({
  page,
  extern,
}) => {
  await page.addInitScript(NEP_SPRAAK);
  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Tekst plakken/ }).click();
  await page.getByTestId("dicteer-tekst").click();
  await expect
    .poll(() => page.evaluate(() => (window as never as { __luistert: string }).__luistert))
    .toBe("nl-BE");
  await zeg(
    page,
    "pannenkoeken nieuwe regel 250 g bloem nieuwe regel twee eieren nieuwe regel 500 ml melk",
  );
  await zeg(
    page,
    "meng alles tot een glad beslag punt nieuwe regel bak de pannenkoeken in boter punt",
  );
  await expect(page.getByLabel("Tekst van het recept")).toHaveValue(
    "Pannenkoeken\n250 g bloem\n2 eieren\n500 ml melk\nMeng alles tot een glad beslag.\nBak de pannenkoeken in boter.",
  );
  await page.getByTestId("dicteer-tekst").click(); // stoppen
  await page.getByRole("button", { name: "Recept eruit halen" }).click();
  const v = venster(page);
  await expect(v.getByTestId("nakijk-bron")).toContainText("Ingesproken");
  await v.getByRole("button", { name: "Eerst aanpassen" }).click();

  // Per stap inspreken in het formulier.
  await page.getByTestId("dicteer-stappen").click();
  await zeg(page, "laat het beslag even rusten punt");
  await expect(page.locator("#stappen")).toHaveValue(/Laat het beslag even rusten\.$/);
  void extern;
});

test("zonder spraakherkenning in de browser: geen inspreekknop, wel uitleg", async ({
  page,
  extern,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    delete w["webkitSpeechRecognition"];
    delete w["SpeechRecognition"];
  });
  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Tekst plakken/ }).click();
  await expect(page.getByTestId("dicteer-tekst-niet")).toContainText(
    "Inspreken kan niet in deze browser",
  );
  await expect(page.getByTestId("dicteer-tekst")).toHaveCount(0);
  void extern;
});

async function leesLink(page: Page, url: string) {
  await page.goto("/recepten/nieuw");
  await page.getByRole("button", { name: /Link plakken/ }).click();
  await page.getByLabel("Link naar het recept").fill(url);
  await page.getByRole("button", { name: "Inlezen" }).click();
}

test("links zonder AI: JSON-LD, microdata en paginatekst → nakijken; JSON-LD bewaren", async ({
  page,
  extern,
}) => {
  await leesLink(page, "https://recepten.foodlo.test/wortelsoep-microdata");
  let v = venster(page);
  await expect(v.getByTestId("nakijk-bron")).toContainText("zonder credits", { timeout: 30_000 });
  await expect(v.getByLabel("Naam")).toHaveValue("Wortelsoep met gember");
  await expect(v.getByTestId("nakijk-bron")).toContainText(
    "Bron: https://recepten.foodlo.test/wortelsoep-microdata",
  );

  await leesLink(page, "https://recepten.foodlo.test/zonder-structuur");
  v = venster(page);
  await expect(v.getByLabel("Naam")).toHaveValue("Appeltaart van oma", { timeout: 30_000 });
  await expect(v.getByTestId("nakijk-bron")).toContainText("zonder credits");

  await leesLink(page, "https://recepten.foodlo.test/stoofvlees-jsonld?utm_source=test");
  v = venster(page);
  await expect(v.getByLabel("Naam")).toHaveValue("Vlaamse stoofvlees met bruin bier", {
    timeout: 30_000,
  });
  await expect(v.getByLabel(/Bereiding/)).toHaveValue(/Laat 2,5 uur zachtjes stoven\./);
  await v.getByRole("button", { name: "Bewaar bij mijn recepten" }).click();
  await expect(page).toHaveURL(/\/recepten\/[0-9a-f-]{36}$/);
  const nieuw = (await recepten()).find((r) => r["title"] === "Vlaamse stoofvlees met bruin bier")!;
  expect(nieuw["source_url"]).toBe("https://recepten.foodlo.test/stoofvlees-jsonld");

  // Dezelfde link nog eens: "Dit recept heb je al", met een knop naar het recept.
  await leesLink(page, "https://recepten.foodlo.test/stoofvlees-jsonld");
  await expect(page.getByTestId("import-fout")).toContainText("Dit recept heb je al", {
    timeout: 30_000,
  });
  void extern;
});

test("links: Instagram-bijschrift, TikTok zonder recept (link + bijschrift, vul aan), foutpaden", async ({
  page,
  extern,
}) => {
  await leesLink(page, "https://instagram.foodlo.test/p/pompoensoep");
  let v = venster(page);
  await expect(v.getByLabel("Naam")).toHaveValue(/^Pompoensoep/, { timeout: 30_000 });
  await expect(v.getByLabel(/Ingrediënten/)).toHaveValue(/pompoen/);

  await leesLink(page, "https://tiktok.foodlo.test/@chefanna/video/7300000000000000001");
  v = venster(page);
  await expect(v.getByTestId("nakijk-bron")).toContainText(
    "Link en bijschrift van TikTok bewaard",
    { timeout: 30_000 },
  );
  await expect(v.getByTestId("nakijk-onzeker")).toBeVisible();
  await expect(v.getByLabel("Naam")).toHaveValue("Snelle pasta met spinazie en citroen 🍋");
  await v.getByRole("button", { name: "Bewaar bij mijn recepten" }).click();
  await expect(page).toHaveURL(/\/recepten\/[0-9a-f-]{36}$/);
  const video = (await recepten()).find(
    (r) => r["title"] === "Snelle pasta met spinazie en citroen 🍋",
  )!;
  expect(video["source_url"]).toBe(
    "https://tiktok.foodlo.test/@chefanna/video/7300000000000000001",
  );
  expect(String(video["description"])).toContain("snelste doordeweekse pasta");

  const fouten: [string, RegExp][] = [
    ["https://recepten.foodlo.test/bestaat-niet", /niet openen/],
    ["https://recepten.foodlo.test/geen-recept", /geen recept/],
    ["https://instagram.foodlo.test/p/afgeschermd", /afgeschermd/],
  ];
  for (const [url, tekst] of fouten) {
    await leesLink(page, url);
    const fout = page.getByTestId("import-fout");
    await expect(fout).toContainText(tekst, { timeout: 30_000 });
    await expect(fout.getByRole("button", { name: "Plak de tekst" })).toBeVisible();
  }
  void extern;
});

test("deelmenu: POST met een PDF, een foto of een link en GET komen op de juiste plek", async ({
  page,
  extern,
}) => {
  const pdf = Buffer.from(await maakPdf({ paginas: [inhoudVoorRegels(PREISOEP)], inpakken: true }));
  const r = await page.request.post("/api/delen", {
    multipart: {
      title: "",
      text: "",
      url: "",
      bestanden: { name: "preisoep.pdf", mimeType: "application/pdf", buffer: pdf },
    },
    maxRedirects: 0,
  });
  expect(r.status()).toBe(303);
  const naar = r.headers()["location"]!;
  expect(naar).toMatch(/^\/recepten\/nieuw\?/);
  await page.goto(naar);
  await expect(page.getByTestId("tekst-uit-bestand")).toContainText("“preisoep.pdf”");
  await expect(page.getByLabel("Tekst van het recept")).toHaveValue(
    /Stoof de prei 5 minuten in boter\./,
  );
  await page.getByRole("button", { name: "Recept eruit halen" }).click();
  await expect(venster(page).getByTestId("nakijk-bron")).toContainText(
    "Uit je bestand “preisoep.pdf”",
  );

  const foto = await page.request.post("/api/delen", {
    multipart: { bestanden: { name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: PNG } },
    maxRedirects: 0,
  });
  await page.goto(foto.headers()["location"]!);
  await expect(page.getByRole("button", { name: /Foto van recept/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("import-fout")).toContainText("Je deelde een foto");

  const link = await page.request.get(
    "/api/delen?title=Stoofvlees&url=" +
      encodeURIComponent("https://recepten.foodlo.test/stoofvlees-jsonld"),
    { maxRedirects: 0 },
  );
  expect(link.status()).toBe(303);
  await page.goto(link.headers()["location"]!);
  await expect(page.getByLabel("Link naar het recept")).toHaveValue(
    "https://recepten.foodlo.test/stoofvlees-jsonld",
  );
  // Niets vanzelf bewaard.
  expect(
    (await recepten()).filter((x) => /preisoep|stoofvlees met bruin/i.test(String(x["title"]))),
  ).toEqual([]);
  void extern;
});

test("kookstand met je stem: pas na toestemming; volgende, vorige en timer", async ({
  page,
  extern,
}) => {
  await page.addInitScript(NEP_SPRAAK);
  await page.addInitScript(() => window.localStorage.removeItem("foodlo-kookstand-spraak-ok"));
  await page.goto("/recepten/aaaaaaaa-0000-4000-8000-000000000001?koken=1");
  const knop = page.getByRole("button", { name: "Bedien met je stem" });
  await expect(knop).toBeVisible();
  // Nog niets aan het luisteren vóór de toestemming.
  expect(
    await page.evaluate(() => (window as never as { __luistert?: string }).__luistert ?? null),
  ).toBeNull();
  await knop.click();
  const vraag = page.getByRole("dialog", { name: "Mag Foodlo luisteren?" });
  await expect(vraag).toContainText("servers van Google");
  await vraag.getByRole("button", { name: "Ja, luister mee" }).click();
  await expect(page.getByRole("button", { name: "Stop met luisteren" })).toBeVisible();

  await zeg(page, "volgende");
  await expect(page.getByText(/^Stap 1 van \d+$/)).toBeVisible();
  // Terwijl Foodlo de nieuwe stap voorleest, luistert het niet (anders hoort het zichzelf). Een
  // opdracht in dat korte moment valt weg; zoals een mens herhalen we ze dan.
  await expect(async () => {
    await zeg(page, "volgende stap");
    await expect(page.getByText(/^Stap 2 van \d+$/)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(async () => {
    await zeg(page, "vorige");
    await expect(page.getByText(/^Stap 1 van \d+$/)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await zeg(page, "timer 2 minuten");
  await expect(page.getByRole("list", { name: "Lopende timers" })).toBeVisible();
  await expect(page.getByText("Gehoord: “timer 2 minuten”")).toBeVisible();
  // Een gesprek doet niets.
  await zeg(page, "de volgende keer maken we dubbel zoveel saus voor iedereen");
  await expect(page.getByText(/^Stap 1 van \d+$/)).toBeVisible();
  await page.getByRole("button", { name: "Stop met luisteren" }).click();
  await expect(page.getByRole("button", { name: "Bedien met je stem" })).toBeVisible();
  void extern;
});
