/**
 * M11 werkpunt 10 — geen interne details naar de browser.
 *
 * Een serverfunctie die faalt, stuurt de `message` van de fout naar de browser (TanStack
 * serialiseert alleen de boodschap, geen stack). Op tientallen plaatsen is dat de ruwe tekst van
 * de databank (`throw new Error(error.message)`): tabel- en kolomnamen, namen van policies en
 * constraints, "permission denied for function …". Dat helpt een aanvaller de opbouw te kennen.
 *
 * Deze module beslist per fout: eigen, Nederlandse boodschappen (bedoeld voor de gebruiker) gaan
 * ongewijzigd door; al wat naar databank, netwerk of programmeerfout ruikt, wordt een algemene
 * boodschap met een foutcode (F-…). De volledige fout gaat met dezelfde code naar het serverlog,
 * zodat support ze terugvindt.
 */

const ALGEMEEN = "Er ging iets mis. Probeer het opnieuw.";

/** Fouttypes die op een programmeerfout wijzen: de tekst is nooit voor de gebruiker bedoeld. */
const PROGRAMMEERFOUTEN = new Set([
  "TypeError",
  "ReferenceError",
  "SyntaxError",
  "RangeError",
  "EvalError",
  "URIError",
  "AggregateError",
]);

/** Tekstsporen van databank (PostgreSQL/PostgREST), netwerk, runtime en geheimen. */
const INTERN = [
  /\b(relation|column|constraint|table|schema|function|policy|trigger|sequence|type)\s+["'`]?[\w.]+["'`]?\s+(does not exist|already exists|violates|of relation)/i,
  /\bviolates\b/i,
  /\bdoes not exist\b/i,
  /\bpermission denied\b/i,
  /\brow[- ]level security\b/i,
  /\bduplicate key\b/i,
  /\bsyntax error\b/i,
  /\binvalid input (syntax|value)\b/i,
  /\bvalue too long\b/i,
  /\bnull value in column\b/i,
  /\bschema cache\b/i,
  /\b(multiple|no) \(?or no\)? rows\b|\brows returned\b/i,
  /\bPGRST\d+/,
  /\bJWT\b|\bjwt (expired|malformed)/i,
  /\bservice_role\b|\bSUPABASE_[A-Z_]+|\bsb_secret_/i,
  /\b(ECONN\w+|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE)\b/,
  /\bfetch failed\b|\bFailed to fetch\b/i,
  /\bCannot read propert|\bis not a function\b|\bis not defined\b|\bundefined is not\b/i,
  /\n\s+at\s|\bat\s+\S+\s+\(.*:\d+:\d+\)/,
  /node_modules|\/src\/|\.tsx?:\d+|file:\/\//i,
  /\bSQLSTATE\b|\bpg_\w+/i,
];

export type FoutOordeel = { intern: boolean; reden: string };

/** Is deze fout (of haar boodschap) intern, en dus niet voor de browser? */
export function beoordeelFout(fout: unknown): FoutOordeel {
  if (fout === null || fout === undefined) return { intern: true, reden: "leeg" };
  if (typeof fout !== "object") return { intern: true, reden: "geen-object" };
  const f = fout as Record<string, unknown>;
  const naam = typeof f["name"] === "string" ? f["name"] : "";
  if (PROGRAMMEERFOUTEN.has(naam)) return { intern: true, reden: `type:${naam}` };
  if (naam === "ZodError") return { intern: true, reden: "invoer" };
  const code = f["code"];
  if (typeof code === "string" && (/^[0-9A-Z]{5}$/.test(code) || /^PGRST/.test(code)))
    return { intern: true, reden: `code:${code}` };
  if ("details" in f || "hint" in f) return { intern: true, reden: "postgrest-velden" };
  const boodschap = typeof f["message"] === "string" ? f["message"] : "";
  if (!boodschap.trim()) return { intern: true, reden: "lege-boodschap" };
  if (boodschap.length > 400) return { intern: true, reden: "te-lang" };
  const spoor = INTERN.find((r) => r.test(boodschap));
  if (spoor) return { intern: true, reden: `spoor:${spoor.source.slice(0, 24)}` };
  return { intern: false, reden: "eigen-boodschap" };
}

/** Korte, unieke foutcode voor gebruiker en log (zelfde vorm als de foutpagina). */
export function maakFoutCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `F-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Geeft de fout terug die naar de browser mag: de originele als ze veilig is, anders een nieuwe
 * `Error` met een algemene boodschap en foutcode. Interne fouten worden met die code gelogd.
 * Ongeldige invoer (Zod) krijgt een eigen, begrijpelijke boodschap.
 */
export function veiligeFout(
  fout: unknown,
  log: (regel: string, fout: unknown) => void = (r, f) => console.error(r, f),
): unknown {
  const oordeel = beoordeelFout(fout);
  if (!oordeel.intern) return fout;
  const code = maakFoutCode();
  log(`[${code}] interne fout afgeschermd (${oordeel.reden})`, fout);
  const tekst =
    oordeel.reden === "invoer"
      ? `Wat je invulde, klopt niet helemaal. Kijk het na en probeer opnieuw. (foutcode ${code})`
      : `${ALGEMEEN} (foutcode ${code})`;
  const veilig = new Error(tekst);
  // Geen stack van de server meesturen, ook niet als een andere serializer hem zou lezen.
  veilig.stack = "";
  return veilig;
}
