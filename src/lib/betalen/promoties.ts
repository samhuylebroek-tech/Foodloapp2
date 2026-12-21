/**
 * M10-D (DEEL 6, D-04) — affiliate-links en kortingscodes: ALLEEN architectuur en testmodus.
 *
 * - Niets hiervan is actief: geen provider, geen echte commissie, geen echte korting. Alles draagt
 *   het label "test" (`PROMOTIE_MODUS`). Een echte koppeling vraagt dezelfde poort als betalen
 *   (gate G5 in docs/foodlo/BETAALPROVIDER-EISEN.md) plus een eigen migratievoorstel.
 * - Affiliate: een link naar een winkel/merk die een maker of Foodlo commissie kan opleveren.
 *   Altijd zichtbaar gelabeld, `rel="sponsored"`, alleen https, en NOOIT persoonsgegevens in de
 *   URL (geen gebruikers-id, e-mail, allergie …): alleen een vaste campagnecode van de maker.
 *   Een affiliate-link verandert niets aan veiligheid, voorstellen of volgorde.
 * - Kortingscode: een vaste of procentuele korting op een abonnement (Premium of maker).
 *   Puur rekenwerk in eurocent; nooit onder 0, geldigheid en maximum gebruik gecontroleerd.
 *   Btw: de korting gaat van de prijs inclusief btw af; de verdeling volgt `verdeelOpbrengst`.
 */
import { verdeelOpbrengst, type Verdeling } from "./fee";

export const PROMOTIE_MODUS = "test" as const;

// ---------- Affiliate ----------

/** Parameters die nooit in een uitgaande link mogen (persoonsgegevens of volgcodes per persoon). */
const VERBODEN_PARAMS =
  /^(user|user_id|uid|email|e-mail|mail|naam|name|tel|phone|allerg\w*|dieet|diet|gezin\w*|lid\w*|fbclid|gclid|msclkid|_ga|mc_eid)$/i;

export type AffiliateLink = {
  url: string;
  /** Zichtbaar label naast de link. */
  label: string;
  /** Voor het `rel`-attribuut. */
  rel: "sponsored noopener noreferrer nofollow";
  modus: typeof PROMOTIE_MODUS;
};

/**
 * Maakt een veilige affiliate-link, of null als de bestemming niet mag (geen https, geen geldige
 * host, of de maker-code is ongeldig). Verwijdert persoonsgebonden parameters uit de bron-URL.
 */
export function affiliateLink(
  bron: string,
  opties: { makerCode: string; partnerNaam: string },
): AffiliateLink | null {
  let u: URL;
  try {
    u = new URL(bron.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !u.hostname.includes(".") || u.username || u.password) return null;
  if (!/^[a-z0-9-]{3,30}$/.test(opties.makerCode)) return null;
  for (const k of [...u.searchParams.keys()]) if (VERBODEN_PARAMS.test(k)) u.searchParams.delete(k);
  u.searchParams.set("ref", `foodlo-${opties.makerCode}`);
  return {
    url: u.toString(),
    label: `Affiliate-link (test) · ${opties.partnerNaam.trim() || "partner"}`,
    rel: "sponsored noopener noreferrer nofollow",
    modus: PROMOTIE_MODUS,
  };
}

/**
 * Verdeling van een (test)commissie tussen maker en platform, in eurocent. Het makerdeel wordt
 * naar beneden afgerond; het platform krijgt de rest, zodat de som altijd klopt.
 */
export function affiliateVerdeling(
  commissieCent: number,
  makerProcent: number,
): { makerCent: number; platformCent: number; modus: typeof PROMOTIE_MODUS } {
  const totaal = Math.max(0, Math.round(commissieCent));
  const pct = Math.min(100, Math.max(0, makerProcent));
  const makerCent = Math.floor((totaal * pct) / 100);
  return { makerCent, platformCent: totaal - makerCent, modus: PROMOTIE_MODUS };
}

// ---------- Kortingscodes ----------

export type Kortingscode = {
  code: string;
  soort: "procent" | "bedrag";
  /** Procent (1–100) of bedrag in eurocent. */
  waarde: number;
  /** ISO-datums (inclusief). */
  geldigVan: string;
  geldigTot: string;
  /** Hoe vaak de code in totaal gebruikt mag worden (null = onbeperkt). */
  maxGebruik: number | null;
  gebruikt: number;
  /** Alleen voor een bepaald product (bv. "premium" of een makerplan-id). */
  voor: string;
};

export type KortingUitkomst =
  | {
      ok: true;
      prijsCent: number;
      kortingCent: number;
      verdeling: Verdeling;
      modus: typeof PROMOTIE_MODUS;
    }
  | { ok: false; reden: string };

export function normaliseerCode(invoer: string): string {
  return invoer.trim().toUpperCase().replace(/\s+/g, "");
}

export function geldigeCodeVorm(code: string): boolean {
  return /^[A-Z0-9-]{4,20}$/.test(code);
}

/**
 * Past een kortingscode toe op een prijs (eurocent, btw inbegrepen). Geeft een duidelijke reden
 * terug als het niet mag; nooit een negatieve prijs en nooit een stille korting.
 */
export function pasKortingToe(
  prijsCent: number,
  invoer: string,
  codes: readonly Kortingscode[],
  opties: { dag: string; voor: string },
): KortingUitkomst {
  const code = normaliseerCode(invoer);
  if (!geldigeCodeVorm(code)) return { ok: false, reden: "Deze code bestaat niet." };
  const k = codes.find((c) => normaliseerCode(c.code) === code);
  if (!k) return { ok: false, reden: "Deze code bestaat niet." };
  if (k.voor !== opties.voor)
    return { ok: false, reden: "Deze code geldt niet voor dit abonnement." };
  if (opties.dag < k.geldigVan) return { ok: false, reden: "Deze code is nog niet geldig." };
  if (opties.dag > k.geldigTot) return { ok: false, reden: "Deze code is verlopen." };
  if (k.maxGebruik !== null && k.gebruikt >= k.maxGebruik)
    return { ok: false, reden: "Deze code is al te vaak gebruikt." };
  const prijs = Math.max(0, Math.round(prijsCent));
  let korting: number;
  if (k.soort === "procent") {
    if (!(k.waarde > 0 && k.waarde <= 100)) return { ok: false, reden: "Deze code is ongeldig." };
    korting = Math.round((prijs * k.waarde) / 100);
  } else {
    if (!(k.waarde > 0)) return { ok: false, reden: "Deze code is ongeldig." };
    korting = Math.round(k.waarde);
  }
  korting = Math.min(korting, prijs);
  const nieuw = prijs - korting;
  return {
    ok: true,
    prijsCent: nieuw,
    kortingCent: korting,
    verdeling: verdeelOpbrengst(nieuw),
    modus: PROMOTIE_MODUS,
  };
}
