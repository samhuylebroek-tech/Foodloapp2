/**
 * Persoonlijke kennismaking (Smart Onboarding). Kort, alles optioneel.
 *
 * Privacy: dieet en allergieën zijn (mogelijk) gezondheidsgegevens (AVG art. 9). Zolang
 * voorstel 0004 (BUG-119) niet uitgevoerd is, zijn weekmenuvoorkeuren op het account leesbaar
 * voor gezinsleden. Daarom blijven ervaring, dieet, allergieën, gezin en planwijze **alleen op
 * dit toestel**. Alleen de kooktijd gaat naar je weekmenu-instelling (`maxMinuten`), en het
 * dieet alleen als je dat zelf aanvinkt.
 */
import type { WeekmenuInstelling } from "@/lib/voorkeuren";
import { KOPIE_VOORVOEGSEL, leesKopie, zelfdeKopie } from "@/lib/gezondheid/voeding-sync";

export type Ervaring = "nieuw" | "soms" | "graag";
export type Dieet = "alles" | "weinig-vlees" | "pescotarisch" | "vegetarisch" | "veganistisch";
export type Planwijze = "week" | "dag" | "voorstel";
export type Gezinsgrootte = "1" | "2" | "3-4" | "5+";

export type Kennismaking = {
  ervaring?: Ervaring;
  dieet?: Dieet;
  allergieen: string[];
  gezin?: Gezinsgrootte;
  kooktijd?: 0 | 20 | 30 | 45;
  planwijze?: Planwijze;
  dieetInWeekmenu?: boolean;
  bijgewerkt?: string;
};

export const LEEG: Kennismaking = { allergieen: [] };

/**
 * Standaard aantal personen bij het inplannen, uit de gezinsgrootte van de kennismaking
 * (ronde 3, FR-W-04). Zonder antwoord blijft het 4, zoals voorheen. Je kan het altijd aanpassen.
 */
export function standaardPersonen(k: Pick<Kennismaking, "gezin">): number {
  switch (k.gezin) {
    case "1":
      return 1;
    case "2":
      return 2;
    case "3-4":
      return 4;
    case "5+":
      return 5;
    default:
      return 4;
  }
}

const sleutel = (userId: string) => `foodlo:kennismaking:${userId}`;

/**
 * Persoonlijke voeding op het account (voorstel 0009), alleen na toestemming. In het geheugen;
 * daarnaast een offline kopie (alleen allergeencodes en dieet) onder hetzelfde voorvoegsel als de
 * kennismaking, zodat de waarschuwingen ook werken als je zonder internet start (M2, A-035). Bij
 * afmelden gewist. De veiligheidsregels lezen toestel en account samen (strengste kant).
 */
type AccountKopie = { allergieen: string[]; dieet?: Dieet };
const accountVoeding = new Map<string, AccountKopie | null>();
const kopieSleutel = (userId: string) => `${KOPIE_VOORVOEGSEL}${userId}`;

/** Versie van je accountvoeding in dit tabblad: verandert alleen als de inhoud verandert. */
let voedingVersie = 0;
const luisteraars = new Set<() => void>();
let eigenWijzigingTot = 0;
let laatsteWasEigen = false;

export function abonneerVoeding(f: () => void): () => void {
  luisteraars.add(f);
  return () => luisteraars.delete(f);
}
export const leesVoedingVersie = () => voedingVersie;
/** Was de laatste wijziging van dit toestel of de eerste keer laden (dan geen melding)? */
export const laatsteWijzigingEigen = () => laatsteWasEigen;
/** Roep dit vlak vóór je zelf bewaart: dan meldt de app geen wijziging "van elders". */
export function markeerEigenWijziging(ms = 8000) {
  eigenWijzigingTot = Date.now() + ms;
}

function leesKopieVan(userId: string): AccountKopie | null {
  try {
    return leesKopie(window.localStorage.getItem(kopieSleutel(userId)));
  } catch {
    return null;
  }
}

/** Wat de veiligheid nu van je account weet: geheugen, anders de offline kopie. */
function accountVan(userId: string): AccountKopie | null {
  if (accountVoeding.has(userId)) return accountVoeding.get(userId) ?? null;
  return leesKopieVan(userId);
}

