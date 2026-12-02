/**
 * M3 — Vraag Foodlo: voorstellen (recept aanpassen, week maken, lijst, voorkeuren, plannen) en de
 * taalmodel-adapter (TestTaalModel, staging met nep-fetch, veiligheid ná het model).
 * Geen echte AI: alles hier draait met de gelabelde TestTaalModel of een nagebootste API.
 */
import { describe, expect, it, vi } from "vitest";
import type { HuishoudenLid, LidVoeding } from "@/lib/gezin-veiligheid";
import { DagBudget } from "@/lib/kostrem";
import { LEGE_VOEDING } from "@/lib/persoonlijke-voeding";
import type { PlanKandidaat } from "@/lib/planner/engine";
import {
  kanUitvoeren,
  maakActieVoorstel,
  onveiligInVoorstel,
  type AssistentContext,
  type MenuRij,
  type Voorstel,
} from "./acties";
import { herkenMetHulp, klantVan, type TaalModelKlant } from "./herkenner";
import { herkenVraag, isControle, type VraagContext } from "./intentie";
import type { Opdracht } from "./opdrachten";
import {
  filterAntwoord,
  GEBLOKKEERD_ANTWOORD,
  kiesProvider,
  leesAiUitkomst,
  naarOpdracht,
  schatKostEur,
  StagingProvider,
  stagingConfig,
  TestTaalModel,
  type TaalModelProvider,
} from "./taalmodel";

const VANDAAG = "2026-11-16"; // maandag
const MARIE = "11111111-1111-4111-8111-111111111111";
const lid = (id: string, naam: string, extra: Partial<HuishoudenLid> = {}): HuishoudenLid => ({
  id,
  group_id: "g",
  naam,
  user_id: id === "m" ? MARIE : null,
  rol: "volwassene",
  beheerder_id: MARIE,
  ...extra,
});
const LEDEN = [lid("m", "Marie"), lid("l", "Lotte", { rol: "kind" }), lid("g", "Gust")];
const VOEDING = new Map<string, LidVoeding>([
  [
    "l",
    {
      ...LEGE_VOEDING,
      lid_id: "l",
      allergieen: ["noten"],
      delen_met_gezin: true,
      toestemming_door: MARIE,
      toestemming_soort: "beheerder",
      toestemming_op: "2026-11-14T10:00:00Z",
    },
  ],
]);

const r = (
  id: string,
  title: string,
  minuten: number,
  regels: [string, number | null, string][],
  extra: Partial<PlanKandidaat> = {},
): PlanKandidaat => ({
  id,
  title,
  minuten,
  category: "hoofdgerecht",
  tags: [],
  ingredienten: regels.map(([n]) => n),
  regels: regels.map(([name, quantity, unit]) => ({ name, quantity, unit })),
  servings: 4,
  vereist: [],
  moeilijkheid: "makkelijk",
  ...extra,
});

const EIGEN: PlanKandidaat[] = [
  r("kip", "Kip met paprika en rijst", 30, [
    ["kipfilet", 600, "g"],
    ["paprika", 2, ""],
    ["rijst", 300, "g"],
    ["ui", 1, ""],
  ]),
  r("stoof", "Stoofvlees met frietjes", 170, [
    ["rundvlees", 1.2, "kg"],
    ["uien", 3, ""],
    ["bier", 50, "cl"],
  ]),
  r("pesto", "Pasta met pesto", 15, [
    ["pasta", 400, "g"],
    ["pesto", 150, "g"],
    ["hazelnoten", 50, "g"],
  ]),
  r("omelet", "Omelet met paprika", 15, [
    ["eieren", 8, ""],
    ["paprika", 1, ""],
  ]),
  r(
    "linzen",
    "Linzensoep",
    40,
    [
      ["rode linzen", 250, "g"],
      ["wortel", 2, ""],
    ],
    { category: "soep", tags: ["vegetarisch"] },
  ),
];
const CATALOGUS: PlanKandidaat[] = [
  r(
    "start-1",
    "Shakshuka met feta",
    30,
    [
      ["eieren", 4, ""],
      ["tomaten", 4, ""],
      ["paprika", 2, ""],
    ],
    { bron: { soort: "catalogus" }, tags: ["vegetarisch"] },
  ),
  r(
    "start-2",
    "Kip-tajine met amandelen",
    80,
    [
      ["kippendijen", 800, "g"],
      ["amandelen", 50, "g"],
    ],
    { bron: { soort: "catalogus" } },
  ),
];

