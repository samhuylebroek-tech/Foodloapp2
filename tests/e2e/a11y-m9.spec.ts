/**
 * M9-F (F-01..F-04) — toegankelijkheid en mobiel voor de nieuwe M9-schermen:
 * /budget (met budgetgeschiedenis), /vergelijken, de makersstatistiek op /maker, de vorige weken
 * in de Week, meerdere weken in "Stel je week samen", en exporteren/delen (lijst meenemen op de
 * lijst en de overdracht in het mandje).
 *
 * Per scherm: axe zonder ernstige/kritieke fouten (licht én "Extra duidelijk" met tekst 200 %),
 * geen horizontale scroll op 360 en 390 px, niets in de inhoud dat buiten het scherm uitsteekt bij
 * 200 %, bedieningselementen in de inhoud minstens 44 × 44 px (tekstlinks in een zin uitgezonderd)
 * en een toetsenbordrondgang waarbij de focus zichtbaar en nooit volledig bedekt is.
 * F-05 (iOS, echte toestellen, VoiceOver/TalkBack) blijft status G.
 */
import type { Page } from "@playwright/test";
import {
  axeErnstig,
  expect,
  heeftHorizontaleScroll,
  meldAan,
  resetDemo,
  seedDb,
  test,
  zetKlok,
} from "./helpers";
import { grootDuidelijk, inhoudTeBreed } from "./hulp-scenario";

test.describe.configure({ timeout: 600_000 });

const IK = "11111111-1111-4111-8111-111111111111";

type Scherm = { naam: string; pad: string; klaar: (p: Page) => Promise<void> };

const SCHERMEN: Scherm[] = [
  {
    naam: "budget",
    pad: "/budget",
    klaar: async (p) => {
      await expect(p.getByTestId("budget-cijfers")).toBeVisible({ timeout: 30_000 });
    },
  },
  {
    naam: "vergelijken",
    pad: "/vergelijken",
    klaar: async (p) => {
      await expect(p.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    },
  },
  {
    naam: "makersstatistiek",
    pad: "/maker",
    klaar: async (p) => {
      await expect(p.getByTestId("maker-cijfers")).toBeVisible({ timeout: 30_000 });
    },
  },
  {
    naam: "week met vorige weken (budgetgeschiedenis)",
    pad: "/planner",
    klaar: async (p) => {
      await expect(p.getByRole("region", { name: "Budget deze week" })).toBeVisible({
        timeout: 30_000,
      });
    },
  },
  {
    naam: "meerdere weken samenstellen",
    pad: "/week-samenstellen",
    klaar: async (p) => {
      await expect(p.getByRole("heading", { name: "Stel je week samen", level: 1 })).toBeVisible({
        timeout: 60_000,
      });
    },
  },
  {
    naam: "mandje met export/delen",
    pad: "/mandje",
    klaar: async (p) => {
      await p.getByRole("button", { name: "Zet in mandje (testmodus)" }).click();
      await expect(p.getByTestId("overdragen")).toBeVisible({ timeout: 30_000 });
    },
  },
];

async function rust(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, {
      timeout: 15_000,
    })
    .catch(() => undefined);
  await page.waitForTimeout(300);
}

async function zaai(page: Page) {
  await resetDemo();
  // Marie is maker (voor de statistiek), zonder echte volgers: de cijfers zijn testgegevens.
  await seedDb({
    creators: [
      {
        id: "c9c9c9c9-0000-4000-8000-0000000000aa",
        user_id: IK,
        handle: "marie-kookt",
        naam: "Marie kookt",
        bio: "Desserts en Belgische klassiekers.",
        specialisaties: [],
        omslag_url: null,
        avatar_url: null,
        geverifieerd: false,
        created_at: "2026-11-01T10:00:00Z",
      },
    ],
  });
  await meldAan(page);
  await zetKlok(page, 14);
}

/** Bedieningselementen in de inhoud kleiner dan `min` px; tekstlinks in een zin tellen niet. */
async function kleineDoelenInInhoud(page: Page, min = 44) {
  return page.evaluate((min) => {
    const zichtbaar = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.opacity !== "0";
    };
    const wortel = document.querySelector("main") ?? document.body;
    return [
      ...wortel.querySelectorAll<HTMLElement>(
        "button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=checkbox], [role=switch], [role=tab], summary",
      ),
    ]
      .filter(zichtbaar)
      .filter((el) => {
        if (el.tagName === "A" && getComputedStyle(el).display === "inline") return false;
        const label = el.closest("label");
        const r = (label && zichtbaar(label) ? label : el).getBoundingClientRect();
        // Een onzichtbaar groter raakvlak (::before met negatieve inset, zoals bij de schakelaars)
        // telt mee: dat is waar een vinger raakt.
        const voor = getComputedStyle(el, "::before");
        let w = r.width;
        let h = r.height;
        if (voor.content !== "none" && voor.position === "absolute") {
          const px = (v: string) => (v.endsWith("px") ? Math.min(0, parseFloat(v)) : 0);
          w += -px(voor.left) - px(voor.right);
          h += -px(voor.top) - px(voor.bottom);
        }
        // Halve pixel speling voor afronding (bv. 7 daglabels naast elkaar op 390 px).
        return w < min - 0.5 || h < min - 0.5;
      })
      .map(
        (el) =>
          `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}" ${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`,
      );
  }, min);
}

