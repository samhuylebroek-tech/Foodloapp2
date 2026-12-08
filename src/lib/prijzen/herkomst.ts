/**
 * M9-D (D-01) — Waar komt een prijs vandaan? Eén model voor heel Foodlo.
 *
 * Vijf soorten (MASTER-M9), altijd met een label in gewone taal:
 * - `geverifieerd`: een prijs van de winkel of die jij zelf zag, met datum (en winkel);
 * - `ouder`: zo'n prijs, maar ouder dan `MAX_DAGEN_ACTUEEL` dagen (kan intussen veranderd zijn);
 * - `richtprijs`: Foodlo's vaste gemiddelde prijs (budget.ts), geen winkelprijs;
 * - `geschat`: een totaal dat (deels) met richtprijzen gerekend is, of waarin prijzen ontbreken;
 * - `onbekend`: geen prijs. Wordt NOOIT als bedrag getoond en telt nergens mee.
 *
 * Testgegevens (testwinkel) dragen altijd `test: true`; het label zegt dan "Testprijs
 * (verzonnen)", wat de soort ook is. Zo kan een testprijs nooit als echte winkelprijs verschijnen.
 */
export type PrijsSoort = "geverifieerd" | "ouder" | "richtprijs" | "geschat" | "onbekend";

/** Wie leverde de prijs? */
export type PrijsBronSoort = "winkel" | "eigen" | "gemeld" | "richtprijs" | "test";

export type PrijsHerkomst = {
  soort: PrijsSoort;
  bron: PrijsBronSoort;
  /** ISO-datum (YYYY-MM-DD of volledige tijd) waarop de prijs gezien werd. */
  tijdstip?: string | null;
  /** Winkelnaam, als bekend. */
  winkel?: string | null;
  /** Verzonnen testgegevens: altijd zichtbaar als TEST. */
  test?: boolean;
};

/** Na zoveel dagen heet een winkel- of eigen prijs "oudere prijs". */
export const MAX_DAGEN_ACTUEEL = 60;

const DAG_MS = 24 * 60 * 60 * 1000;

function dagenTussen(tijdstip: string, nu: Date): number | null {
  const t = Date.parse(tijdstip.length === 10 ? `${tijdstip}T12:00:00` : tijdstip);
  if (Number.isNaN(t)) return null;
  return Math.floor((nu.getTime() - t) / DAG_MS);
}

/**
 * De soort van een waargenomen prijs (winkel, eigen, gemeld), op `nu`. Zonder geldige datum:
 * "ouder" (we weten niet hoe oud, dus nooit "actueel"). Gemelde prijzen (Open Prices) zijn
 * altijd "ouder": niemand van Foodlo of de winkel bevestigde ze.
 */
export function soortVanWaarneming(
  w: { bron: PrijsBronSoort; tijdstip?: string | null },
  nu: Date = new Date(),
  maxDagen = MAX_DAGEN_ACTUEEL,
): PrijsSoort {
  if (w.bron === "richtprijs") return "richtprijs";
  if (w.bron === "gemeld") return "ouder";
  if (w.bron === "test") return "geverifieerd";
  if (!w.tijdstip) return "ouder";
  const d = dagenTussen(w.tijdstip, nu);
  if (d === null || d > maxDagen) return "ouder";
  return "geverifieerd";
}

export function waarneming(
  w: Omit<PrijsHerkomst, "soort">,
  nu: Date = new Date(),
  maxDagen = MAX_DAGEN_ACTUEEL,
): PrijsHerkomst {
  return { ...w, soort: soortVanWaarneming(w, nu, maxDagen) };
}

export const RICHTPRIJS: PrijsHerkomst = { soort: "richtprijs", bron: "richtprijs" };
export const ONBEKEND: PrijsHerkomst = { soort: "onbekend", bron: "richtprijs" };

const MAANDEN = [
  "jan.",
  "feb.",
  "mrt.",
  "apr.",
  "mei",
  "jun.",
  "jul.",
  "aug.",
  "sep.",
  "okt.",
  "nov.",
  "dec.",
];

/** "3 dec." of "3 dec. 2025" (ander jaar). Vaste schrijfwijze, los van de browser. */
export function korteDatum(tijdstip: string | null | undefined, nu: Date = new Date()): string {
  if (!tijdstip) return "";
  const t = new Date(tijdstip.length === 10 ? `${tijdstip}T12:00:00` : tijdstip);
  if (Number.isNaN(t.getTime())) return "";
  const basis = `${t.getDate()} ${MAANDEN[t.getMonth()]}`;
  return t.getFullYear() !== nu.getFullYear() ? `${basis} ${t.getFullYear()}` : basis;
}