const rij = (n: number, datum: string, recipeId: string): MenuRij => ({
  id: `plan-${n}`,
  datum,
  moment: "avondeten",
  recipeId,
  titel: EIGEN.find((k) => k.id === recipeId)?.title ?? "",
  personen: 3,
  eterIds: null,
});

function context(
  extra: Partial<AssistentContext> = {},
  plan: Partial<AssistentContext["plan"]> = {},
): AssistentContext {
  return {
    vandaag: VANDAAG,
    rijen: [rij(1, "2026-11-16", "stoof"), rij(2, "2026-11-18", "kip")],
    plan: { kandidaten: EIGEN, apparatuur: ["oven", "kookplaat"], ...plan },
    leden: LEDEN,
    voeding: VOEDING,
    kijkerId: MARIE,
    inHuis: ["paprika", "eieren"],
    standaardPersonen: 3,
    hoofdMoment: "avondeten",
    extra: CATALOGUS,
    voorkeuren: { vermijd: "", perDag: {} },
    ...extra,
  };
}

const vctx = (ctx: AssistentContext, recept?: { id: string; title: string }): VraagContext => ({
  vandaag: ctx.vandaag,
  namen: ctx.leden.map((l) => l.naam),
  recepten: ctx.plan.kandidaten,
  alleRecepten: [...ctx.plan.kandidaten, ...(ctx.extra ?? [])],
  ...(recept ? { recept } : {}),
});

function voorstel(zin: string, ctx = context(), recept?: { id: string; title: string }): Voorstel {
  const h = herkenVraag(zin, vctx(ctx, recept));
  if (!h.ok || isControle(h)) throw new Error(`niet herkend: ${zin}`);
  return maakActieVoorstel(h.opdracht, ctx);
}

describe("recept aanpassen in het gesprek", () => {
  it('"maak dit voor 6 zonder noten": hazelnoten weg, porties ×1,5, lijst, variant (geen overschrijven)', () => {
    const v = voorstel("maak dit voor 6 zonder noten", context(), {
      id: "pesto",
      title: "Pasta met pesto",
    });
    expect(v.recept?.aanpassing.personen).toBe(6);
    const namen = v.recept!.aanpassing.ingredienten.map((i) => i.name);
    expect(namen).not.toContain("hazelnoten");
    expect(namen.some((n) => /pesto/.test(n))).toBe(false); // pesto kan noten bevatten
    expect(v.recept!.aanpassing.ingredienten.find((i) => i.name === "pasta")?.quantity).toBe(600);
    expect(v.recept!.aanpassing.titelKopie).toBe("Pasta met pesto (voor 6, zonder noten)");
    expect(v.lijst.erbij).toContain("pasta");
    expect(v.stappen).toEqual([]); // geen menuwijziging
    expect(kanUitvoeren(v)).toBe(true);
    expect(onveiligInVoorstel(v, context())).toEqual([]);
  });

  it("vervangen én porties: één regel per ingrediënt (geen dubbele rij)", () => {
    const ctx = context();
    const v = voorstel("maak dit voor 6 zonder melk", ctx, { id: "melkrecept", title: "Pap" });
    expect(v.recept).toBeUndefined(); // onbekend recept: niets
    const k = r("pap", "Rijstpap", 30, [
      ["melk", 1, "l"],
      ["rijst", 100, "g"],
    ]);
    const v2 = voorstel("maak dit voor 8 zonder melk", context({}, { kandidaten: [...EIGEN, k] }), {
      id: "pap",
      title: "Rijstpap",
    });
    const melk = v2.recept!.aanpassing.wijzigingen.filter((w) => /melk/.test(w.van));
    expect(melk).toHaveLength(1);
    expect(melk[0]).toMatchObject({ soort: "vervangen", van: "1 l melk" });
    expect(v2.recept!.aanpassing.titelKopie).toBe("Rijstpap (voor 8, zonder melk)");
  });

  it("zonder ui: weggelaten met reden; basis en wat in huis is komt niet op de lijst", () => {
    const v = voorstel("zonder ui", context(), { id: "kip", title: "Kip met paprika en rijst" });
    expect(v.recept!.aanpassing.wijzigingen).toContainEqual(
      expect.objectContaining({ soort: "weg", van: "1 ui" }),
    );
    expect(v.lijst.erbij).not.toContain("paprika"); // in huis
    expect(v.lijst.erbij).toContain("kipfilet");
  });

  it("een recept uit de Foodlo-keuken: eerst bewaren (geen aanpassing)", () => {
    const v = voorstel("maak dit voor 6", context(), {
      id: "start-1",
      title: "Shakshuka met feta",
    });
    expect(v.recept).toBeUndefined();
    expect(v.leeg).toMatch(/Bewaar het eerst/);
  });

  it("je eigen allergie blijft een harde grens bij Doe maar (variant met noten)", () => {
    const ctx = context({}, { allergieen: ["noten"] });
    const v = voorstel("maak dit voor 2", ctx, { id: "pesto", title: "Pasta met pesto" });
    expect(onveiligInVoorstel(v, ctx)).toEqual(["Pasta met pesto"]);
  });
});

