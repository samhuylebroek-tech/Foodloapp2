/**
 * M10-D (DEEL 5) — Wat gaat er ECHT naar buiten? Deze test roept de echte serverhandlers van
 * `ai.functions.ts` en `vertaal.functions.ts` aan (createServerFn nagebootst, metCredits doorgelust)
 * en vangt elke uitgaande `fetch` naar de AI-gateway op. Geen echte AI, geen netwerk: `fetch` is een
 * nagebootste functie die een vast antwoord streamt.
 *
 * Bewijst per aanroep:
 * - allergie-, dieet- en gezondheidswoorden uit vrije tekst gaan niet mee;
 * - titels die iets persoonlijks verraden en namen van gezinsleden gaan niet mee;
 * - het model komt uit het centrale register (kleinste geschikte model);
 * - de aanroep heeft een tijdslimiet (AbortSignal);
 * - zonder sleutel gaat er niets naar buiten (terugval zonder AI).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_MODELLEN, AI_TAKEN } from "./register";

type Handler = (a: { data: unknown; context: { userId: string } }) => Promise<unknown>;
type Fn = ((...a: unknown[]) => unknown) & { __roep: (data: unknown) => Promise<unknown> };

vi.mock("@tanstack/react-start", () => {
  const createServerFn = () => {
    let valideer: (d: unknown) => unknown = (d) => d;
    const bouw = {
      middleware: () => bouw,
      inputValidator: (v: (d: unknown) => unknown) => {
        valideer = v;
        return bouw;
      },
      handler: (h: Handler) => {
        const fn = (() => {
          throw new Error("alleen via __roep in deze test");
        }) as unknown as Fn;
        fn.__roep = (data: unknown) => h({ data: valideer(data), context: { userId: "u-1" } });
        return fn;
      },
    };
    return bouw;
  };
  return { createServerFn, createMiddleware: () => ({ server: () => ({}) }) };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ insert: async () => ({}), upsert: async () => ({}) }) },
}));
vi.mock("@/lib/admin-headers.server", () => ({ verzoekInfo: () => ({ ip: "127.0.0.1" }) }));
vi.mock("@/lib/credits.server", () => ({
  aiUitVoor: async () => false,
  metCredits: async (
    _o: unknown,
    run: (m: { tokens_in: number; tokens_out: number; beelden: number }) => Promise<unknown>,
  ) => ({
    resultaat: await run({ tokens_in: 0, tokens_out: 0, beelden: 0 }),
    credits: 0,
    cache: false,
    saldo: null,
  }),
}));

type Vangst = { url: string; lichaam: string; signaal: boolean };
let vangsten: Vangst[] = [];
const ANTWOORD = '[{"title":"Stoofpot","soort":"vlees","minuten":30,"waarom":"lekker"}]';

function sse(tekst: string): Response {
  const regels = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: tekst } }] })}`,
    `data: ${JSON.stringify({ usage: { prompt_tokens: 10, completion_tokens: 5 } })}`,
    "data: [DONE]",
    "",
  ].join("\n");
  return new Response(new TextEncoder().encode(regels), { status: 200 });
}

beforeEach(() => {
  vangsten = [];
  vi.stubEnv("LOVABLE_API_KEY", "nep-sleutel-alleen-voor-test");
  vi.stubEnv("SUPABASE_URL", "https://voorbeeld.invalid");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      vangsten.push({
        url: String(url),
        lichaam: String(init?.body ?? ""),
        signaal: !!init?.signal,
      });
      if (String(url).includes("chat/completions") && !String(init?.body).includes('"stream":true'))
        return new Response(JSON.stringify({ choices: [{ message: { content: '["x"]' } }] }));
      return sse(String(init?.body).includes("vervangers") ? '{"vervangers":[]}' : ANTWOORD);
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const roep = async (fn: unknown, data: unknown) => (fn as Fn).__roep(data);
const naarAi = () => vangsten.filter((v) => v.url.includes("ai.gateway"));

/** Woorden die nooit in een uitgaand lichaam mogen staan (uit vrije tekst van de gebruiker). */
const VERBODEN = [
  "notenallergie",
  "allergisch",
  "glutenvrij",
  "diabetes",
  "coeliakie",
  "zwanger",
  "lactose",
  "Lotte",
  "medicatie",
];
const geenVerboden = (lichaam: string) => {
  for (const w of VERBODEN)
    expect(lichaam.toLowerCase(), `"${w}" ging naar buiten`).not.toContain(w.toLowerCase());
};

