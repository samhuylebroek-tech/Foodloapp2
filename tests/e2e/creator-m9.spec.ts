/**
 * M9 E-02 — het creator-scenario als één keten (nep-Supabase, verzonnen mensen):
 * profiel (foto, links) → publiceren → video → moderatie → volgers en weergaven → statistieken
 * (alleen totalen, < 5 = "minder dan 5", gelabeld als testgegevens) → melden → moderatie.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "@playwright/test";
import { expect, meldAan, nepDb, resetDemo, seedDb, storing, test, zetKlok } from "./helpers";
import { EIGENAAR } from "./beheer-paden";

const IK = "11111111-1111-4111-8111-111111111111";
const LOTTE_USER = "9a9a9a9a-0000-4000-8000-000000000001";
const MOUSSE = "aaaaaaaa-0000-4000-8000-000000000005";
const FOTO = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "demo-fotos",
  "pompoensoep.jpg",
);
const FANS = [1, 2, 3, 4, 5, 6].map((i) => `f0f0f0f0-0000-4000-8000-00000000000${i}`);

test.describe.configure({ timeout: 180_000 });

async function als(browser: Browser, sub: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: "http://127.0.0.1:4339", locale: "nl-BE" });
  const p = await ctx.newPage();
  await meldAan(p, sub);
  return p;
}

test.beforeEach(async () => {
  await resetDemo();
  await seedDb({
    admin_users: [
      {
        user_id: EIGENAAR,
        role: "super_admin",
        active: true,
        can_view_private_content: false,
        note: "",
        read_only: false,
        mfa_required: false,
      },
    ],
    profiles: [{ id: EIGENAAR, display_name: "Eigenaar (demo)", onboarding_klaar: true }],
  });
});

test("creator: profiel → publiceren → video → moderatie → volgers → statistieken → melden", async ({
  page,
  browser,
  extern,
}) => {
  await zetKlok(page, 14);
  await meldAan(page);

  // 1. Profiel met foto, omslag en links (een onveilige link wordt geweigerd met uitleg).
  await page.goto("/maker");
  await expect(page.getByRole("heading", { name: "Word maker" })).toBeVisible();
  await page.getByLabel("Naam op je pagina").fill("Marie kookt");
  await page.getByLabel("Korte naam voor je link").fill("marie-kookt");
  await page.getByLabel("Over jou (mag kort)").fill("Desserts en Belgische klassiekers.");
  await page.locator("#maker-foto").setInputFiles(FOTO);
  await expect(page.getByRole("img", { name: "Je profielfoto" })).toBeVisible();
  await page.getByRole("button", { name: "Link toevoegen" }).click();
  await page.getByRole("textbox", { name: "Link 1" }).fill("http://marie.be");
  await page.getByRole("button", { name: "Link toevoegen" }).click();
  await page.getByRole("textbox", { name: "Link 2" }).fill("instagram.com/marie.kookt");
  await page.getByRole("button", { name: "Maak mijn makerpagina" }).click();
  await expect(page.getByRole("alert")).toContainText("links klopt niet");
  await expect(page.locator("#maker-link-0-fout")).toContainText("Alleen beveiligde links");
  await expect(page.getByRole("textbox", { name: "Link 1" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await page.getByRole("button", { name: "Link 1 weghalen" }).click();
  await page.getByRole("button", { name: "Maak mijn makerpagina" }).click();
  await expect(page.getByRole("heading", { name: "Je cijfers" })).toBeVisible();
  const maker = (await nepDb()).creators?.find((c) => c["user_id"] === IK);
  expect(maker?.["social_links"]).toEqual([
    { platform: "Instagram", url: "https://instagram.com/marie.kookt" },
  ]);
  expect(String(maker?.["avatar_url"])).toMatch(new RegExp(`^${IK}/[0-9a-f-]{36}\\.jpg$`));

  // De openbare pagina: foto en link (nieuw venster, rel="noopener nofollow").
  await page.goto("/makers/marie-kookt");
  const link = page.getByRole("link", { name: /Instagram/ });
  await expect(link).toHaveAttribute("href", "https://instagram.com/marie.kookt");
  await expect(link).toHaveAttribute("rel", "noopener nofollow");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(page.locator('section[aria-label="Profiel"] img').first()).toBeVisible();

  // 2. Publiceren (openbaar = eerst moderatie) en 3. een video-link.
  await page.goto("/maker");
  const rij = page.getByRole("listitem", { name: "Chocolademousse" });
  await rij.getByRole("button", { name: "Openbaar" }).click();
  await rij.getByRole("button", { name: "Publiceren" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Ja, openbaar publiceren" })
    .click();
  await expect(rij.getByText("Wacht op controle")).toBeVisible();
  await rij.getByText(/Video en tijden/).click();
  await rij.getByLabel("Link naar je kookvideo").fill("https://youtu.be/demo");
  await rij.getByRole("button", { name: "Video bewaren" }).click();
  await expect
    .poll(
      async () =>
        (await nepDb()).recipe_publicaties?.find((x) => x["recipe_id"] === MOUSSE)?.["video_url"],
    )
    .toBe("https://youtu.be/demo");

  // Nog niet goedgekeurd: Lotte ziet het recept niet op Maries pagina.
  const lotte = await als(browser, LOTTE_USER);
  await lotte.goto("/makers/marie-kookt");
  await expect(lotte.getByRole("heading", { name: "Marie kookt", level: 2 })).toBeVisible();
  await expect(lotte.getByRole("link", { name: /Chocolademousse/ })).toHaveCount(0);

  // 4. Moderatie: het Foodlo-team keurt goed.
  const team = await als(browser, EIGENAAR);
  await team.goto("/beheer/moderatie");
  const kaart = team.getByRole("article", { name: "Chocolademousse" });
  await kaart.getByRole("button", { name: "Goedkeuren" }).click();
  await expect(team.getByText("Goedgekeurd: het recept is nu openbaar.")).toBeVisible();

  // 5. Volgers (verzonnen fans) en een echte weergave door Lotte; Marie zelf telt niet mee.
  await seedDb({
    follows: FANS.map((f, i) => ({
      id: `f1f1f1f1-0000-4000-8000-00000000000${i + 1}`,
      follower_id: f,
      creator_id: maker!["id"],
      created_at: "2026-12-01T10:00:00Z",
    })),
  });
  await lotte.goto("/makers/marie-kookt");
  await lotte
    .getByRole("link", { name: /Chocolademousse/ })
    .first()
    .click();
  await expect(lotte.getByRole("link", { name: "Van Marie kookt" })).toBeVisible();
  await expect
    .poll(async () =>
      ((await nepDb()).maker_weergaven ?? []).reduce((n, w) => n + Number(w["aantal"]), 0),
    )
    .toBe(1);
  await page.goto(`/recepten/${MOUSSE}`);
  await expect(page.getByRole("heading", { name: "Chocolademousse", level: 1 })).toBeVisible();
  await page.waitForTimeout(500);
  expect(((await nepDb()).maker_weergaven ?? []).reduce((n, w) => n + Number(w["aantal"]), 0)).toBe(
    1,
  );

  // 6. Statistieken: alleen totalen, 6 volgers exact, 1 weergave als "minder dan 5", testgegevens.
  await page.goto("/maker");
  const cijfers = page.getByTestId("maker-cijfers");
  await expect(cijfers.getByTestId("maker-cijfers-test")).toContainText("Testgegevens");
  await expect(cijfers.locator('[data-cijfer="Volgers"]')).toContainText("6");
  await expect(cijfers.locator('[data-cijfer="Keer bekeken"]')).toContainText("minder dan 5");
  await expect(cijfers.locator('[data-cijfer="Keer gekookt"]')).toContainText("minder dan 5");
  await expect(cijfers).toContainText("je ziet nooit wie je volgt");
  // Nergens een naam of id van wie volgt of keek.
  await expect(cijfers).not.toContainText("Lotte");

  // 7. Melden door Lotte → komt bij het Foodlo-team, dat de melding afsluit.
  await lotte.goto(`/recepten/${MOUSSE}`);
  await lotte.getByRole("button", { name: "Recept melden" }).click();
  await lotte.getByText("Verborgen reclame of spam").click();
  await lotte.getByRole("button", { name: "Melding versturen" }).click();
  await expect(lotte.getByText("Bedankt. Het Foodlo-team bekijkt je melding.")).toBeVisible();
  await team.goto("/beheer/moderatie");
  const melding = team.getByRole("article", { name: "Melding: Verborgen reclame of spam" });
  await expect(melding.getByText("Recept: Chocolademousse")).toBeVisible();
  await melding.getByRole("button", { name: "Afsluiten: niets aan de hand" }).click();
  await expect
    .poll(
      async () =>
        (await nepDb()).content_meldingen?.find(
          (m) => m["doel_id"] === MOUSSE && m["melder_id"] === LOTTE_USER,
        )?.["status"],
    )
    .toBe("afgewezen");
  await lotte.context().close();
  await team.context().close();
  void extern;
});

test("creator: zonder voorstel 0031 werkt het profiel zoals voorheen (geen foto/links, eerlijke cijfers)", async ({
  page,
  extern,
}) => {
  await storing({ pad: "/rest/v1/maker_weergaven", soort: "ontbreekt", keer: 500 });
  try {
    await meldAan(page);
    await page.goto("/maker");
    await page.getByLabel("Naam op je pagina").fill("Marie kookt");
    await page.getByLabel("Korte naam voor je link").fill("marie-kookt");
    await expect(page.getByRole("button", { name: "Link toevoegen" })).toHaveCount(0);
    await expect(page.locator("#maker-foto")).toHaveCount(0);
    await page.getByRole("button", { name: "Maak mijn makerpagina" }).click();
    await expect(page.getByRole("heading", { name: "Je cijfers" })).toBeVisible();
    const maker = (await nepDb()).creators?.find((c) => c["user_id"] === IK);
    expect(maker?.["social_links"]).toBeUndefined();
  } finally {
    await storing({ pad: "/rest/v1/maker_weergaven", soort: "ontbreekt", keer: 0 });
  }
  void extern;
});
