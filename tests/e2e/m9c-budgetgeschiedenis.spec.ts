/**
 * M9 C-06 — Budgetgeschiedenis op het scherm, ook zonder de tabel `budget_weken` (productie vóór
 * voorstel 0014): dan bewaart Foodlo de weken op dit toestel en zegt het dat ook. De variant mét
 * tabel staat in ingredienten-lijst.spec ("budgetkaart toont vorige weken"). Alleen nepgegevens.
 */
import { expect, meldAan, resetDemo, storing, test, zetKlok } from "./helpers";

const MARIE = "11111111-1111-4111-8111-111111111111";
const maandag = (terug: number) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * terug);
  return d.toLocaleDateString("sv-SE");
};

test.afterEach(async () => {
  await storing({ pad: "/rest/v1/budget_weken", soort: "ontbreekt", keer: 0 });
});

test("zonder tabel: vorige weken van dit toestel, met uitleg, en deze week wordt onthouden", async ({
  page,
  extern,
}) => {
  await resetDemo();
  await storing({ pad: "/rest/v1/budget_weken", soort: "ontbreekt", keer: 500 });
  await zetKlok(page, 14);
  // Een week van vorige keer, op dit toestel bewaard (zoals de app dat zelf doet).
  await page.addInitScript(
    ([uid, week]) => {
      const sleutel = `foodlo:budgetweken:${uid}`;
      if (window.localStorage.getItem(sleutel)) return;
      window.localStorage.setItem(
        sleutel,
        JSON.stringify([{ week, budget: 80, geschat: 64.5, niet_geschat: 1, maaltijden: 6 }]),
      );
    },
    [MARIE, maandag(1)] as const,
  );
  await meldAan(page);
  await page.goto("/planner");
  const vorige = page.getByTestId("vorige-weken");
  await expect(vorige).toBeVisible({ timeout: 60_000 });
  await vorige.getByText("Vorige weken").click();
  await expect(vorige).toContainText("64,50");
  await expect(vorige).toContainText("binnen budget");
  await expect(vorige).toContainText("Schattingen, bewaard op dit toestel. Alleen jij ziet dit.");
  // De huidige week staat nu ook op het toestel (voor volgende week).
  await expect
    .poll(() =>
      page.evaluate(
        (uid) =>
          (
            JSON.parse(window.localStorage.getItem(`foodlo:budgetweken:${uid}`) ?? "[]") as {
              week: string;
            }[]
          ).map((w) => w.week),
        MARIE,
      ),
    )
    .toContain(maandag(0));
  expect(extern).toEqual([]);
});
