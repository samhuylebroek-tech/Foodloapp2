/**
 * M9-G acceptatiescenario 6 — de creator, gezien van beide kanten (nep-Supabase, verzonnen mensen):
 * profiel → publiceren (openbaar = eerst moderatie) → video → moderatie (één recept goedgekeurd,
 * één afgewezen met reden) → een fan volgt via de knop "Volgen" → het recept verschijnt bij
 * "Volgend" op Ontdek → statistieken (alleen totalen, < 5 = "minder dan 5", testgegevens) →
 * een afgewezen recept blijft voor de fan onzichtbaar.
 *
 * De volledige keten met foto, links, weergaven en melden staat in creator-m9.spec.ts; dit
 * scenario voegt de fankant (volgen via de knop, Volgend-feed) en het afwijzen toe.
 * Status G: echte video-hosting (alleen een link), echte betalingen voor abonnementen.
 */
import type { Browser, Page } from "@playwright/test";
import { EIGENAAR } from "./beheer-paden";
import { expect, meldAan, nepDb, resetDemo, seedDb, test, zetKlok } from "./helpers";

const IK = "11111111-1111-4111-8111-111111111111";
const FAN = "f6f6f6f6-0000-4000-8000-000000000001";
const MOUSSE = "aaaaaaaa-0000-4000-8000-000000000005";
const SALADE = "aaaaaaaa-0000-4000-8000-000000000006";

test.describe.configure({ timeout: 240_000 });

async function als(browser: Browser, sub: string): Promise<Page> {
  const ctx = await browser.newContext({
    baseURL: "http://127.0.0.1:4339",
    locale: "nl-BE",
    timezoneId: "Europe/Brussels",
  });
  const p = await ctx.newPage();
  await p.route("**/*", (route) => {
    const host = new URL(route.request().url()).hostname;
    return host === "127.0.0.1" || host === "localhost"
      ? route.continue()
      : route.abort("blockedbyclient");
  });
  await meldAan(p, sub);
  return p;
}

test.beforeEach(async ({ page }) => {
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
    profiles: [
      { id: EIGENAAR, display_name: "Eigenaar (demo)", onboarding_klaar: true },
      { id: FAN, display_name: "Fien Fan", onboarding_klaar: true },
    ],
  });
  await zetKlok(page, 14);
});

async function publiceerOpenbaar(page: Page, titel: string) {
  const rij = page.getByRole("listitem", { name: titel });
  await rij.getByRole("button", { name: "Openbaar" }).click();
  await rij.getByRole("button", { name: "Publiceren" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Ja, openbaar publiceren" })
    .click();
  await expect(rij.getByText("Wacht op controle")).toBeVisible();
  return rij;
}

test("scenario 6: profiel → publiceren → video → moderatie → volgen → Volgend → statistieken", async ({
  page,
  browser,
  extern,
}) => {
  await meldAan(page);

  // 1. Profiel.
  await page.goto("/maker");
  await page.getByLabel("Naam op je pagina").fill("Marie kookt");
  await page.getByLabel("Korte naam voor je link").fill("marie-kookt");
  await page.getByLabel("Over jou (mag kort)").fill("Desserts en Belgische klassiekers.");
  await page.getByRole("button", { name: "Maak mijn makerpagina" }).click();
  await expect(page.getByRole("heading", { name: "Je cijfers" })).toBeVisible();

  // 2. Twee recepten openbaar publiceren; 3. video bij de mousse.
  const mousse = await publiceerOpenbaar(page, "Chocolademousse");
  await publiceerOpenbaar(page, "Griekse salade");
  await mousse.getByText(/Video en tijden/).click();
  await mousse.getByLabel("Link naar je kookvideo").fill("https://youtu.be/demo-mousse");
  await mousse.getByRole("button", { name: "Video bewaren" }).click();
  await expect
    .poll(
      async () =>
        (await nepDb()).recipe_publicaties?.find((x) => x["recipe_id"] === MOUSSE)?.["video_url"],
    )
    .toBe("https://youtu.be/demo-mousse");

  // 4. Moderatie: mousse goedgekeurd, salade afgewezen met reden.
  const team = await als(browser, EIGENAAR);
  await team.goto("/beheer/moderatie");
  await team
    .getByRole("article", { name: "Chocolademousse" })
    .getByRole("button", { name: "Goedkeuren" })
    .click();
  await expect(team.getByText("Goedgekeurd: het recept is nu openbaar.")).toBeVisible();
  const salade = team.getByRole("article", { name: "Griekse salade" });
  await salade.getByRole("button", { name: "Afwijzen…" }).click();
  await salade
    .getByLabel(/Reden van afwijzen/)
    .fill("De foto toont een ander gerecht dan het recept.");
  await salade.getByRole("button", { name: "Afwijzen bevestigen" }).click();
  await expect
    .poll(
      async () =>
        (await nepDb()).recipe_publicaties?.find((x) => x["recipe_id"] === SALADE)?.["moderatie"],
    )
    .toBe("afgewezen");
  await team.context().close();

  // 5. De fan: eerst volgt ze niemand, dan "Volgen" op de makerpagina.
  const fan = await als(browser, FAN);
  await fan.goto("/inspiratie");
  await expect(fan.getByTestId("volgend-feed")).toContainText("Je volgt nog niemand", {
    timeout: 30_000,
  });
  await fan.goto("/makers/marie-kookt");
  await expect(fan.getByRole("heading", { name: "Marie kookt", level: 2 })).toBeVisible();
  // Goedgekeurd recept zichtbaar, afgewezen niet.
  await expect(fan.getByRole("link", { name: /Chocolademousse/ }).first()).toBeVisible();
  await expect(fan.getByRole("link", { name: /Griekse salade/ })).toHaveCount(0);
  const volg = fan.getByRole("button", { name: /^Volgen/ });
  await volg.click();
  await expect(fan.getByRole("button", { name: /^Volgend/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const maker = (await nepDb()).creators?.find((c) => c["user_id"] === IK);
  await expect
    .poll(async () =>
      ((await nepDb()).follows ?? []).some(
        (f) => f["follower_id"] === FAN && f["creator_id"] === maker?.["id"],
      ),
    )
    .toBe(true);

  // 6. Volgend op Ontdek: het nieuwe recept van Marie staat erbij.
  await fan.goto("/inspiratie");
  await expect(fan.getByRole("list", { name: "Nieuw van makers die je volgt" })).toContainText(
    "Chocolademousse",
    { timeout: 30_000 },
  );
  await expect(fan.getByTestId("volgend-feed")).not.toContainText("Griekse salade");
  await fan.context().close();

  // 7. Statistieken voor Marie: 1 volger = "minder dan 5", testgegevens, geen namen.
  await page.goto("/maker");
  const cijfers = page.getByTestId("maker-cijfers");
  await expect(cijfers.getByTestId("maker-cijfers-test")).toContainText("Testgegevens");
  await expect(cijfers.locator('[data-cijfer="Volgers"]')).toContainText("minder dan 5");
  await expect(cijfers).not.toContainText("Fien");
  // De afwijzing is zichtbaar voor de maker, met de reden.
  await expect(page.getByRole("listitem", { name: "Griekse salade" })).toContainText(
    "De foto toont een ander gerecht",
  );
  void extern;
});