describe("week maken, ideeën, plannen", () => {
  it('"plan volgende week goedkoop": 7 dagen, alleen veilig voor iedereen, catalogus wordt gekopieerd', () => {
    const ctx = context();
    const v = voorstel("plan volgende week goedkoop", ctx);
    expect(v.stappen.length).toBeGreaterThan(0);
    expect(
      v.stappen.every(
        (s) => s.soort === "erbij" && s.datum >= "2026-11-23" && s.datum <= "2026-11-29",
      ),
    ).toBe(true);
    // Lotte (noten) eet mee: nooit pesto of tajine met amandelen.
    const ids = v.stappen.map((s) => (s.soort === "erbij" ? s.recipeId : ""));
    expect(ids).not.toContain("pesto");
    expect(ids).not.toContain("start-2");
    for (const k of v.kopieer ?? []) expect(k.bron?.soort).toBe("catalogus");
    expect(onveiligInVoorstel(v, ctx)).toEqual([]);
  });

  it("weinig tijd op woensdag (onthouden) geldt in het weekmenu", () => {
    const ctx = context({ voorkeuren: { vermijd: "", perDag: { "2": { maxMinuten: 20 } } } });
    const v = voorstel("plan volgende week", ctx);
    const wo = v.stappen.find((s) => s.soort === "erbij" && s.datum === "2026-11-25");
    if (wo && wo.soort === "erbij") {
      const k = [...EIGEN, ...CATALOGUS].find((x) => x.id === wo.recipeId)!;
      expect(k.minuten).toBeLessThanOrEqual(20);
    }
  });

  it('"wat kan ik maken met kip en paprika": recepten met beide, met "Plan dit"', () => {
    const v = voorstel("wat kan ik maken met kip en paprika");
    expect(v.ideeen?.map((i) => i.id)).toEqual(["kip"]);
    expect(v.plannen?.datum).toBe("2026-11-17");
  });

  it('"wat kan ik maken met wat ik in huis heb": gebruikt de voorraad', () => {
    const v = voorstel("wat kan ik maken met wat ik in huis heb");
    expect(v.ideeen?.map((i) => i.id)).toContain("omelet");
  });

  it("zoeken in alle bronnen, met label 'Nieuw voor jou'", () => {
    const v = voorstel("zoek een recept met tomaten");
    expect(v.ideeen?.[0]).toMatchObject({
      id: "start-1",
      label: "Nieuw voor jou",
      catalogus: true,
    });
  });

  it("plan-recept: veilig → voorstel met stap en kopie; onveilig (noten, Lotte) → geblokkeerd", () => {
    const ok = maakActieVoorstel(
      { soort: "plan-recept", receptId: "start-1", datum: "2026-11-17" },
      context(),
    );
    expect(ok.stappen).toHaveLength(1);
    expect(ok.kopieer?.map((k) => k.id)).toEqual(["start-1"]);
    const nee = maakActieVoorstel(
      { soort: "plan-recept", receptId: "pesto", datum: "2026-11-17" },
      context(),
    );
    expect(nee.geblokkeerd).toBe(true);
    expect(nee.stappen).toEqual([]);
  });

  it("goedkoper alternatief: alleen goedkopere en veilige gerechten", () => {
    const v = voorstel("is er een goedkoper alternatief voor stoofvlees");
    expect(v.ideeen?.length).toBeGreaterThan(0);
    expect(v.ideeen?.map((i) => i.id)).not.toContain("pesto");
  });
});

