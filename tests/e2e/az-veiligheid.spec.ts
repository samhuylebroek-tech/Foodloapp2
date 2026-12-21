/**
 * A-Z-test 21 dec 2026 — veiligheid van allergieën:
 * 1. "Bewaren" op Mijn allergieën bewaart meteen op dit toestel, ook als je de vraag over
 *    het account niet beantwoordt (vroeger: wegklikken = allergie kwijt, zonder melding).
 * 2. Je eigen Recepten tonen hetzelfde label "Mogelijk …" als Ontdek.
 */
import { expect, meldAan, resetDemo, test } from "./helpers";

const MARIE = "11111111-1111-4111-8111-111111111111";
const NEP = "http://127.0.0.1:54439/rest/v1";

test("allergie bewaren: meteen op dit toestel, account pas na toestemming", async ({
  page,
  extern,
}) => {
  await resetDemo();
  await meldAan(page);
  await page.goto("/mijn-voeding");
  await page.getByRole("button", { name: "Vis", exact: true }).click();
  await page.getByRole("button", { name: "Bewaren", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Mogen we dit bewaren op je account?" }),
  ).toBeVisible();
  // Nog niet beantwoord: toch al bewaard op dit toestel...
  const opToestel = await page.evaluate(
    (id) => JSON.parse(localStorage.getItem(`foodlo:kennismaking:${id}`) ?? "{}").allergieen,
    MARIE,
  );
  expect(opToestel).toContain("vis");
  // ...maar zonder toestemming niets op het account.
  const rijen = (await (await fetch(`${NEP}/persoonlijke_voeding?select=*`)).json()) as unknown[];
  expect(rijen).toHaveLength(0);

  // Wegklikken zonder te antwoorden: het zalmrecept waarschuwt toch.
  await page.goto("/gerechten");
  const kaart = page.getByRole("listitem").filter({ hasText: "Zalm met citroen en dille" });
  await expect(kaart.getByTestId("allergie-label")).toHaveText("Mogelijk vis");
  // Een recept zonder vis krijgt geen label.
  const stoofvlees = page.getByRole("listitem").filter({ hasText: "Stoofvlees met frietjes" });
  await expect(stoofvlees.getByTestId("allergie-label")).toHaveCount(0);
  void extern;
});
