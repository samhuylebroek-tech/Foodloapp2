/**
 * M7 — WCAG 2.2 AA, de nieuwe criteria apart getest (bovenop axe in a11y-m5-alle):
 * - axe op de schermen die a11y-m5-alle nog niet bezocht (detailschermen en schermen vóór het
 *   aanmelden), licht en "Extra duidelijk" 200 %;
 * - 2.4.11 Focus niet verborgen: elk element dat met Tab de focus krijgt, is minstens deels
 *   zichtbaar (niet onder de vaste kop of de onderbalk);
 * - 2.5.8 Doelgrootte (minimum): knoppen en velden minstens 24 × 24 px (tekstlinks in een zin
 *   zijn uitgezonderd, zoals de norm toelaat);
 * - 2.5.7 Sleepbewegingen: vegen op de lijst kan ook met het vinkje en "aanpassen › Verwijderen"
 *   (slepen in een verzameling met knoppen: fase3-beheer.spec.ts);
 * - 3.3.7 Overbodige invoer: "Wachtwoord vergeten" gebruikt het al ingevulde e-mailadres;
 * - een volledige toetsenbordrondgang door de kernketen (alleen Tab, Enter, spatie, pijltjes).
 * Alleen nep-databank.
 */
import type { Page } from "@playwright/test";
import { axeErnstig, expect, heeftHorizontaleScroll, meldAan, resetDemo, test } from "./helpers";

test.describe.configure({ timeout: 600_000 });

const STOOFVLEES = "/recepten/aaaaaaaa-0000-4000-8000-000000000001";
const JAN = "22222222-2222-4222-8222-222222222222";

const NA_AANMELDEN = [
  `${STOOFVLEES}/bewerken`,
  "/inspiratie/eeeeeeee-0000-4000-8000-000000000014",
  "/kaarten/adadadad-0000-4000-8000-000000000000",
  "/verzamelingen/e7e7e7e7-0000-4000-8000-000000000003",
  `/vrienden/${JAN}`,
  "/makers/chef-ahmed",
  "/hulp/tutorials",
  "/hulp/slim-aanvullen",
  "/privacy",
  "/eerste-week",
  "/eerste-stappen",
  "/kennismaking",
  "/welkom",
];
const VOOR_AANMELDEN = ["/aanmelden", "/wachtwoord-herstellen", "/uitnodiging?code=demo"];

async function wacht(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, {
      timeout: 15_000,
    })
    .catch(() => undefined);
  await page.waitForTimeout(300);
}

for (const groot of [false, true])
  test(`axe op de overige schermen: ${groot ? "Extra duidelijk 200 %" : "licht"}`, async ({
    page,
    extern,
  }) => {
    await resetDemo();
    if (groot)
      await page.addInitScript(() => {
        window.localStorage.setItem("thema", "contrast");
        document.addEventListener("DOMContentLoaded", () => {
          document.documentElement.style.fontSize = "200%";
        });
      });
    const fouten: string[] = [];
    const controleer = async (pad: string) => {
      await page.goto(pad);
      await wacht(page);
      if (await heeftHorizontaleScroll(page)) fouten.push(`${pad}: scrolt opzij`);
      for (const a of await axeErnstig(page)) fouten.push(`${pad}: ${a}`);
    };
    for (const pad of VOOR_AANMELDEN) await controleer(pad);
    await meldAan(page);
    for (const pad of NA_AANMELDEN) await controleer(pad);
    expect(fouten).toEqual([]);
    void extern;
  });

/** Bedieningselementen kleiner dan 24 × 24 px; tekstlinks in een zin tellen niet mee (2.5.8). */
async function teKleineDoelen(page: Page) {
  return page.evaluate(() => {
    const zichtbaar = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.opacity !== "0";
    };
    return [
      ...document.querySelectorAll<HTMLElement>(
        "button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=checkbox], [role=switch], [role=tab]",
      ),
    ]
      .filter(zichtbaar)
      .filter((el) => {
        // Uitzondering "inline": een link midden in een lopende zin.
        if (el.tagName === "A" && getComputedStyle(el).display === "inline") return false;
        // Een verborgen echt vakje met een grotere zichtbare knop of label errond.
        const label = el.closest("label");
        const r = (label && zichtbaar(label) ? label : el).getBoundingClientRect();
        return r.width < 24 || r.height < 24;
      })
      .map(
        (el) =>
          `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}" ${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`,
      );
  });
}