describe("lijst en voorkeuren", () => {
  it("zet melk op de lijst: één stap, met allergiewaarschuwing waar nodig", () => {
    const v = voorstel(
      "zet pindakaas en melk op de lijst",
      context({}, { allergieen: ["pindas"] }),
    );
    expect(v.stappen).toEqual([
      { soort: "lijst-item", actie: "erbij", producten: ["pindakaas", "melk"] },
    ]);
    expect(v.waarschuwingen.join(" ")).toMatch(/jouw allergie/);
  });

  it("we eten geen koriander → voorstel om te onthouden (pas na Doe maar)", () => {
    const v = voorstel(
      "we eten geen koriander",
      context({ voorkeuren: { vermijd: "spruitjes", perDag: {} } }),
    );
    expect(v.voorkeur).toEqual({
      vermijd: "spruitjes, koriander",
      regels: ["Liever geen koriander"],
    });
    expect(kanUitvoeren(v)).toBe(true);
  });

  it("al bekend → niets te doen", () => {
    const v = voorstel(
      "we eten geen koriander",
      context({ voorkeuren: { vermijd: "koriander", perDag: {} } }),
    );
    expect(v.voorkeur).toBeUndefined();
    expect(v.leeg).toMatch(/al/);
  });

  it("op woensdag weinig tijd → weekdaggewoonte", () => {
    const v = voorstel("op woensdag hebben we weinig tijd");
    expect(v.voorkeur?.perDag).toEqual({ weekdag: 2, maxMinuten: 30 });
  });

  it("allergie uit een gesprek wordt nooit bewaard: doorverwijzing", () => {
    const v = voorstel("ik ben allergisch voor selder");
    expect(v.voorkeur).toBeUndefined();
    expect(v.link?.naar).toBe("/mijn-voeding");
  });

  it("dit was te pittig → voorstel 'minder pikant'", () => {
    const v = voorstel("dit was te pittig", context(), {
      id: "kip",
      title: "Kip met paprika en rijst",
    });
    expect(v.voorkeur?.vermijd).toMatch(/chili/);
  });
});

// ---------------------------------------------------------------- taalmodel

describe("taalmodel: uitvoer lezen en omzetten", () => {
  it("leest JSON (ook in een codeblok); onbekende intent of rommel = null", () => {
    expect(leesAiUitkomst('```json\n{"intent":"goedkoper"}\n```')).toEqual({ intent: "goedkoper" });
    expect(leesAiUitkomst('{"intent":"verwijder-alles"}')).toBeNull();
    expect(leesAiUitkomst("ik weet het niet")).toBeNull();
    expect(leesAiUitkomst('{"intent":"vervang","minuten":9999}')).toBeNull();
  });

  it("zet om naar dezelfde opdrachten; recepten alleen op naam uit je eigen lijst", () => {
    const ctx = vctx(context());
    expect(naarOpdracht({ intent: "vervang", dag: "woensdag" }, ctx)).toEqual({
      opdracht: { soort: "vervang", datum: "2026-11-18" },
    });
    expect(
      naarOpdracht({ intent: "plan-recept", recept: "Iets dat niet bestaat" }, ctx),
    ).toBeNull();
    expect(
      naarOpdracht(
        {
          intent: "recept-aanpassen",
          recept: "pasta met pesto",
          personen: 6,
          zonder: ["noten", "ui"],
        },
        ctx,
      ),
    ).toEqual({
      opdracht: {
        soort: "recept-aanpassen",
        zoek: "Pasta met pesto",
        receptId: "pesto",
        personen: 6,
        zonder: ["noten"],
        weglaten: ["ui"],
        vegetarisch: false,
      },
    });
    expect(naarOpdracht({ intent: "voorkeur-vermijd", ingredienten: ["noten"] }, ctx)).toEqual({
      opdracht: { soort: "allergie-melding" },
    });
    expect(naarOpdracht({ intent: "onbekend" }, ctx)).toBeNull();
  });

  it("antwoordtekst: allergeen of dieet = niet tonen; geen veiligheidsbeloftes, geen links", () => {
    expect(filterAntwoord("Strooi er wat hazelnoten over.", { allergieen: ["noten"] })).toEqual({
      tekst: GEBLOKKEERD_ANTWOORD,
      geblokkeerd: true,
    });
    expect(filterAntwoord("Voeg spekblokjes toe.", { dieet: "vegetarisch" }).geblokkeerd).toBe(
      true,
    );
    const f = filterAntwoord(
      "Laat de rijst 20 minuten weken. Dit is veilig voor je allergie. Zie https://x.y/z",
      {},
    );
    expect(f.tekst).toBe("Laat de rijst 20 minuten weken.");
  });
});

