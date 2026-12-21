/**
 * M3 — Taalmodel-adapter voor "Vraag Foodlo".
 *
 * Een taalmodel mag alleen twee dingen: (1) vrije tekst die de vaste regels niet herkennen omzetten
 * naar dezelfde gestructureerde opdracht (JSON met een vaste woordenlijst), en (2) een kort
 * kookantwoord formuleren. Het voert nooit iets uit, kent geen id's, geen namen, geen allergieën en
 * geen dieet: het krijgt alleen de opgeschoonde zin (`voorAI` + namen weg, zie herkenner.ts).
 *
 * Na de uitvoer controleert Foodlo alles opnieuw, deterministisch:
 *   - een receptnaam wordt opgezocht in je eigen lijst (`vindRecept`), het model kiest geen id;
 *   - elke opdracht gaat door hetzelfde voorstel (acties.ts) met de harde filters (allergie, dieet,
 *     mee-eters) en "Doe maar";
 *   - een antwoordtekst die een allergeen of iets buiten je dieet noemt, wordt niet getoond.
 *
 * Drie aanbieders, zelfde vorm:
 *   - `lovable`: de bestaande Lovable-gateway (productie). Staat voor deze functie standaard UIT;
 *     aan met FOODLO_AI_ASSISTENT_LOVABLE=aan (akkoord eigenaar nodig: kost).
 *   - `staging`: een OpenAI-compatibele chat-API via configuratie (FOODLO_AI_STAGING_*), met
 *     eigen daglimiet in euro. Sleutel alleen uit de omgeving, nooit in code.
 *   - `test`: TestTaalModel, vaste antwoorden, in de app gelabeld "Testmodus, geen echte AI".
 */
import { z } from "zod";
import { allergenenIn } from "@/lib/allergenen";
import type { Dieet } from "@/lib/kennismaking";
import { pastBijDieet } from "@/lib/veiligheid";
import { normaliseerTekst } from "@/lib/zoeken";
import { allergeenVanWoord, splitsProducten, type VraagContext } from "./intentie";
import { dagenIn, plusDagen, vindRecept, type Opdracht } from "./opdrachten";

// ---------------------------------------------------------------- uitvoer van het model

export const AI_INTENTS = [
  "goedkoper",
  "vervang",
  "weinig-tijd",
  "niet-thuis",
  "verplaats",
  "wat-eten",
  "wat-met",
  "restjes",
  "recept-aanpassen",
  "zoek-recept",
  "idee-dag",
  "week-maken",
  "lijst-erbij",
  "lijst-eraf",
  "plan-recept",
  "voorkeur-vermijd",
  "antwoord",
  "onbekend",
] as const;

const kort = (max: number) => z.string().trim().max(max);

export const AiUitkomstSchema = z.object({
  intent: z.enum(AI_INTENTS),
  dag: kort(20).optional(),
  naarDag: kort(20).optional(),
  minuten: z.number().int().min(5).max(240).optional(),
  personen: z.number().int().min(1).max(50).optional(),
  /** Een receptnaam (nooit een id): Foodlo zoekt die zelf op. */
  recept: kort(80).optional(),
  ingredienten: z.array(kort(40)).max(8).optional(),
  zonder: z.array(kort(30)).max(6).optional(),
  vegetarisch: z.boolean().optional(),
  zoek: kort(80).optional(),
  goedkoop: z.boolean().optional(),
  snel: z.boolean().optional(),
  volgendeWeek: z.boolean().optional(),
  antwoord: kort(600).optional(),
});

export type AiUitkomst = z.infer<typeof AiUitkomstSchema>;