test("2.5.8 doelgrootte: op de kernschermen niets kleiner dan 24 × 24 px", async ({
  page,
  extern,
}) => {
  await resetDemo();
  await meldAan(page);
  const fouten: string[] = [];
  for (const pad of [
    "/",
    "/planner",
    "/boodschappen",
    "/gerechten",
    STOOFVLEES,
    `${STOOFVLEES}?koken=1`,
    "/recepten/nieuw",
    "/voorraad",
    "/inspiratie",
    "/makers",
    "/assistent?van=week",
    "/instellingen",
    "/mijn-voeding",
    "/gezin",
  ]) {
    await page.goto(pad);
    await wacht(page);
    for (const d of await teKleineDoelen(page)) fouten.push(`${pad}: ${d}`);
  }
  expect(fouten).toEqual([]);
  void extern;
});

/** Is het element met de focus minstens deels zichtbaar (niet volledig bedekt)? */
async function focusBedekt(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return null; // bv. een springlink die pas bij focus verschijnt
    const punten: [number, number][] = [
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.left + 3, r.top + 3],
      [r.right - 3, r.top + 3],
      [r.left + 3, r.bottom - 3],
      [r.right - 3, r.bottom - 3],
    ];
    const zichtbaar = punten.some(([x, y]) => {
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      const raak = document.elementFromPoint(x, y);
      return !!raak && (raak === el || el.contains(raak) || raak.contains(el));
    });
    if (zichtbaar) return null;
    return `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.innerText ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}" (y ${Math.round(r.top)}–${Math.round(r.bottom)})`;
  });
}

test("2.4.11 focus niet verborgen: met Tab nooit volledig onder de kop of de onderbalk", async ({
  page,
  extern,
}) => {
  await resetDemo();
  await meldAan(page);
  const fouten: string[] = [];
  for (const pad of ["/", "/planner", "/boodschappen", "/gerechten", STOOFVLEES]) {
    await page.goto(pad);
    await wacht(page);
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const f = await focusBedekt(page);
      if (f) fouten.push(`${pad} Tab ${i + 1}: ${f}`);
    }
    // Ook achteruit (dan zou de vaste kop iets kunnen bedekken).
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Shift+Tab");
      const f = await focusBedekt(page);
      if (f) fouten.push(`${pad} Shift+Tab ${i + 1}: ${f}`);
    }
  }
  expect(fouten).toEqual([]);
  void extern;
});