describe("taalmodel: aanbieders en kostenrem", () => {
  const ENV = {
    FOODLO_AI_STAGING_URL: "https://ai.staging.voorbeeld.be/v1/chat/completions",
    FOODLO_AI_STAGING_KEY: "nep-sleutel-voor-test",
    FOODLO_AI_STAGING_MODEL: "klein-model",
  };

  it("staging-configuratie: alleen volledig en https; standaarden en grenzen", () => {
    expect(stagingConfig({})).toBeNull();
    expect(
      stagingConfig({ ...ENV, FOODLO_AI_STAGING_URL: "http://ai.voorbeeld.be/v1" }),
    ).toBeNull();
    expect(stagingConfig(ENV)).toMatchObject({ dagbudgetEur: 2, perGebruiker: 20 });
    expect(stagingConfig({ ...ENV, FOODLO_AI_STAGING_DAGBUDGET_EUR: "500" })?.dagbudgetEur).toBe(
      50,
    );
  });

  it("kiesProvider: AI uit > demo (test) > staging > Lovable alleen met schakelaar > niets", () => {
    const lovable = (): TaalModelProvider => new TestTaalModel();
    expect(kiesProvider({ env: ENV, demo: true, aiUit: true })).toEqual({
      provider: null,
      reden: "uit",
    });
    expect(kiesProvider({ env: {}, demo: true, aiUit: false })).toMatchObject({ omgeving: "test" });
    expect(kiesProvider({ env: ENV, demo: false, aiUit: false })).toMatchObject({
      omgeving: "staging",
    });
    expect(
      kiesProvider({ env: { LOVABLE_API_KEY: "x" }, demo: false, aiUit: false, lovable }),
    ).toEqual({
      provider: null,
      reden: "niet-ingesteld",
    });
    expect(
      kiesProvider({
        env: { LOVABLE_API_KEY: "x", FOODLO_AI_ASSISTENT_LOVABLE: "aan" },
        demo: false,
        aiUit: false,
        lovable,
      }),
    ).toMatchObject({ omgeving: "productie" });
  });

  it("StagingProvider (nagebootste API): bearer, klein antwoord, tokens; fout zonder inhoud", async () => {
    const haal = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        model: string;
        temperature: number;
        messages: { content: string }[];
      };
      expect(body.model).toBe("klein-model");
      expect(body.temperature).toBe(0);
      expect(body.messages[1]!.content).toContain("Vraag: verras me");
      expect((init.headers as Record<string, string>)["Authorization"]).toBe(
        "Bearer nep-sleutel-voor-test",
      );
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"intent":"goedkoper"}' } }],
          usage: { prompt_tokens: 300, completion_tokens: 12 },
        }),
      );
    });
    const p = new StagingProvider(stagingConfig(ENV)!, haal);
    const uit = await p.interpreteer({ zin: "verras me", scherm: "week", recept: null });
    expect(uit).toEqual({ tekst: '{"intent":"goedkoper"}', tokensIn: 300, tokensUit: 12 });
    expect(schatKostEur(uit, stagingConfig(ENV)!)).toBeCloseTo(0.000348, 6);
    const kapot = new StagingProvider(
      stagingConfig(ENV)!,
      async () => new Response("geheime fouttekst", { status: 500 }),
    );
    await expect(kapot.interpreteer({ zin: "x", scherm: "week", recept: null })).rejects.toThrow(
      "staging-fout 500",
    );
  });

  it("DagBudget: stopt boven het budget, nieuwe dag = opnieuw", () => {
    let nu = new Date("2026-11-16T10:00:00Z");
    const b = new DagBudget(0.01, () => nu);
    expect(b.mag()).toBe(true);
    b.tel(0.006);
    b.tel(0.006);
    expect(b.mag()).toBe(false);
    nu = new Date("2026-11-17T10:00:00Z");
    expect(b.mag()).toBe(true);
    expect(new DagBudget(0).mag()).toBe(false);
  });
});

