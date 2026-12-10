/**
 * M10-D (DEEL 5) — het AI-register bewaakt de echte code:
 * - elke serverfunctie die de AI aanroept, staat in het register (geen "vergeten" aanroep);
 * - modellen staan alleen centraal (geen losse modelnamen in de serverbestanden);
 * - geen AI-sleutel of gateway in browsercode;
 * - elke AI-uitvoer die eten voorstelt, gaat vóór tonen door een harde regel van veiligheid.ts
 *   (bron gescand + gedrag getest met een notenallergie en een vegetarisch dieet);
 * - de nieuwe privacyfilters (titels, wensen) laten alleen neutrale delen door.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ideeTitelToegelaten } from "@/lib/veiligheid";
import {
  filterAntwoord,
  filterAntwoordVoorEters,
  GEBLOKKEERD_ANTWOORD,
} from "@/lib/assistent/taalmodel";
import { naarVervangers } from "@/lib/assistent/adapter";
import { toetsVervangers, type Eter } from "@/lib/assistent/vervangingen";
import { titelsVoorAI, wensenVoorAI } from "./privacy";
import { AI_MODELLEN, AI_TAKEN, AI_TIJDSLIMIET_MS } from "./register";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const lees = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

function bestanden(map: string): string[] {
  const uit: string[] = [];
  for (const n of readdirSync(path.join(ROOT, map))) {
    const p = path.join(map, n);
    if (statSync(path.join(ROOT, p)).isDirectory()) uit.push(...bestanden(p));
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\./.test(n)) uit.push(p);
  }
  return uit;
}

describe("AI-register tegen de code", () => {
  const ai = lees("src/lib/ai.functions.ts");

  it("elke serverfunctie met een AI-aanroep staat in het register", () => {
    const blokken = ai.split(/\nexport const /).slice(1);
    const metAi = blokken
      .filter((b) =>
        /askAI\(|metCredits\(|images\/generations|interpreteer\(/.test(b.split(/\nexport /)[0]!),
      )
      .map((b) => b.split(/\s/)[0]!);
    const inRegister = new Set(AI_TAKEN.map((t) => t.functie));
    expect(metAi.length).toBeGreaterThanOrEqual(13);
    for (const f of metAi) expect(inRegister.has(f), `${f} ontbreekt in AI_TAKEN`).toBe(true);
  });

  it("modellen alleen centraal: geen losse modelnamen in de serverbestanden", () => {
    for (const p of ["src/lib/ai.functions.ts", "src/lib/vertaal.functions.ts"]) {
      const code = lees(p).replace(/\/\/.*$/gm, "");
      expect(code, p).not.toMatch(/"(google|openai|anthropic)\/[a-z0-9.-]+"/);
    }
    for (const t of AI_TAKEN)
      if (t.model !== "taalmodel-provider") expect(AI_MODELLEN[t.model]).toBeTruthy();
  });

  it("standaard het kleinste model; het zoekmodel alleen voor ideeën en recept van een naam", () => {
    const zoek = AI_TAKEN.filter((t) => t.model === "zoek").map((t) => t.id);
    expect(zoek.sort()).toEqual(["gerecht_voorstellen", "recept_van_naam", "weekmenu_ideeen"]);
    expect(AI_TAKEN.filter((t) => t.model === "tekst").length).toBeGreaterThanOrEqual(10);
  });

  it("elke taak heeft een terugval zonder AI, een rem en een nacontrole", () => {
    for (const t of AI_TAKEN) {
      expect(t.terugval.length, t.id).toBeGreaterThan(5);
      expect(t.rem.length, t.id).toBeGreaterThan(3);
      expect(t.nacontrole, t.id).toBeTruthy();
    }
  });

  it("elke gateway-aanroep heeft een tijdslimiet", () => {
    const code = `${ai}\n${lees("src/lib/vertaal.functions.ts")}`;
    const aanroepen = code.match(/fetch\((GATEWAY|"https:\/\/ai\.gateway[^"]*")/g) ?? [];
    const limieten = code.match(/signal: AbortSignal\.timeout\(AI_TIJDSLIMIET_MS\.\w+\)/g) ?? [];
    expect(aanroepen.length).toBe(3);
    expect(limieten.length).toBe(aanroepen.length);
    expect(AI_TIJDSLIMIET_MS.gateway).toBeLessThanOrEqual(120_000);
  });

  it("geen AI-sleutel, gateway of serveromgeving in browsercode (routes en componenten)", () => {
    const client = [...bestanden("src/components"), ...bestanden("src/routes")].filter(
      (p) => !p.startsWith("src/routes/api/") && !p.includes("lovable/email"),
    );
    expect(client.length).toBeGreaterThan(100);
    for (const p of client) {
      const code = lees(p);
      expect(code, p).not.toMatch(
        /LOVABLE_API_KEY|FOODLO_AI_STAGING_KEY|ai\.gateway\.lovable\.dev/,
      );
    }
  });
});

describe("AI-uitvoer gaat door de harde regels vóór tonen", () => {
  const NOTEN = { allergieen: ["noten"], dieet: null };
  const VEGA = { allergieen: [], dieet: "vegetarisch" as const };

  it("bron: elke plek die AI-ideeën of -antwoorden toont, roept de regel aan", () => {
    const plekken: [string, RegExp, RegExp][] = [
      ["src/components/planner/ReceptKiezer.tsx", /weekmenuIdeeen\(/, /ideeTitelToegelaten\(/],
      ["src/components/planner/WeekmenuVoorstel.tsx", /weekmenuIdeeen\(/, /ideeTitelToegelaten\(/],
      [
        "src/components/assistent/KookAssistent.tsx",
        /assistentHulp\(/,
        /filterAntwoordVoorEters\(/,
      ],
      ["src/components/assistent/KookAssistent.tsx", /assistentHulp\(/, /toetsVervangers\(/],
      ["src/lib/assistent/herkenner.ts", /interpreteer|klant/, /filterAntwoord\(/],
      ["src/components/RecipeForm.tsx", /importRecipeFrom/, /NieuwReceptControle/],
    ];
    for (const [p, aanroep, regel] of plekken) {
      const code = lees(p);
      expect(code, `${p} roept de AI aan`).toMatch(aanroep);
      expect(code, `${p} mist ${regel}`).toMatch(regel);
    }
    const vraagFoodlo = AI_TAKEN.find((t) => t.id === "vraag_foodlo");
    expect(vraagFoodlo?.nacontrole).toBe("engine-filters");
  });

  it("ideeën: titel met noten valt af bij een notenallergie, vlees bij vegetarisch", () => {
    expect(ideeTitelToegelaten("Pasta met walnoten", NOTEN)).toBe(false);
    expect(ideeTitelToegelaten("Pasta met courgette", NOTEN)).toBe(true);
    expect(ideeTitelToegelaten("Stoofvlees met frietjes", VEGA)).toBe(false);
  });

  it("kookhulp-antwoord (BUG-274): allergeen of vlees bij een vegetariër → niet tonen", () => {
    const eters = [
      { allergieen: [], dieet: null },
      { allergieen: ["noten"], dieet: null },
    ];
    expect(filterAntwoordVoorEters("Strooi er wat gehakte walnoten over.", eters)).toEqual({
      tekst: GEBLOKKEERD_ANTWOORD,
      geblokkeerd: true,
    });
    expect(
      filterAntwoordVoorEters("Bak er wat spek bij voor extra smaak.", [VEGA]).geblokkeerd,
    ).toBe(true);
    const ok = filterAntwoordVoorEters("Kook de rijst twaalf minuten in gezouten water.", eters);
    expect(ok.geblokkeerd).toBe(false);
    expect(ok.tekst).toContain("twaalf minuten");
    // Geen veiligheidsbeloftes en geen links, ook zonder eters.
    const z = filterAntwoordVoorEters(
      "Dit is veilig voor iedereen. Kijk op https://voorbeeld.invalid voor meer uitleg hierover.",
      [],
    );
    expect(z.tekst).not.toMatch(/veilig voor iedereen|https/);
    expect(
      filterAntwoord("Gebruik pindakaas als basis.", { allergieen: ["pindas"] }).geblokkeerd,
    ).toBe(true);
  });

  it("vervangers van de AI: een vervanger met noten valt af bij een notenallergie", () => {
    const eters: Eter[] = [{ id: "l", naam: "Lotte", allergieen: ["noten"], redenZichtbaar: true }];
    // Zoals KookAssistent: AI-antwoord → naarVervangers → toetsVervangers.
    const r = toetsVervangers(
      naarVervangers([
        { naam: "Cashewroom", reden: "romig" },
        { naam: "Kokosroom", reden: "romig" },
      ]),
      eters,
    );
    expect(r.geschikt.map((v) => v.naam)).toEqual(["Kokosroom"]);
    expect(r.afgevallen.map((a) => a.vervanger.naam)).toEqual(["Cashewroom"]);
  });
});

describe("privacyfilters voor titels en wensen", () => {
  it("titelsVoorAI: gezondheid/dieet/allergie en namen weg, gewone gerechten blijven", () => {
    const r = titelsVoorAI(
      [
        "Pasta carbonara",
        "Pindasaus",
        "Glutenvrije brownies",
        "Soep voor Lotte",
        "Diabetesvriendelijke taart",
        "Vegan curry",
        "Stoofvlees",
      ],
      ["Lotte"],
    );
    expect(r.titels).toEqual(["Pasta carbonara", "Pindasaus", "Stoofvlees"]);
    expect(r.weggelaten).toBe(4);
  });

  it("wensenVoorAI: alleen vaste vormen", () => {
    expect(wensenVoorAI("2x vlees, 1x vis, 4x vegetarisch")).toBe(
      "2x vlees, 1x vis, 4x vegetarisch",
    );
    expect(wensenVoorAI("vlees: 2, vis: 1, deze dag liefst vega")).toBe(
      "vlees: 2, vis: 1, deze dag liefst vega",
    );
    expect(wensenVoorAI("Voor deze dag: vis")).toBe("Voor deze dag: vis");
    expect(wensenVoorAI("Gevarieerd gerecht")).toBe("Gevarieerd gerecht");
    expect(wensenVoorAI("2x vlees, glutenvrij voor Lotte, ik ben zwanger")).toBe("2x vlees");
    expect(wensenVoorAI(null)).toBe("");
  });
});