/** Ruwe modeltekst → gecontroleerde uitkomst, of null (onleesbaar of buiten de woordenlijst). */
export function leesAiUitkomst(ruw: string): AiUitkomst | null {
  const schoon = ruw
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  const start = schoon.indexOf("{");
  const eind = schoon.lastIndexOf("}");
  if (start < 0 || eind <= start) return null;
  try {
    const r = AiUitkomstSchema.safeParse(JSON.parse(schoon.slice(start, eind + 1)));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

function dagUit(woord: string | undefined, vandaag: string): string | null {
  if (!woord) return null;
  const w = normaliseerTekst(woord).split(" ");
  return dagenIn(w, vandaag)[0]?.datum ?? null;
}

/**
 * Uitkomst van het model → dezelfde opdracht als de vaste regels. Recepten op naam via je eigen
 * lijst; onbekend of onvolledig = null (dan "niet begrepen").
 */
export function naarOpdracht(
  u: AiUitkomst,
  ctx: VraagContext,
): { opdracht: Opdracht } | { antwoord: string } | null {
  const dag = dagUit(u.dag, ctx.vandaag);
  const bron = ctx.alleRecepten ?? ctx.recepten ?? [];
  const recept = u.recept ? vindRecept(u.recept, bron) : null;
  const ok = (opdracht: Opdracht) => ({ opdracht });
  switch (u.intent) {
    case "goedkoper":
      return ok({ soort: "goedkoper" });
    case "vervang":
      return dag ? ok({ soort: "vervang", datum: dag }) : null;
    case "weinig-tijd":
      return dag ? ok({ soort: "weinig-tijd", datum: dag, minuten: u.minuten ?? 30 }) : null;
    case "niet-thuis":
      return dag ? ok({ soort: "niet-thuis", datum: dag }) : null;
    case "verplaats": {
      const naar = dagUit(u.naarDag, ctx.vandaag);
      return dag && naar && dag !== naar ? ok({ soort: "verplaats", van: dag, naar }) : null;
    }
    case "wat-eten":
      return ok({ soort: "wat-eten", datum: dag ?? ctx.vandaag });
    case "wat-met": {
      const delen = (u.ingredienten ?? []).flatMap((x) => splitsProducten(normaliseerTekst(x)));
      return delen.length ? ok({ soort: "wat-met", ingredient: delen.join(" en ") }) : null;
    }
    case "restjes":
      return ok({ soort: "restjes" });
    case "recept-aanpassen": {
      const id = recept?.id ?? ctx.recept?.id ?? ctx.onderwerp?.receptId;
      if (!id) return null;
      const zonder: string[] = [];
      const weglaten: string[] = [];
      for (const z of u.zonder ?? []) {
        const n = normaliseerTekst(z);
        if (!n) continue;
        const a = allergeenVanWoord(n);
        if (a) zonder.push(a);
        else weglaten.push(n);
      }
      if (!u.personen && !zonder.length && !weglaten.length && !u.vegetarisch) return null;
      return ok({
        soort: "recept-aanpassen",
        zoek: recept?.title ?? ctx.recept?.title ?? "",
        receptId: id,
        ...(u.personen ? { personen: u.personen } : {}),
        zonder: [...new Set(zonder)],
        weglaten: [...new Set(weglaten)],
        vegetarisch: !!u.vegetarisch,
      });
    }
    case "zoek-recept":
      return ok({
        soort: "zoek-recept",
        zoek: normaliseerTekst(u.zoek ?? ""),
        ...(u.snel ? { snel: true } : {}),
        ...(u.goedkoop ? { goedkoop: true } : {}),
        ...(u.vegetarisch ? { vega: true } : {}),
      });
    case "idee-dag":
      return ok({ soort: "idee-dag", datum: dag ?? ctx.vandaag });
    case "week-maken": {
      const wd = (new Date(`${ctx.vandaag}T12:00:00`).getDay() + 6) % 7;
      const van = u.volgendeWeek ? plusDagen(ctx.vandaag, 7 - wd) : ctx.vandaag;
      const tot = u.volgendeWeek ? plusDagen(van, 6) : plusDagen(ctx.vandaag, 6 - wd);
      return ok({ soort: "week-maken", van, tot, goedkoop: !!u.goedkoop, snel: !!u.snel });
    }
    case "lijst-erbij":
    case "lijst-eraf": {
      const producten = (u.ingredienten ?? []).flatMap((x) => splitsProducten(normaliseerTekst(x)));
      return producten.length
        ? ok({
            soort: "lijst-item",
            actie: u.intent === "lijst-erbij" ? "erbij" : "eraf",
            producten,
          })
        : null;
    }
    case "plan-recept":
      return recept
        ? ok({ soort: "plan-recept", receptId: recept.id, datum: dag ?? ctx.vandaag })
        : null;
    case "voorkeur-vermijd": {
      const woorden = (u.ingredienten ?? []).flatMap((x) => splitsProducten(normaliseerTekst(x)));
      if (!woorden.length) return null;
      // Gezondheid nooit als vrije voorkeur (ook niet als het model het zo noemt).
      if (woorden.some((x) => allergeenVanWoord(x) || /^(?:vlees|vis)$/.test(x)))
        return ok({ soort: "allergie-melding" });
      return ok({ soort: "voorkeur", wijziging: { soort: "vermijd", woorden } });
    }
    case "antwoord":
      return u.antwoord ? { antwoord: u.antwoord } : null;
    case "onbekend":
      return null;
  }
}

// ---------------------------------------------------------------- veiligheid na het model

export const GEBLOKKEERD_ANTWOORD =
  "Het slimme antwoord noemde iets dat niet past bij je allergieën of dieet. Foodlo toont het daarom niet. Kijk bij Mijn allergieën of vraag het anders.";

/**
 * Een antwoordtekst van het model nakijken: geen links, geen beloftes over veiligheid, geen
 * allergeen of iets buiten je dieet. Deterministisch, op het toestel.
 */
export function filterAntwoord(
  tekst: string,
  regels: { allergieen?: readonly string[] | undefined; dieet?: Dieet | null | undefined },
): { tekst: string; geblokkeerd: boolean } {
  let t = tekst
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
  // Een model mag nooit zeggen dat iets veilig is voor een allergie.
  t = t
    .split(/(?<=[.!?])\s+/)
    .filter((zin) => zin.trim().split(/\s+/).length >= 2)
    .filter(
      (zin) =>
        !/\b(?:allergievrij|veilig voor (?:je|jouw|uw|iedereen)|geen risico|zonder risico|garantie)\b/i.test(
          zin,
        ),
    )
    .join(" ");
  const woorden = normaliseerTekst(t).split(" ");
  const allergieen = [...(regels.allergieen ?? [])];
  if (allergieen.length && allergenenIn(woorden, allergieen).length)
    return { tekst: GEBLOKKEERD_ANTWOORD, geblokkeerd: true };
  if (regels.dieet && !pastBijDieet({ title: t, ingredienten: woorden }, regels.dieet))
    return { tekst: GEBLOKKEERD_ANTWOORD, geblokkeerd: true };
  if (!t) return { tekst: GEBLOKKEERD_ANTWOORD, geblokkeerd: true };
  return { tekst: t, geblokkeerd: false };
}

/**
 * M10-D (BUG-274): een antwoord van de kookhulp nakijken voor iedereen die meeëet. Eén treffer bij
 * één eter (allergie of buiten dieet) = het antwoord wordt niet getoond. Zonder eters gelden alleen
 * de vaste regels (geen links, geen veiligheidsbeloftes).
 */
export function filterAntwoordVoorEters(
  tekst: string,
  eters: readonly { allergieen: readonly string[]; dieet?: Dieet | null | undefined }[],
): { tekst: string; geblokkeerd: boolean } {
  let uit = filterAntwoord(tekst, {});
  if (uit.geblokkeerd) return uit;
  for (const e of eters) {
    const r = filterAntwoord(tekst, { allergieen: e.allergieen, dieet: e.dieet ?? null });
    if (r.geblokkeerd) return r;
    uit = r;
  }
  return uit;
}

// ---------------------------------------------------------------- aanbieders

export type TaalInvoer = {
  /** Opgeschoonde zin (geen allergie, dieet, gezondheid of namen). */
  zin: string;
  /** Waar de vraag gesteld werd ("recept", "week" …). */
  scherm: string;
  /** Titel van het recept op het scherm (opgeschoond), of null. */
  recept: string | null;
};

export type TaalUitvoer = { tekst: string; tokensIn: number; tokensUit: number };

export interface TaalModelProvider {
  readonly naam: "lovable" | "staging" | "test";
  readonly model: string;
  interpreteer(invoer: TaalInvoer): Promise<TaalUitvoer>;
}

export const SYSTEEM_PROMPT = [
  "Je bent de taalherkenning van Foodlo, een Belgische kookapp. Zet de vraag van de gebruiker om naar",
  "precies één JSON-object en niets anders. Velden: intent (verplicht, één van:",
  `${AI_INTENTS.join(", ")}), dag (vandaag, morgen of een weekdag), naarDag, minuten, personen,`,
  "recept (een receptnaam zoals de gebruiker hem noemt), ingredienten (lijst), zonder (lijst),",
  "vegetarisch, zoek, goedkoop, snel, volgendeWeek, antwoord.",
  'Gebruik intent "antwoord" alleen voor een korte algemene kookvraag: antwoord in hooguit 3 zinnen,',
  "in gewone taal, Belgische maten, zonder medisch advies en zonder te beloven dat iets veilig is",
  'voor een allergie. Twijfel je, gebruik dan intent "onbekend". Verzin geen recepten of namen.',
].join(" ");

export function berichtenVoor(i: TaalInvoer): { role: "system" | "user"; content: string }[] {
  return [
    { role: "system", content: SYSTEEM_PROMPT },
    {
      role: "user",
      content: [
        `Scherm: ${i.scherm}`,
        i.recept ? `Recept op het scherm: ${i.recept}` : null,
        `Vraag: ${i.zin}`,
      ]
        .filter(Boolean)
        .join("\n"),
    },
  ];
}

/** Configuratie voor de staging-aanbieder; null als ze niet volledig of niet veilig is. */
export type StagingConfig = {
  url: string;
  sleutel: string;
  model: string;
  /** Hoogste geschatte kost per dag voor deze serverinstantie, in euro. */
  dagbudgetEur: number;
  /** Prijs per miljoen tokens (in / uit), in euro, voor de schatting. */
  prijsInPerMtok: number;
  prijsUitPerMtok: number;
  /** Slimme vragen per gebruiker per dag (server). */
  perGebruiker: number;
};

export const STAGING_ENV = {
  url: "FOODLO_AI_STAGING_URL",
  sleutel: "FOODLO_AI_STAGING_KEY",
  model: "FOODLO_AI_STAGING_MODEL",
  dagbudget: "FOODLO_AI_STAGING_DAGBUDGET_EUR",
  prijsIn: "FOODLO_AI_STAGING_PRIJS_IN_PER_MTOK",
  prijsUit: "FOODLO_AI_STAGING_PRIJS_UIT_PER_MTOK",
  perGebruiker: "FOODLO_AI_STAGING_PER_GEBRUIKER",
} as const;

export const LOVABLE_SCHAKELAAR = "FOODLO_AI_ASSISTENT_LOVABLE";

function getal(waarde: string | undefined, standaard: number, min: number, max: number): number {
  const n = Number(waarde);
  return Number.isFinite(n) && waarde !== undefined && waarde !== ""
    ? Math.min(max, Math.max(min, n))
    : standaard;
}

export function stagingConfig(env: Record<string, string | undefined>): StagingConfig | null {
  const url = env[STAGING_ENV.url]?.trim();
  const sleutel = env[STAGING_ENV.sleutel]?.trim();
  const model = env[STAGING_ENV.model]?.trim();
  if (!url || !sleutel || !model) return null;
  // Alleen https (geen sleutel over een open verbinding).
  if (!/^https:\/\/[^\s/]+\.[^\s/]+\//.test(url)) return null;
  return {
    url,
    sleutel,
    model,
    dagbudgetEur: getal(env[STAGING_ENV.dagbudget], 2, 0, 50),
    prijsInPerMtok: getal(env[STAGING_ENV.prijsIn], 1, 0, 100),
    prijsUitPerMtok: getal(env[STAGING_ENV.prijsUit], 4, 0, 200),
    perGebruiker: Math.round(getal(env[STAGING_ENV.perGebruiker], 20, 1, 200)),
  };
}

/** Geschatte kost van één oproep in euro. */
export function schatKostEur(
  u: Pick<TaalUitvoer, "tokensIn" | "tokensUit">,
  c: Pick<StagingConfig, "prijsInPerMtok" | "prijsUitPerMtok">,
): number {
  return (u.tokensIn * c.prijsInPerMtok + u.tokensUit * c.prijsUitPerMtok) / 1_000_000;
}

type Haal = (url: string, init: RequestInit) => Promise<Response>;

/** Generieke OpenAI-compatibele chat-API (staging). Klein antwoord, temperatuur 0, tijdslimiet. */
export class StagingProvider implements TaalModelProvider {
  readonly naam = "staging" as const;
  readonly model: string;
  constructor(
    private readonly c: StagingConfig,
    private readonly haal: Haal = (u, i) => fetch(u, i),
    private readonly tijdslimietMs = 8000,
  ) {
    this.model = c.model;
  }
  async interpreteer(invoer: TaalInvoer): Promise<TaalUitvoer> {
    const stop = new AbortController();
    const klok = setTimeout(() => stop.abort(), this.tijdslimietMs);
    try {
      const res = await this.haal(this.c.url, {
        method: "POST",
        signal: stop.signal,
        headers: { Authorization: `Bearer ${this.c.sleutel}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: this.c.model,
          messages: berichtenVoor(invoer),
          temperature: 0,
          max_tokens: 250,
          response_format: { type: "json_object" },
        }),
      });
      // Nooit de foutinhoud doorgeven (kan iets van de aanbieder bevatten).
      if (!res.ok) throw new Error(`staging-fout ${res.status}`);
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      return {
        tekst: data.choices?.[0]?.message?.content ?? "",
        tokensIn: data.usage?.prompt_tokens ?? 0,
        tokensUit: data.usage?.completion_tokens ?? 0,
      };
    } finally {
      clearTimeout(klok);
    }
  }
}

/**
 * TestTaalModel — vaste antwoorden voor demo en tests, GEEN echte AI. In de app staat er
 * "Testmodus". Met `onveilig` stelt het bewust een recept met noten voor (pesto), zodat te zien
 * en te testen is dat de veiligheidscontrole na het model dat tegenhoudt.
 */
export class TestTaalModel implements TaalModelProvider {
  readonly naam = "test" as const;
  readonly model = "testmodus";
  constructor(private readonly opties: { onveilig?: boolean } = {}) {}
  async interpreteer(invoer: TaalInvoer): Promise<TaalUitvoer> {
    const t = normaliseerTekst(invoer.zin);
    const antwoord = (u: AiUitkomst): TaalUitvoer => ({
      tekst: JSON.stringify(u),
      tokensIn: 0,
      tokensUit: 0,
    });
    if (this.opties.onveilig || /\bverras me met iets groens\b/.test(t))
      return antwoord({ intent: "plan-recept", recept: "pesto", dag: "morgen" });
    // A-032: "wat eten we" blijft een vaste regel; de testmodus maakt er nooit een vervanging van.
    if (/\bverras\b|\biets lekkers\b/.test(t))
      return antwoord({ intent: "vervang", dag: "vandaag" });
    if (/\b(?:kunnen we iets|kan je iets) (?:doen|bedenken) met\b/.test(t)) {
      const m = /\bmet (.+)$/.exec(t);
      return antwoord({ intent: "wat-met", ingredienten: m ? [m[1]!] : [] });
    }
    if (/\bwaarom\b|\bhoe komt\b/.test(t))
      return antwoord({
        intent: "antwoord",
        antwoord:
          "Testantwoord: in de testmodus geeft Foodlo een vast voorbeeld in plaats van een echt AI-antwoord.",
      });
    return antwoord({ intent: "onbekend" });
  }
}

export type ProviderKeuze =
  | { provider: TaalModelProvider; omgeving: "test" | "staging" | "productie" }
  | { provider: null; reden: "uit" | "niet-ingesteld" };

/**
 * Welke aanbieder? AI uit (privacy) → geen. Demo/tests → TestTaalModel. Volledige
 * staging-configuratie → staging. Lovable alleen met de schakelaar (standaard uit, zodat
 * productie zich niet stil anders gedraagt of meer kost). Anders: alleen vaste regels.
 */
export function kiesProvider(o: {
  env: Record<string, string | undefined>;
  demo: boolean;
  aiUit: boolean;
  lovable?: (() => TaalModelProvider) | undefined;
}): ProviderKeuze {
  if (o.aiUit) return { provider: null, reden: "uit" };
  if (o.demo) return { provider: new TestTaalModel(), omgeving: "test" };
  const staging = stagingConfig(o.env);
  if (staging) return { provider: new StagingProvider(staging), omgeving: "staging" };
  if (o.lovable && o.env[LOVABLE_SCHAKELAAR] === "aan" && o.env["LOVABLE_API_KEY"])
    return { provider: o.lovable(), omgeving: "productie" };
  return { provider: null, reden: "niet-ingesteld" };
}
