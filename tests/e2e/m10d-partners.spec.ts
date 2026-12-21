/**
 * M10-D (DEEL 7): de partnerpagina voor consumenten (/partners/<id>) en de grens partner ↔ klant.
 * Alleen nep-databank, verzonnen partner "Boerderij Hoeve Groen" (geverifieerd) en
 * "Kruidenkwekerij" (verificatie aangevraagd).
 * - gelabeld "Gesponsord" / "In samenwerking met …"; geen tracking op deze pagina;
 * - allergie → geen producten (met uitleg); dieet filtert recepten en producten hard;
 * - "Zet op mijn lijst" pas na bevestiging; er wordt niets besteld;
 * - een partner (partner@foodlo.be) ziet nooit privégegevens van een klant (strikte leesregels).
 */
import type { Page } from "@playwright/test";
import { CAMPAGNE_IDS, DEMO_USER_ID, PARTNER_IDS, PARTNER_USERS } from "./demo-data.mjs";
import {
  axeErnstig,
  expect,
  heeftHorizontaleScroll,
  meldAan,
  NEP_SUPABASE,
  nepDb,
  resetDemo,
  seedDb,
  storing,
  test,
} from "./helpers";
import { m10bBeeld, m10bThema } from "./m10b-beeld";

test.describe.configure({ timeout: 120_000 });

const PRODUCT = "Butternut van Hoeve Groen";
const RECEPT = "Geroosterde pompoen met feta";

async function kennismaking(page: Page, k: { allergieen: string[]; dieet?: string }) {
  await page.addInitScript(
    ([id, waarde]) => window.localStorage.setItem(`foodlo:kennismaking:${id}`, waarde),
    [DEMO_USER_ID, JSON.stringify(k)] as const,
  );
}

const opLijst = async (naam: string) =>
  ((await nepDb()).shopping_items ?? []).filter((i) => i["name"] === naam).length;

test.beforeEach(async () => {
  await resetDemo();
  // De lopende demo-campagne krijgt (alleen in deze test) ook een productitem.
  await seedDb({
    gesponsorde_items: [
      {
        id: "5e5e5e5e-0000-4000-8000-0000000000d1",
        campagne_id: CAMPAGNE_IDS.herfst,
        soort: "product",
        recipe_id: null,
        product_naam: PRODUCT,
        label_tekst: "Gesponsord",
      },
    ],
  });
});