// 2.5.7 slepen in een verzameling: de knoppen "naar boven/naar beneden" en Alt+pijl worden al
// getest in fase3-beheer.spec.ts ("verzameling: … herschikken").
test("2.5.7 vegen op de lijst: afvinken en verwijderen kan ook zonder vegen", async ({
  page,
  extern,
}) => {
  await resetDemo();
  await meldAan(page);
  await page.goto("/boodschappen");
  const vakjes = page.getByRole("checkbox", { name: / als gekocht aanvinken$/ });
  await expect(vakjes.first()).toBeVisible();
  const naam = ((await vakjes.first().getAttribute("aria-label")) ?? "").replace(
    / als gekocht aanvinken$/,
    "",
  );
  // Vegen naar rechts = afvinken: ook met het vinkje.
  await vakjes.first().click();
  await expect(
    page.getByRole("checkbox", { name: `${naam} — gekocht, tik om terug te zetten` }),
  ).toBeAttached();
  // Vegen naar links = verwijderen: ook via "aanpassen" › Verwijderen, met Ongedaan maken.
  await page
    .getByRole("button", { name: `${naam} aanpassen` })
    .first()
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Verwijderen" }).click();
  await expect(page.getByRole("button", { name: `${naam} aanpassen` })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ongedaan maken" }).first()).toBeVisible();
  void extern;
});

test("3.3.7 geen dubbele invoer: 'Wachtwoord vergeten' gebruikt het e-mailadres dat er al staat", async ({
  page,
  extern,
}) => {
  await resetDemo();
  await page.goto("/aanmelden");
  // De knoppen werken pas als de pagina interactief is.
  await expect(page.getByRole("button", { name: "Aanmelden", exact: true })).toBeEnabled();
  await page.getByLabel("E-mailadres").fill("demo@foodlo.be");
  await page.getByRole("button", { name: /Wachtwoord vergeten/ }).click();
  // Geen tweede veld om hetzelfde adres opnieuw te typen; meteen een bevestiging met dat adres.
  await expect(
    page.getByRole("status").filter({ hasText: "Als er een account bestaat voor demo@foodlo.be" }),
  ).toBeVisible();
  await expect(page.getByText("Vul eerst je e-mailadres in")).toHaveCount(0);
  void extern;
});

/** Tab tot het element met de focus deze naam heeft (zichtbare tekst of aria-label). */
async function tabTot(page: Page, naam: RegExp, max = 300) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const n = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "";
      const label = (el as HTMLInputElement).labels?.[0]?.innerText;
      return (el.getAttribute("aria-label") ?? label ?? el.innerText ?? "")
        .trim()
        .replace(/\s+/g, " ");
    });
    if (naam.test(n)) return;
  }
  throw new Error(`Met Tab niet bereikt: ${naam}`);
}

async function tabTotAchteruit(page: Page, naam: RegExp, max = 300) {
  const gezien: string[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Shift+Tab");
    const n = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "";
      const label = (el as HTMLInputElement).labels?.[0]?.innerText;
      return (el.getAttribute("aria-label") ?? label ?? el.innerText ?? "")
        .trim()
        .replace(/\s+/g, " ");
    });
    if (naam.test(n)) return;
    gezien.push(n);
  }
  throw new Error(`Met Shift+Tab niet bereikt: ${naam} (${gezien.slice(0, 30).join(" | ")})`);
}

test("toetsenbord alleen: Vandaag → Recepten → Recept → Kookstand → Lijst → afvinken", async ({
  page,
  extern,
}) => {
  await resetDemo();
  await meldAan(page);
  page.on("dialog", (d) => void d.accept());
  await page.goto("/");
  await wacht(page);

  await tabTot(page, /^Recepten( \(|$)/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/gerechten/);
  await wacht(page);

  await tabTot(page, /^Zalm met citroen en dille/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Zalm met citroen en dille" })).toBeVisible();
  await wacht(page);

  await tabTot(page, /^Start koken/);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Alles klaarzetten")).toBeVisible();
  await tabTot(page, /^Begin met koken$/);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Stap 1 van 4")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Stap 2 van 4")).toBeVisible();
  await tabTot(page, /^Vorige$/);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Stap 1 van 4")).toBeVisible();
  await tabTot(page, /^Stoppen$/);
  await page.keyboard.press("Enter");
  // Bevestigen: de focus blijft in de vraag ("Verder koken" of "Stoppen").
  const vraag = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(vraag).toBeVisible();
  await tabTot(page, /^Stoppen$/, 10);
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Stap \d van 4/)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Zalm met citroen en dille" })).toBeVisible();

  // Terug op het recept (een lange pagina): de onderbalk staat achteraan, dus achteruit is korter.
  await page.keyboard.press("Shift+Tab");
  await tabTotAchteruit(page, /^Lijst/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/boodschappen/);
  await wacht(page);
  await tabTot(page, /^Iets toevoegen$/);
  await page.keyboard.type("verse munt");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("checkbox", { name: "verse munt als gekocht aanvinken" }),
  ).toBeVisible();
  // Terug naar boven en met Tab naar het vinkje van het nieuwe product.
  await page.keyboard.press("Shift+Tab");
  await tabTot(page, /^verse munt als gekocht aanvinken$/);
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("checkbox", { name: "verse munt — gekocht, tik om terug te zetten" }),
  ).toBeAttached();
  void extern;
});