/** Kort label, overal dezelfde woorden (lijst, recept, week, mandje, budget, vergelijken). */
export function prijsLabel(h: PrijsHerkomst, nu: Date = new Date()): string {
  if (h.test) return "Testprijs (verzonnen)";
  const datum = korteDatum(h.tijdstip, nu);
  switch (h.soort) {
    case "geverifieerd":
      if (h.bron === "eigen") return datum ? `Jouw prijs van ${datum}` : "Jouw prijs";
      return datum ? `Winkelprijs van ${datum}` : "Winkelprijs";
    case "ouder":
      if (h.bron === "gemeld") return datum ? `Gemelde prijs van ${datum}` : "Gemelde prijs";
      return datum ? `Oudere prijs (${datum})` : "Oudere prijs";
    case "richtprijs":
      return "Richtprijs";
    case "geschat":
      return "Schatting";
    case "onbekend":
      return "Prijs onbekend";
  }
}

/** Uitleg bij "Waar komt deze prijs vandaan?" (gewone taal, één of twee zinnen). */
export function prijsUitleg(h: PrijsHerkomst, nu: Date = new Date()): string {
  if (h.test)
    return "Dit is een verzonnen prijs van de testwinkel van Foodlo. Er is geen echte winkel gekoppeld.";
  const waar = h.winkel ? ` bij ${h.winkel}` : "";
  const datum = korteDatum(h.tijdstip, nu);
  switch (h.soort) {
    case "geverifieerd":
      return h.bron === "eigen"
        ? `Deze prijs vulde jij zelf in${waar}${datum ? ` op ${datum}` : ""}. Prijzen veranderen: na ${MAX_DAGEN_ACTUEEL} dagen noemt Foodlo hem "ouder".`
        : `Prijs van de winkel${waar}${datum ? `, gezien op ${datum}` : ""}.`;
    case "ouder":
      return h.bron === "gemeld"
        ? `Door andere mensen gemeld${waar}${datum ? ` op ${datum}` : ""}. Niet nagekeken door Foodlo of de winkel; kan intussen anders zijn.`
        : `Deze prijs is ouder dan ${MAX_DAGEN_ACTUEEL} dagen${datum ? ` (${datum})` : ""}${waar}. Hij kan intussen veranderd zijn.`;
    case "richtprijs":
      return "Een vaste, afgeronde gemiddelde prijs van Foodlo voor een gewone Belgische supermarkt. Geen echte winkelprijs, geen promoties.";
    case "geschat":
      return "Foodlo rekende dit uit met richtprijzen en de prijzen die gekend zijn. Wat geen prijs heeft, telt niet mee. Je echte kassabon kan anders zijn.";
    case "onbekend":
      return "Foodlo kent hier geen prijs voor. Het telt niet mee in het totaal. Je kan zelf een prijs invullen.";
  }
}

const RANG: Record<PrijsSoort, number> = {
  geverifieerd: 0,
  ouder: 1,
  richtprijs: 2,
  geschat: 3,
  onbekend: 4,
};

/**
 * Herkomst van een TOTAAL uit de herkomst van zijn regels:
 * - niets bekend → onbekend;
 * - ontbreekt er iets, of zitten er richtprijzen in → "geschat";
 * - alles winkel/eigen prijs → de zwakste ervan ("ouder" als één regel ouder is);
 * - één testregel → het totaal is test.
 */
export function herkomstVanTotaal(regels: readonly PrijsHerkomst[]): PrijsHerkomst {
  if (!regels.length) return ONBEKEND;
  const bekend = regels.filter((r) => r.soort !== "onbekend");
  const test = regels.some((r) => r.test);
  if (!bekend.length) return { ...ONBEKEND, ...(test ? { test } : {}) };
  const zwakste = bekend.reduce((a, b) => (RANG[b.soort] > RANG[a.soort] ? b : a));
  const deelsOnbekend = bekend.length < regels.length;
  const metRicht = bekend.some((r) => r.soort === "richtprijs" || r.soort === "geschat");
  if (deelsOnbekend || metRicht)
    return { soort: "geschat", bron: "richtprijs", ...(test ? { test } : {}) };
  // Oudste datum van het zwakste soort: zo zegt het label nooit "nieuwer" dan de oudste prijs.
  const oudste = bekend
    .map((r) => r.tijdstip)
    .filter((t): t is string => !!t)
    .sort()[0];
  const winkels = new Set(bekend.map((r) => r.winkel ?? ""));
  const bronnen = new Set(bekend.map((r) => r.bron));
  return {
    soort: zwakste.soort,
    bron: bronnen.size === 1 ? zwakste.bron : "winkel",
    tijdstip: oudste ?? null,
    winkel: winkels.size === 1 ? (bekend[0]!.winkel ?? null) : null,
    ...(test ? { test } : {}),
  };
}

/** Telt deze prijs mee in een totaal? Onbekend nooit. */
export function teltMee(h: PrijsHerkomst): boolean {
  return h.soort !== "onbekend";
}