test("Ontdek → partnerpagina: gelabeld, recept en product, op de lijst pas na bevestiging", async ({
  page,
  extern,
}) => {
  await m10bThema(page);
  await meldAan(page);
  await page.goto("/inspiratie");
  const meer = page.getByRole("link", { name: "Meer van Boerderij Hoeve Groen" });
  await expect(meer).toBeVisible({ timeout: 30_000 });
  await m10bBeeld(page, "m10d-gesponsorde-plek", page.locator("section", { has: meer }));
  await meer.click();
  await expect(page).toHaveURL(new RegExp(`/partners/${PARTNER_IDS.hoeve}`));
  const verzoeken: string[] = [];
  page.on("request", (r) => verzoeken.push(r.url()));

  const label = page.getByTestId("partner-label");
  await expect(label).toContainText("Gesponsord", { timeout: 30_000 });
  await expect(label).toContainText("In samenwerking met Boerderij Hoeve Groen");
  await expect(page.getByTestId("partner-privacy")).toContainText("Foodlo deelt niets over jou");
  await expect(page.getByRole("link", { name: new RegExp(RECEPT) })).toBeVisible();
  const producten = page.getByRole("list", {
    name: "Producten in samenwerking met Boerderij Hoeve Groen",
  });
  await expect(producten).toContainText(PRODUCT);
  expect(await heeftHorizontaleScroll(page)).toBe(false);
  expect(await axeErnstig(page)).toEqual([]);
  await m10bBeeld(page, "m10d-partnerpagina", page.locator("main"));

  const knop = producten.getByRole("button", { name: /Zet op mijn lijst/ });
  expect((await knop.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await knop.click();
  const vraag = page.getByRole("alertdialog", { name: "Op je boodschappenlijst zetten?" });
  await expect(vraag).toContainText("Er wordt niets besteld");
  await m10bBeeld(page, "m10d-partner-bevestiging");
  await vraag.getByRole("button", { name: "Nee, toch niet" }).click();
  await expect(vraag).toHaveCount(0);
  expect(await opLijst(PRODUCT)).toBe(0);

  await knop.click();
  await page.getByRole("button", { name: "Ja, zet op mijn lijst" }).click();
  await expect(page.getByText(`${PRODUCT} staat op je boodschappenlijst`)).toBeVisible();
  await expect.poll(() => opLijst(PRODUCT)).toBe(1);

  // Geen tracking op deze pagina: geen tellingen, niets naar de partner.
  expect(verzoeken.filter((u) => /gesponsord_tel|track|analytics/.test(u))).toEqual([]);
  expect(extern).toEqual([]);
});

test("notenallergie: geen producten (met uitleg), het gecontroleerde recept wel", async ({
  page,
  extern,
}) => {
  await kennismaking(page, { allergieen: ["noten"] });
  await meldAan(page);
  await page.goto(`/partners/${PARTNER_IDS.hoeve}`);
  await expect(page.getByRole("link", { name: new RegExp(RECEPT) })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(PRODUCT)).toHaveCount(0);
  await expect(page.getByTestId("partner-producten-verborgen")).toContainText(
    "bij een product kunnen we de ingrediënten niet nakijken",
  );
  expect(extern).toEqual([]);
});

test("veganistisch: recept met feta en honing valt weg, het product blijft", async ({
  page,
  extern,
}) => {
  await kennismaking(page, { allergieen: [], dieet: "veganistisch" });
  await meldAan(page);
  await page.goto(`/partners/${PARTNER_IDS.hoeve}`);
  await expect(page.getByRole("list", { name: /^Producten/ })).toContainText(PRODUCT, {
    timeout: 30_000,
  });
  await expect(page.getByRole("link", { name: new RegExp(RECEPT) })).toHaveCount(0);
  await expect(page.getByTestId("partner-recepten-verborgen")).toHaveText(
    "Eén recept tonen we niet: het past niet bij je allergieën of eetwijze.",
  );
  expect(extern).toEqual([]);
});

test("niet-geverifieerde of onbekende partner: geen pagina", async ({ page, extern }) => {
  await meldAan(page);
  await page.goto(`/partners/${PARTNER_IDS.kruiden}`);
  await expect(page.getByRole("heading", { name: "Deze partner vinden we niet" })).toBeVisible({
    timeout: 30_000,
  });
  await page.goto("/partners/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "Deze partner vinden we niet" })).toBeVisible({
    timeout: 30_000,
  });
  expect(extern).toEqual([]);
});

test("zonder partnermodule (vóór voorstel 0011): 'komt binnenkort', geen fout", async ({
  page,
  extern,
}) => {
  await storing({ pad: "/rest/v1/partners", soort: "ontbreekt", keer: 50 });
  await meldAan(page);
  await page.goto(`/partners/${PARTNER_IDS.hoeve}`);
  await expect(page.getByRole("heading", { name: "Partners komt binnenkort" })).toBeVisible({
    timeout: 30_000,
  });
  expect(extern).toEqual([]);
});

test("negatief: partner@foodlo.be ziet nooit privégegevens van een klant", async ({
  page,
  extern,
}) => {
  await fetch(`${NEP_SUPABASE}/__privacy?aan=1`);
  // Privé-inhoud van Marie (klant) die nergens bij de partner mag opduiken.
  const PRIVE = [
    "Stoofvlees met frietjes",
    "donker bier",
    "zalmfilet",
    "jonge kaas",
    "volkorenbrood",
    '"allergieen"',
    '"dieet"',
  ];
  const antwoorden: string[] = [];
  page.on("response", async (r) => {
    if (!r.url().startsWith(NEP_SUPABASE)) return;
    try {
      antwoorden.push(await r.text());
    } catch {
      /* lege of afgebroken antwoorden */
    }
  });
  await meldAan(page, PARTNER_USERS.els);
  for (const pad of [
    "/partner",
    "/partner/producten",
    "/partner/campagnes",
    "/partner/gesponsord",
    "/partner/samenwerkingen",
    "/partner/rapportage",
    "/partner/team",
    `/partners/${PARTNER_IDS.hoeve}`,
  ]) {
    await page.goto(pad);
    await expect(page.locator("main")).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState("networkidle");
    const tekst = await page.locator("main").innerText();
    for (const p of PRIVE.slice(0, 5)) expect(tekst, `${pad}: ${p}`).not.toContain(p);
  }
  for (const a of antwoorden) for (const p of PRIVE) expect(a).not.toContain(p);

  // Rechtstreeks aan de databank vragen (met de sessie van de partner): niets van de klant.
  const token = await page.evaluate(() => {
    for (const k of Object.keys(window.localStorage))
      if (k.includes("auth-token")) return JSON.parse(window.localStorage.getItem(k)!).access_token;
    return null;
  });
  expect(token).toBeTruthy();
  for (const tabel of [
    "recipes",
    "shopping_items",
    "shopping_lists",
    "meal_plan",
    "pantry_items",
    "lid_voeding",
    "huishouden_leden",
    "group_members",
    "favorites",
  ]) {
    const r = await fetch(`${NEP_SUPABASE}/rest/v1/${tabel}?select=*&user_id=eq.${DEMO_USER_ID}`, {
      headers: { authorization: `Bearer ${token}`, apikey: "nep-anon" },
    });
    const rijen = (await r.json()) as unknown[];
    expect(Array.isArray(rijen) ? rijen.length : 0, tabel).toBe(0);
  }
  const voeding = (await (
    await fetch(`${NEP_SUPABASE}/rest/v1/lid_voeding?select=*`, {
      headers: { authorization: `Bearer ${token}`, apikey: "nep-anon" },
    })
  ).json()) as unknown[];
  expect(voeding).toEqual([]);
  expect(extern).toEqual([]);
});