/** Focus zichtbaar (outline of ring) en minstens deels in beeld, niet onder kop/onderbalk. */
async function focusProbleem(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return null;
    const naam = `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.innerText ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}"`;
    const s = getComputedStyle(el);
    const ring =
      (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) ||
      (s.boxShadow && s.boxShadow !== "none");
    if (!ring) return `${naam}: geen zichtbare focus`;
    const punten: [number, number][] = [
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.left + 3, r.top + 3],
      [r.right - 3, r.top + 3],
      [r.left + 3, r.bottom - 3],
      [r.right - 3, r.bottom - 3],
    ];
    const ok = punten.some(([x, y]) => {
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      const raak = document.elementFromPoint(x, y);
      return !!raak && (raak === el || el.contains(raak) || raak.contains(el));
    });
    return ok ? null : `${naam}: bedekt (y ${Math.round(r.top)}–${Math.round(r.bottom)})`;
  });
}

test("F-01: axe, geen horizontale scroll op 390 en 360 px, doelen ≥ 44 px (licht)", async ({
  page,
  extern,
}) => {
  await zaai(page);
  const fouten: string[] = [];
  for (const s of SCHERMEN) {
    for (const breedte of [390, 360]) {
      await page.setViewportSize({ width: breedte, height: breedte === 390 ? 844 : 740 });
      await page.goto(s.pad);
      await s.klaar(page);
      await rust(page);
      if (await heeftHorizontaleScroll(page)) fouten.push(`${s.naam} ${breedte}px: scrolt opzij`);
      for (const t of await inhoudTeBreed(page))
        fouten.push(`${s.naam} ${breedte}px: te breed ${t}`);
      for (const a of await axeErnstig(page)) fouten.push(`${s.naam} ${breedte}px: ${a}`);
      for (const d of await kleineDoelenInInhoud(page))
        fouten.push(`${s.naam} ${breedte}px: doel < 44 px ${d}`);
    }
  }
  expect(fouten).toEqual([]);
  void extern;
});

test("F-01: Extra duidelijk + tekst 200 % op 390 px: niets afgekapt, axe zonder ernstige fouten", async ({
  page,
  extern,
}) => {
  await grootDuidelijk(page);
  await zaai(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const fouten: string[] = [];
  for (const s of SCHERMEN) {
    await page.goto(s.pad);
    await s.klaar(page);
    await rust(page);
    if (await heeftHorizontaleScroll(page)) fouten.push(`${s.naam}: scrolt opzij`);
    for (const t of await inhoudTeBreed(page)) fouten.push(`${s.naam}: te breed ${t}`);
    for (const a of await axeErnstig(page)) fouten.push(`${s.naam}: ${a}`);
  }
  expect(fouten).toEqual([]);
  void extern;
});

test("F-01: toetsenbord — focus zichtbaar en nooit bedekt op de nieuwe schermen", async ({
  page,
  extern,
}) => {
  await zaai(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const fouten: string[] = [];
  for (const s of SCHERMEN) {
    await page.goto(s.pad);
    await s.klaar(page);
    await rust(page);
    await page.locator("body").focus();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const f = await focusProbleem(page);
      if (f) fouten.push(`${s.naam} Tab ${i + 1}: ${f}`);
    }
  }
  expect(fouten).toEqual([]);
  void extern;
});

test("F-02/F-03: lijst meenemen met het toetsenbord, ook offline (kopiëren werkt)", async ({
  page,
  context,
  extern,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __klembord: string };
    w.__klembord = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (t: string) => {
          w.__klembord = t;
        },
      },
    });
  });
  await zaai(page);
  await page.goto("/boodschappen");
  await expect(page.getByRole("checkbox").first()).toBeVisible({ timeout: 30_000 });
  await context.setOffline(true);
  const meenemen = page.getByRole("button", { name: /Neem je lijst mee naar de winkel/ });
  await meenemen.focus();
  await page.keyboard.press("Enter");
  const blad = page.getByRole("dialog");
  await expect(
    blad.getByText(/Je bent offline\. Kopiëren en afdrukken werken gewoon/),
  ).toBeVisible();
  await blad.getByRole("button", { name: "Kopieer mijn lijst" }).focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __klembord: string }).__klembord))
    .toContain("Boodschappen");
  expect(await axeErnstig(page)).toEqual([]);
  // Escape sluit het blad en de focus keert terug naar de knop.
  await page.keyboard.press("Escape");
  await expect(blad).toHaveCount(0);
  await expect(meenemen).toBeFocused();
  await context.setOffline(false);
  void extern;
});