describe("herkennen met hulp: regels eerst, veiligheid na het model", () => {
  const ctx = context({}, { allergieen: ["noten"] });
  const vc = { ...vctx(ctx), regels: { allergieen: ["noten"] } };

  it("regels eerst: geen modeloproep als de regels het kennen", async () => {
    const vraag = vi.fn();
    const u = await herkenMetHulp("wat eten we vandaag", vc, {
      taalmodel: { vraag },
      resterend: 20,
      scherm: "week",
    });
    expect(u.bron).toBe("regels");
    expect(vraag).not.toHaveBeenCalled();
  });

  it("TestTaalModel stelt een recept met noten voor → de veiligheidscontrole blokkeert het", async () => {
    const klant = klantVan(new TestTaalModel({ onveilig: true }));
    const u = await herkenMetHulp("doe eens iets verrassends", vc, {
      taalmodel: klant,
      resterend: 20,
      scherm: "week",
    });
    expect(u.bron).toBe("test");
    expect(u.teldMee).toBe(true);
    if (!u.herkenning.ok || isControle(u.herkenning)) throw new Error("verwacht een opdracht");
    expect(u.herkenning.opdracht).toEqual({
      soort: "plan-recept",
      receptId: "pesto",
      datum: "2026-11-17",
    });
    const v = maakActieVoorstel(u.herkenning.opdracht as Opdracht, ctx);
    expect(v.geblokkeerd).toBe(true);
    expect(kanUitvoeren(v)).toBe(false);
    // Ook een nagemaakt voorstel met die stap wordt bij "Doe maar" tegengehouden.
    const nagemaakt: Voorstel = {
      ...v,
      leeg: undefined,
      stappen: [
        {
          soort: "erbij",
          datum: "2026-11-17",
          moment: "avondeten",
          recipeId: "pesto",
          personen: 3,
        },
      ],
    };
    expect(onveiligInVoorstel(nagemaakt, ctx)).toEqual(["Pasta met pesto"]);
  });

  it("het model ziet geen namen en geen allergie (opgeschoonde zin)", async () => {
    const gezien: string[] = [];
    const klant: TaalModelKlant = {
      vraag: async (i) => {
        gezien.push(i.zin);
        return { bron: "geen", reden: "niet-ingesteld" };
      },
    };
    await herkenMetHulp("Lotte heeft notenallergie, verras Gust", vc, {
      taalmodel: klant,
      resterend: 20,
      scherm: "week",
    });
    // (deze zin is een allergiemelding: de regels vangen hem al op, het model wordt niet gevraagd)
    await herkenMetHulp("verras Gust met iets lekkers zonder gluten", vc, {
      taalmodel: klant,
      resterend: 20,
      scherm: "week",
    });
    for (const z of gezien) {
      expect(z).not.toMatch(/Gust|Lotte/);
      expect(z).not.toMatch(/gluten|noten/i);
    }
  });

  it("antwoord van het model met een allergeen wordt niet getoond", async () => {
    const klant: TaalModelKlant = {
      vraag: async () => ({
        bron: "test",
        omgeving: "test",
        uitkomst: { intent: "antwoord", antwoord: "Werk af met geroosterde walnoten." },
      }),
    };
    const u = await herkenMetHulp("waarom wordt mijn saus bitter", vc, {
      taalmodel: klant,
      resterend: 20,
      scherm: "recept",
    });
    expect(u.herkenning).toEqual({
      ok: true,
      opdracht: { soort: "kookvraag", antwoord: GEBLOKKEERD_ANTWOORD },
    });
  });

  it("limiet bereikt: geen modeloproep, uitleg; de regels blijven werken", async () => {
    const vraag = vi.fn();
    const op = await herkenMetHulp("verras me", vc, {
      taalmodel: { vraag },
      resterend: 0,
      scherm: "week",
    });
    expect(op.herkenning.ok).toBe(false);
    if (!op.herkenning.ok)
      expect(op.herkenning.reden).toMatch(/voor vandaag op; de vaste vragen werken wel/);
    const regels = await herkenMetHulp("plan volgende week goedkoop", vc, {
      taalmodel: { vraag },
      resterend: 0,
      scherm: "week",
    });
    expect(regels.herkenning.ok).toBe(true);
    expect(vraag).not.toHaveBeenCalled();
  });

  it("geen aanbieder (geen sleutel): niet meetellen, eerlijk 'niet begrepen'", async () => {
    const klant: TaalModelKlant = {
      vraag: async () => ({ bron: "geen", reden: "niet-ingesteld" }),
    };
    const u = await herkenMetHulp("verras me", vc, {
      taalmodel: klant,
      resterend: 20,
      scherm: "week",
    });
    expect(u).toMatchObject({ bron: "regels", teldMee: false, herkenning: { ok: false } });
  });
});
