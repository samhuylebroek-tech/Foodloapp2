/**
 * M2 (A-035) — Allergieën en voorkeuren op al je toestellen.
 *
 * Eén gegevenslaag voor je eigen gezondheidsprofiel:
 * - **account** (tabel `persoonlijke_voeding`, voorstel 0009) is de bron zodra die bestaat en je
 *   toestemming gaf;
 * - **toestel** (localStorage, `foodlo:kennismaking:<id>`) is de terugval als de tabel er niet is,
 *   of als je koos voor "alleen op dit toestel";
 * - **offline kopie** van wat op je account staat (`foodlo:kennismaking:account:<id>`), zodat de
 *   waarschuwingen ook werken als je zonder internet start. Bij afmelden gewist (zelfde voorvoegsel
 *   als de kennismaking).
 *
 * Regels (puur, getest in voeding-sync.test.ts):
 * - nooit stil overschrijven: verschillen toestel en account, dan kies jij;
 * - de veiligheid kiest altijd de strengste kant: allergieën worden samengevoegd (unie);
 * - gelijktijdige wijziging op twee toestellen (andere `bijgewerkt_op` dan waarmee je begon):
 *   allergieën, intoleranties en "liever niet" samenvoegen, het dieet van de laatste wijziging,
 *   en een melding met wat er van het andere toestel bij kwam;
 * - werd de toestemming intussen op een ander toestel ingetrokken (rij weg), dan nooit stil
 *   opnieuw aanmaken: opnieuw toestemming vragen.
 */
import { ALLERGENEN } from "@/lib/allergenen";
import type { Dieet } from "@/lib/kennismaking";
import {
  INTOLERANTIES,
  MAX_TERMEN,
  normaliseerVoeding,
  teVermijdenAllergenen,
  type Voeding,
} from "@/lib/persoonlijke-voeding";

/** Waar staan je allergieën nu? */
export type OpslagStand =
  /** Op je account: geldt op al je toestellen. */
  | "account"
  /** De tabel bestaat nog niet (migratie 0009 niet uitgevoerd): alleen hier. */
  | "toestel-wacht"
  /** De tabel bestaat, maar je koos (nog) niet voor je account. */
  | "toestel"
  /** Nog niets ingevuld. */
  | "leeg";

export function opslagStand(o: {
  beschikbaar: boolean;
  account: Voeding | null;
  toestel: Voeding | null;
}): OpslagStand {
  if (o.account) return "account";
  const ietsHier = !!o.toestel && heeftIets(o.toestel);
  if (!ietsHier) return o.beschikbaar ? "leeg" : "toestel-wacht";
  return o.beschikbaar ? "toestel" : "toestel-wacht";
}

/** Korte, eerlijke tekst voor elke stand (Instellingen en "Mijn allergieën"). */
export function standTekst(s: OpslagStand): string {
  switch (s) {
    case "account":
      return "Op al je toestellen";
    case "toestel-wacht":
      return "Alleen op dit toestel (wacht op activatie)";
    case "toestel":
      return "Alleen op dit toestel";
    case "leeg":
      return "Nog niets ingevuld";
  }
}

function heeftIets(v: Voeding): boolean {
  return (
    v.allergieen.length > 0 ||
    v.intoleranties.length > 0 ||
    (v.dieet !== null && v.dieet !== "alles") ||
    v.uitsluitingen.length > 0
  );
}

const zelfde = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

/** Zelfde inhoud (volgorde telt niet; "liever niet" zonder hoofdletters). */
export function gelijkeVoeding(a: Voeding, b: Voeding): boolean {
  return (
    zelfde(a.allergieen, b.allergieen) &&
    zelfde(a.intoleranties, b.intoleranties) &&
    (a.dieet ?? null) === (b.dieet ?? null) &&
    zelfde(
      a.uitsluitingen.map((t) => t.toLowerCase()),
      b.uitsluitingen.map((t) => t.toLowerCase()),
    )
  );
}

export type Verschil =
  | { soort: "gelijk" }
  /** Op het toestel staan allergieën die niet op je account staan (ze gelden hier nog). */
  | { soort: "toestel-heeft-meer"; allergieen: string[]; dieet: Dieet | null }
  /** Alleen het dieet verschilt. */
  | { soort: "ander-dieet"; dieet: Dieet };

/**
 * Wat staat op dit toestel en niet (zo) op je account? Alleen allergieën en dieet staan op het
 * toestel (de kennismaking); intoleranties en "liever niet" bestaan alleen op het account.
 */
export function vergelijkToestelAccount(
  toestel: { allergieen: readonly string[]; dieet?: Dieet | null | undefined },
  account: Voeding,
): Verschil {
  const opAccount = new Set(teVermijdenAllergenen(account));
  const meer = [...new Set(toestel.allergieen)].filter(
    (a) => !opAccount.has(a) && ALLERGENEN.some((x) => x.id === a),
  );
  const tDieet = toestel.dieet ?? null;
  const anderDieet = tDieet !== null && tDieet !== "alles" && tDieet !== (account.dieet ?? null);
  if (meer.length)
    return { soort: "toestel-heeft-meer", allergieen: meer, dieet: anderDieet ? tDieet : null };
  if (anderDieet && tDieet) return { soort: "ander-dieet", dieet: tDieet };
  return { soort: "gelijk" };
}