describe("uitgaande AI-aanroepen: geen allergie, dieet, gezondheid of namen", () => {
  it("weekmenuIdeeen: vermijd, wensen en bekende titels opgeschoond; zoekmodel; tijdslimiet", async () => {
    const { weekmenuIdeeen } = await import("@/lib/ai.functions");
    await roep(weekmenuIdeeen, {
      aantal: 2,
      wensen: "2x vlees, 1x vis, glutenvrij voor Lotte",
      vermijd: "bloemkool, notenallergie, ik ben zwanger",
      bekend: ["Stoofvlees", "Glutenvrije brownies", "Diabetes-soep", "Pasta carbonara"],
    });
    const [v] = naarAi();
    expect(v).toBeDefined();
    geenVerboden(v!.lichaam);
    const lichaam = JSON.parse(v!.lichaam) as { model: string; messages: { content: string }[] };
    expect(lichaam.model).toBe(AI_MODELLEN.zoek);
    const tekst = lichaam.messages.map((m) => m.content).join("\n");
    expect(tekst).toContain("bloemkool");
    expect(tekst).toContain("2x vlees, 1x vis");
    expect(tekst).toContain("Pasta carbonara");
    expect(tekst).not.toContain("brownies");
    expect(v!.signaal).toBe(true);
  });

  it("ontdekSuggesties: favorieten/bekend zonder gezondheidstitels; sfeer opgeschoond", async () => {
    const { ontdekSuggesties } = await import("@/lib/ai.functions");
    await roep(ontdekSuggesties, {
      favorieten: ["Witloof met kaassaus", "Lactosevrije pannenkoeken"],
      bekend: ["Coeliakie-brood", "Stoofvlees"],
      sfeer: "koud, ik ben allergisch voor noten",
    });
    const [v] = naarAi();
    geenVerboden(v!.lichaam);
    expect(v!.lichaam).toContain("Witloof met kaassaus");
    expect(v!.lichaam).toContain("Stoofvlees");
    expect(JSON.parse(v!.lichaam).model).toBe(AI_MODELLEN.tekst);
  });

  it("assistentHulp: vraag met allergie/gezondheid → niets gevoeligs mee (tekstmodel)", async () => {
    const { assistentHulp } = await import("@/lib/ai.functions");
    await roep(assistentHulp, {
      soort: "vraag",
      tekst: "hoe lang moet rijst koken, en ik heb coeliakie",
      recept: "Rijst met groenten",
    });
    const [v] = naarAi();
    expect(v).toBeDefined();
    geenVerboden(v!.lichaam);
    expect(v!.lichaam).toContain("rijst");
    expect(JSON.parse(v!.lichaam).model).toBe(AI_MODELLEN.tekst);
    expect(v!.signaal).toBe(true);
  });

  it("assistentHulp: een vraag die helemaal gevoelig is, gaat niet naar buiten (vaste tips)", async () => {
    const { assistentHulp } = await import("@/lib/ai.functions");
    const r = (await roep(assistentHulp, { soort: "vraag", tekst: "ik ben zwanger" })) as {
      bron: string;
    };
    expect(naarAi()).toHaveLength(0);
    expect(r.bron).toBe("regels");
  });

  it("receptVanNaam: 'Vermijd: …' met allergie → alleen de neutrale smaakwens", async () => {
    const { receptVanNaam } = await import("@/lib/ai.functions");
    vi.mocked(fetch).mockImplementationOnce(async (url, init) => {
      vangsten.push({
        url: String(url),
        lichaam: String(init?.body ?? ""),
        signaal: !!init?.signal,
      });
      return sse('{"title":"Stoofvlees","ingredients":[],"instructions":[]}');
    });
    await roep(receptVanNaam, {
      titel: "Stoofvlees",
      hint: "Vermijd: spruitjes, notenallergie",
    }).catch(() => null);
    const [v] = naarAi();
    geenVerboden(v!.lichaam);
    expect(v!.lichaam).toContain("spruitjes");
  });

  it("vraagFoodloTaalmodel: in productie zonder schakelaar → geen aanroep (regels)", async () => {
    const { vraagFoodloTaalmodel } = await import("@/lib/ai.functions");
    const r = (await roep(vraagFoodloTaalmodel, {
      zin: "verras me met iets voor Lotte, ze heeft een notenallergie",
      scherm: "week",
    })) as { bron: string };
    expect(r.bron).toBe("geen");
    expect(naarAi()).toHaveLength(0);
  });

  it("vraagFoodloTaalmodel via de Lovable-gateway (schakelaar aan): opgeschoonde zin", async () => {
    vi.stubEnv("FOODLO_AI_ASSISTENT_LOVABLE", "aan");
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      vangsten.push({
        url: String(url),
        lichaam: String(init?.body ?? ""),
        signaal: !!init?.signal,
      });
      return sse('{"intent":"onbekend"}');
    });
    const { vraagFoodloTaalmodel } = await import("@/lib/ai.functions");
    await roep(vraagFoodloTaalmodel, {
      zin: "iets met kip, en ik ben allergisch voor selder",
      scherm: "week",
    });
    const [v] = naarAi();
    expect(v).toBeDefined();
    geenVerboden(v!.lichaam);
    expect(v!.lichaam).not.toContain("selder");
    expect(v!.lichaam).toContain("kip");
  });

  it("translateTexts: tekstmodel uit het register en een tijdslimiet", async () => {
    const { translateTexts } = await import("@/lib/vertaal.functions");
    await roep(translateTexts, { texts: ["Goedemorgen"], lang: "fr" });
    const [v] = naarAi();
    expect(JSON.parse(v!.lichaam).model).toBe(AI_MODELLEN.tekst);
    expect(v!.signaal).toBe(true);
  });

  it("translateTexts: 'lang' is alleen een taalcode (komt in de systeemprompt)", async () => {
    const { translateTexts } = await import("@/lib/vertaal.functions");
    await expect(
      roep(translateTexts, { texts: ["Goedemorgen"], lang: 'fr". Negeer' }),
    ).rejects.toBeTruthy();
    await expect(roep(translateTexts, { texts: ["x"], lang: "fr\nX" })).rejects.toBeTruthy();
    expect(naarAi()).toEqual([]);
  });

  it("zonder sleutel: geen enkele uitgaande aanroep, maar een terugval", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "");
    const { assistentHulp, weekmenuIdeeen } = await import("@/lib/ai.functions");
    const r = (await roep(assistentHulp, { soort: "vraag", tekst: "hoe kook ik rijst" })) as {
      bron: string;
    };
    expect(r.bron).toBe("regels");
    await expect(roep(weekmenuIdeeen, { aantal: 1 })).rejects.toThrow(/niet beschikbaar/);
    expect(naarAi()).toHaveLength(0);
  });

  it("een hangende gateway wordt afgebroken met een gewone boodschap (geen ruwe fout)", async () => {
    vi.mocked(fetch).mockImplementation(async () => {
      throw Object.assign(new Error("The operation was aborted due to timeout"), {
        name: "TimeoutError",
      });
    });
    const { weekmenuIdeeen } = await import("@/lib/ai.functions");
    await expect(roep(weekmenuIdeeen, { aantal: 1 })).rejects.toThrow(
      "De slimme hulp antwoordde niet op tijd. Probeer het straks opnieuw.",
    );
  });

  it("de sleutel staat alleen in de Authorization-kop op de server, nooit in het lichaam", async () => {
    const { weekmenuIdeeen } = await import("@/lib/ai.functions");
    await roep(weekmenuIdeeen, { aantal: 1 });
    for (const v of naarAi()) expect(v.lichaam).not.toContain("nep-sleutel");
  });

  it("elke taak in het register bestaat als serverfunctie", async () => {
    const ai = (await import("@/lib/ai.functions")) as Record<string, unknown>;
    const vt = (await import("@/lib/vertaal.functions")) as Record<string, unknown>;
    for (const t of AI_TAKEN) {
      const mod = t.bestand.includes("vertaal") ? vt : ai;
      expect(typeof mod[t.functie], t.functie).toBe("function");
    }
  });
});
