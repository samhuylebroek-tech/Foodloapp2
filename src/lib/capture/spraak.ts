/**
 * M4 — Spraak op het toestel (Web Speech API), gratis en zonder AI.
 * - Dicteren in het plakveld en per bereidingsstap (nl-BE).
 * - Kookstand: "volgende", "vorige", "herhaal", "timer 10 minuten" — alleen na toestemming.
 * Is `SpeechRecognition` er niet (Firefox, sommige webviews), dan verbergt het scherm de knop
 * en legt het uit waarom. Niets wordt opgenomen of bewaard: de browser geeft alleen tekst door.
 */

export type HerkenningResultaat = { transcript: string; isFinal: boolean };

/** Minimale vorm van SpeechRecognition die we gebruiken (de types staan niet in elke lib.dom). */
export type Herkenner = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type HerkennerKlasse = new () => Herkenner;

export function herkennerKlasse(
  w: unknown = typeof window === "undefined" ? undefined : window,
): HerkennerKlasse | null {
  if (!w || typeof w !== "object") return null;
  const r = w as Record<string, unknown>;
  const k = r["SpeechRecognition"] ?? r["webkitSpeechRecognition"];
  return typeof k === "function" ? (k as HerkennerKlasse) : null;
}

export function spraakBeschikbaar(w?: unknown): boolean {
  return herkennerKlasse(w) !== null;
}

export const SPRAAK_NIET_BESCHIKBAAR =
  "Inspreken kan niet in deze browser. Gebruik Chrome, Edge of Safari, of het microfoontje van je toetsenbord.";

/** Woorden die je uitspreekt en die leestekens of regels worden. */
const DICTEER_WOORDEN: [RegExp, string][] = [
  [/\s*\b(nieuwe regel|volgende regel|enter)\b\s*/gi, "\n"],
  [/\s*\b(nieuwe stap|volgende stap)\b\s*/gi, "\n"],
  [/\s*\b(nieuwe alinea)\b\s*/gi, "\n\n"],
  [/\s*\bpunt\b(?!\s*\d)/gi, "."],
  [/\s*\bkomma\b/gi, ","],
  [/\s*\bdubbele punt\b/gi, ":"],
];

const GETALWOORDEN: Record<string, string> = {
  een: "1",
  één: "1",
  twee: "2",
  drie: "3",
  vier: "4",
  vijf: "5",
  zes: "6",
  zeven: "7",
  acht: "8",
  negen: "9",
  tien: "10",
  twaalf: "12",
  vijftien: "15",
  twintig: "20",
  dertig: "30",
  veertig: "40",
  vijftig: "50",
  zestig: "60",
  honderd: "100",
  "half uur": "30 minuten",
  "een half uur": "30 minuten",
  kwartier: "15 minuten",
  "een kwartier": "15 minuten",
};

/** "drie eieren" → "3 eieren" alleen vooraan een regel (een hoeveelheid), niet midden in een zin. */
function getallenVooraan(regel: string): string {
  return regel.replace(/^(\s*)([a-zéë]+)(?=\s)/i, (heel, wit: string, woord: string) => {
    const g = GETALWOORDEN[woord.toLowerCase()];
    return g && woord.toLowerCase() !== "een" ? `${wit}${g}` : heel;
  });
}

/** Zet gedicteerde zinnen om naar tekst met regels, zoals de parser die verwacht. */
export function dicteerNaarTekst(zin: string): string {
  let t = zin.replace(/\s+/g, " ").trim();
  for (const [re, vervang] of DICTEER_WOORDEN) t = t.replace(re, vervang);
  return t
    .split("\n")
    .map((r) => getallenVooraan(r.trim()))
    .map((r) => (r ? r[0]!.toUpperCase() + r.slice(1) : r))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Plakt gedicteerde tekst achter wat er al stond (op een nieuwe regel). */
export function voegDictaatToe(bestaand: string, nieuw: string): string {
  const schoon = dicteerNaarTekst(nieuw);
  if (!schoon) return bestaand;
  const basis = bestaand.replace(/\s+$/, "");
  return basis ? `${basis}\n${schoon}` : schoon;
}

export type KookCommando =
  | { soort: "volgende" }
  | { soort: "vorige" }
  | { soort: "herhaal" }
  | { soort: "stop" }
  | { soort: "timer"; seconden: number };

function getal(woord: string): number | null {
  const w = woord.toLowerCase().trim();
  if (/^\d+([.,]\d+)?$/.test(w)) return Number(w.replace(",", "."));
  const g = GETALWOORDEN[w];
  return g && /^\d+$/.test(g) ? Number(g) : null;
}

/**
 * Herkent een kookcommando in wat de browser hoorde. Bewust streng: alleen korte zinnen,
 * zodat een gesprek in de keuken niet per ongeluk een stap verspringt.
 */
export function herkenKookCommando(gehoord: string): KookCommando | null {
  const z = gehoord
    .toLowerCase()
    .replace(/[.,!?]/g, " ")
    .replace(/(^|\s)(foodlo|oké|oke|ok|alsjeblieft|graag|eh|uh)(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!z || z.split(" ").length > 6) return null;
  if (/^(volgende|verder|volgende stap|ga verder|door|next)$/.test(z)) return { soort: "volgende" };
  if (/^(vorige|terug|vorige stap|ga terug|back)$/.test(z)) return { soort: "vorige" };
  if (/^(herhaal|nog eens|lees( het)? voor|wat moet ik doen)$/.test(z)) return { soort: "herhaal" };
  if (/^(stop met luisteren|luister niet meer|stop luisteren)$/.test(z)) return { soort: "stop" };
  if (/^(timer )?(een )?kwartier( timer)?$/.test(z)) return { soort: "timer", seconden: 15 * 60 };
  if (/^(timer )?(een )?half uur( timer)?$/.test(z)) return { soort: "timer", seconden: 30 * 60 };
  const t =
    /^(?:zet )?(?:een )?timer (?:op |van |voor )?(\S+) (minuten|minuut|min|seconden|seconde|uur)$/.exec(
      z,
    ) ?? /^(\S+) (minuten|minuut|min|seconden|seconde|uur) timer$/.exec(z);
  if (t) {
    const n = getal(t[1] ?? "");
    if (n === null || n <= 0) return null;
    const eenheid = t[2] ?? "";
    const seconden = eenheid.startsWith("sec") ? n : eenheid === "uur" ? n * 3600 : n * 60;
    if (seconden > 6 * 3600) return null;
    return { soort: "timer", seconden: Math.round(seconden) };
  }
  return null;
}