/** Unie: niets gaat verloren (veiligste keuze). Het dieet van `voorrang`. */
export function voegVoedingSamen(voorrang: Voeding, ander: Voeding): Voeding {
  const termen: string[] = [];
  for (const t of [...voorrang.uitsluitingen, ...ander.uitsluitingen]) {
    if (termen.length >= MAX_TERMEN) break;
    if (!termen.some((x) => x.toLowerCase() === t.toLowerCase())) termen.push(t);
  }
  return normaliseerVoeding({
    allergieen: [...voorrang.allergieen, ...ander.allergieen],
    intoleranties: [...voorrang.intoleranties, ...ander.intoleranties],
    dieet: voorrang.dieet ?? ander.dieet,
    uitsluitingen: termen,
  });
}

export type Bewaarbesluit =
  /** Niemand anders wijzigde iets: jouw versie bewaren. */
  | { soort: "door"; voeding: Voeding }
  /** Intussen gewijzigd op een ander toestel: samengevoegd bewaren en melden wat erbij kwam. */
  | { soort: "samengevoegd"; voeding: Voeding; vanAnder: string[]; dieetVanAnder: Dieet | null }
  /** De toestemming werd intussen ingetrokken: niet opnieuw aanmaken zonder nieuwe toestemming. */
  | { soort: "ingetrokken" };

/**
 * Optimistische controle met `bijgewerkt_op`: `verwacht` is de versie waarmee je begon te
 * bewerken (null = er stond nog niets op je account), `huidig` wat er nu staat.
 */
export function beslisBewaren(o: {
  verwacht: string | null | undefined;
  huidig: (Voeding & { bijgewerkt_op?: string | undefined }) | null;
  mijn: Voeding;
}): Bewaarbesluit {
  const mijn = normaliseerVoeding(o.mijn);
  if (!o.huidig) {
    // Jij begon van een accountversie, maar die is weg: iemand trok de toestemming in.
    return o.verwacht ? { soort: "ingetrokken" } : { soort: "door", voeding: mijn };
  }
  if (o.verwacht && o.huidig.bijgewerkt_op === o.verwacht) return { soort: "door", voeding: mijn };
  const hun = normaliseerVoeding(o.huidig);
  if (gelijkeVoeding(hun, mijn)) return { soort: "door", voeding: mijn };
  const samen = voegVoedingSamen(mijn, hun);
  const vanAnder = [
    ...hun.allergieen.filter((a) => !mijn.allergieen.includes(a)).map(allergeenNaam),
    ...hun.intoleranties
      .filter((i) => !mijn.intoleranties.includes(i))
      .map((i) => `${INTOLERANTIES.find((x) => x.id === i)?.naam ?? i} (intolerantie)`),
    ...hun.uitsluitingen
      .filter((t) => !mijn.uitsluitingen.some((m) => m.toLowerCase() === t.toLowerCase()))
      .map((t) => `liever geen ${t}`),
  ];
  const dieetVanAnder = hun.dieet !== mijn.dieet ? hun.dieet : null;
  if (!vanAnder.length) return { soort: "door", voeding: { ...samen, dieet: mijn.dieet } };
  return { soort: "samengevoegd", voeding: samen, vanAnder, dieetVanAnder };
}

export function allergeenNaam(id: string): string {
  return ALLERGENEN.find((a) => a.id === id)?.naam ?? id;
}

/** "Noten, Sesam en Pinda's" */
export function opsomming(xs: readonly string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} en ${xs[xs.length - 1]}`;
}

// ---------- offline kopie van je accountvoeding ----------

/** Alleen wat de veiligheid nodig heeft: allergeencodes en dieet. */
export type VoedingKopie = { allergieen: string[]; dieet?: Dieet; bijgewerkt_op?: string };

export const KOPIE_VOORVOEGSEL = "foodlo:kennismaking:account:";

/** Leest een bewaarde kopie veilig terug (alleen geldige codes). */
export function leesKopie(ruw: string | null): VoedingKopie | null {
  if (!ruw) return null;
  try {
    const k = JSON.parse(ruw) as Partial<VoedingKopie>;
    const v = normaliseerVoeding({
      allergieen: Array.isArray(k.allergieen) ? k.allergieen : [],
      dieet: (k.dieet as Dieet | undefined) ?? null,
    });
    const uit: VoedingKopie = { allergieen: v.allergieen };
    if (v.dieet) uit.dieet = v.dieet;
    if (typeof k.bijgewerkt_op === "string") uit.bijgewerkt_op = k.bijgewerkt_op;
    return uit;
  } catch {
    return null;
  }
}

/** Zelfde veiligheidsinhoud? (Bepaalt of de schermen opnieuw moeten tekenen.) */
export function zelfdeKopie(
  a: { allergieen: readonly string[]; dieet?: Dieet | undefined } | null | undefined,
  b: { allergieen: readonly string[]; dieet?: Dieet | undefined } | null | undefined,
): boolean {
  if (!a || !b) return !a && !b;
  return zelfde(a.allergieen, b.allergieen) && (a.dieet ?? null) === (b.dieet ?? null);
}