export function zetAccountVoeding(
  userId: string,
  v: AccountKopie | null,
  opties: { bijgewerkt_op?: string | undefined } = {},
) {
  const voor = accountVan(userId);
  // "Bekend": in dit tabblad al geladen (ook "niets") of een offline kopie op het toestel.
  const bekend = accountVoeding.has(userId) || !!voor;
  accountVoeding.set(userId, v);
  try {
    if (v) {
      window.localStorage.setItem(
        kopieSleutel(userId),
        JSON.stringify({
          ...v,
          ...(opties.bijgewerkt_op ? { bijgewerkt_op: opties.bijgewerkt_op } : {}),
        }),
      );
    } else window.localStorage.removeItem(kopieSleutel(userId));
  } catch {
    /* privévenster: alleen in het geheugen */
  }
  if (!zelfdeKopie(voor, v)) {
    // Melden alleen als de stand al bekend was en de wijziging niet van dit toestel kwam.
    laatsteWasEigen = Date.now() < eigenWijzigingTot || !bekend;
    voedingVersie++;
    for (const f of luisteraars) f();
  }
}

/** Staat er een (offline) kopie van je accountvoeding op dit toestel? */
export function heeftAccountKopie(userId: string | null | undefined): boolean {
  return !!userId && !!accountVan(userId);
}

/** Toestel + account samen; dit gebruiken alle veiligheidsregels. */
export function leesKennismaking(userId: string | null | undefined): Kennismaking {
  const k = leesToestelKennismaking(userId);
  const a = userId ? accountVan(userId) : undefined;
  if (!a) return k;
  const uit: Kennismaking = { ...k, allergieen: [...new Set([...k.allergieen, ...a.allergieen])] };
  const dieet = a.dieet ?? k.dieet;
  if (dieet) uit.dieet = dieet;
  return uit;
}

/** Alleen wat op dit toestel staat (om de kennismaking te bewerken). */
export function leesToestelKennismaking(userId: string | null | undefined): Kennismaking {
  if (!userId) return LEEG;
  try {
    const ruw = window.localStorage.getItem(sleutel(userId));
    if (!ruw) return LEEG;
    const k = JSON.parse(ruw) as Partial<Kennismaking>;
    return { ...LEEG, ...k, allergieen: Array.isArray(k.allergieen) ? k.allergieen : [] };
  } catch {
    return LEEG;
  }
}

export function bewaarKennismaking(userId: string, k: Kennismaking) {
  try {
    window.localStorage.setItem(
      sleutel(userId),
      JSON.stringify({ ...k, bijgewerkt: new Date().toISOString() }),
    );
  } catch {
    /* privévenster: niets bewaren */
  }
}

export function wisKennismaking(userId: string) {
  try {
    window.localStorage.removeItem(sleutel(userId));
  } catch {
    /* niets */
  }
}

/** Wat gaat er naar de weekmenu-instelling (account)? Alleen kooktijd, dieet enkel met toestemming. */
export function naarWeekmenu(k: Kennismaking): Partial<WeekmenuInstelling> {
  const uit: Partial<WeekmenuInstelling> = {};
  if (k.kooktijd !== undefined) uit.maxMinuten = k.kooktijd;
  if (k.dieetInWeekmenu && k.dieet) {
    const per: Record<Dieet, Pick<WeekmenuInstelling, "vlees" | "vis" | "vega">> = {
      alles: { vlees: 3, vis: 1, vega: 2 },
      "weinig-vlees": { vlees: 1, vis: 1, vega: 4 },
      pescotarisch: { vlees: 0, vis: 2, vega: 4 },
      vegetarisch: { vlees: 0, vis: 0, vega: 6 },
      veganistisch: { vlees: 0, vis: 0, vega: 6 },
    };
    Object.assign(uit, per[k.dieet]);
  }
  return uit;
}

/** Ervaren gebruikers krijgen een kortere rondleiding. */
export function korteRondleiding(k: Kennismaking): boolean {
  return k.ervaring === "graag";
}

/**
 * Bij afmelden of verwijderen: alle kennismakingen van dit toestel wissen. Dieet en allergieën
 * zijn gezondheidsgegevens; op een gedeeld toestel mogen ze niet blijven staan.
 */
export function wisAlleKennismakingen() {
  accountVoeding.clear();
  try {
    const weg: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith("foodlo:kennismaking:")) weg.push(k);
    }
    for (const k of weg) window.localStorage.removeItem(k);
  } catch {
    /* niets */
  }
}
