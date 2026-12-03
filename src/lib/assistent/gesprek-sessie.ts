/**
 * M6 — het gesprek met Vraag Foodlo blijft bewaard als je de pagina herlaadt.
 *
 * - Alleen in `sessionStorage` van dit tabblad (niet op de server, niet op andere toestellen), en
 *   gewist bij afmelden of als je het tabblad sluit.
 * - Alleen de tekst. Voorstellen ("Doe maar") komen niet terug: na herladen kan je menu of lijst
 *   intussen veranderd zijn. Je vraagt ze opnieuw.
 * - Geen gezondheidsgegevens: een bericht dat over allergie, intolerantie, dieet of gezondheid gaat
 *   (een eigen, smallere woordenlijst hieronder), wordt niet bewaard. Een
 *   gewone gerechtnaam ("pasta", "met noten") is geen gezondheidsgegeven en blijft staan; de
 *   strengere AI-filter (A-054) verandert hier niet.
 * - Het onderwerp (recept, dag, getoonde ideeën) blijft, zodat "en morgen?" blijft werken; de
 *   laatste opdracht zelf niet (die kan "zonder noten" bevatten).
 */
import { normaliseerTekst } from "@/lib/zoeken";
import type { HerkenBron } from "./herkenner";
import type { Onderwerp } from "./intentie";

export const GESPREK_PREFIX = "foodlo:vraag-foodlo:";
/** Zoveel berichten blijven bewaard (de laatste). */
export const MAX_BERICHTEN = 40;
export const NIET_BEWAARD =
  "(Dit bericht ging over allergie, dieet of gezondheid. Dat bewaren we niet na herladen.)";

export type BewaardBericht =
  | { id: string; wie: "jij"; tekst: string }
  | {
      id: string;
      wie: "foodlo";
      tekst: string;
      bron: HerkenBron;
      omgeving?: "test" | "staging" | "productie" | undefined;
      /** Er hoorde een voorstel bij (niet meer uit te voeren na herladen). */
      hadVoorstel?: boolean | undefined;
    };

export type BewaardGesprek = { berichten: BewaardBericht[]; onderwerp?: Onderwerp | undefined };

const sleutel = (userId: string) => `${GESPREK_PREFIX}${userId}`;

/** Woorden die op allergie, intolerantie, dieet of gezondheid wijzen. */
const GEZONDHEID = [
  "allergi",
  "allergeen",
  "allergenen",
  "intoleran",
  "overgevoelig",
  "coeliakie",
  "celiakie",
  "glutenvrij",
  "lactosevrij",
  "lactose",
  "histamine",
  "diabet",
  "suikerziekte",
  "zwanger",
  "borstvoeding",
  "cholesterol",
  "bloeddruk",
  "jicht",
  "crohn",
  "colitis",
  "prikkelbare",
  "fodmap",
  "medicijn",
  "medicatie",
  "dokter",
  "dieet",
  "vegan",
  "vegetari",
  "pescotari",
  "halal",
  "kosjer",
  "koosjer",
  "religie",
  "geloof",
  "anafylax",
  "epipen",
  "ziek",
  "gezondheid",
];

/** Gaat dit bericht over allergie, dieet of gezondheid? Dan bewaren we het niet. */
export function isGevoeligBericht(tekst: string): boolean {
  const n = ` ${normaliseerTekst(tekst)} `;
  return GEZONDHEID.some((w) => n.includes(w)) || / arts /.test(n);
}

/** Wat er bewaard mag worden: alleen tekst, zonder gevoelige berichten, hoogstens de laatste 40. */
export function teBewaren(
  berichten: readonly (BewaardBericht & { voorstel?: unknown; voorbeelden?: unknown })[],
  onderwerp?: Onderwerp | undefined,
): BewaardGesprek {
  const uit: BewaardBericht[] = berichten.slice(-MAX_BERICHTEN).map((b) => {
    const tekst = isGevoeligBericht(b.tekst) ? NIET_BEWAARD : b.tekst.slice(0, 2000);
    if (b.wie === "jij") return { id: b.id, wie: "jij", tekst };
    return {
      id: b.id,
      wie: "foodlo",
      tekst,
      bron: b.bron,
      ...(b.omgeving ? { omgeving: b.omgeving } : {}),
      ...(b.voorstel || b.hadVoorstel ? { hadVoorstel: true } : {}),
    };
  });
  const o = onderwerp
    ? {
        ...(onderwerp.receptId ? { receptId: onderwerp.receptId } : {}),
        ...(onderwerp.datum ? { datum: onderwerp.datum } : {}),
        ...(onderwerp.ideeen?.length ? { ideeen: [...onderwerp.ideeen].slice(0, 10) } : {}),
      }
    : undefined;
  return { berichten: uit, ...(o && Object.keys(o).length ? { onderwerp: o } : {}) };
}

type Opslag = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
function opslag(): Opslag | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function bewaarGesprek(
  userId: string | null | undefined,
  berichten: Parameters<typeof teBewaren>[0],
  onderwerp?: Onderwerp | undefined,
  s: Opslag | null = opslag(),
) {
  if (!userId || !s) return;
  try {
    if (!berichten.length) s.removeItem(sleutel(userId));
    else s.setItem(sleutel(userId), JSON.stringify(teBewaren(berichten, onderwerp)));
  } catch {
    // Opslag vol of geblokkeerd: dan blijft het gesprek alleen tot je herlaadt.
  }
}

export function leesGesprek(
  userId: string | null | undefined,
  s: Opslag | null = opslag(),
): BewaardGesprek {
  if (!userId || !s) return { berichten: [] };
  try {
    const ruw = JSON.parse(s.getItem(sleutel(userId)) ?? "null") as BewaardGesprek | null;
    const berichten = Array.isArray(ruw?.berichten)
      ? ruw.berichten.filter(
          (b) =>
            b &&
            typeof b.id === "string" &&
            typeof b.tekst === "string" &&
            (b.wie === "jij" || (b.wie === "foodlo" && typeof b.bron === "string")),
        )
      : [];
    return { berichten, ...(ruw?.onderwerp ? { onderwerp: ruw.onderwerp } : {}) };
  } catch {
    return { berichten: [] };
  }
}

/** Bij afmelden: alle bewaarde gesprekken van dit tabblad weg. */
export function wisAlleGesprekken(s: Opslag | null = opslag()) {
  if (!s) return;
  try {
    const weg: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(GESPREK_PREFIX)) weg.push(k);
    }
    for (const k of weg) s.removeItem(k);
  } catch {
    // Geen opslag: niets te wissen.
  }
}
