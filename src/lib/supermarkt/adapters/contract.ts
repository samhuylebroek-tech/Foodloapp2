/**
 * M9-D — Contract voor externe koppelingen (winkels en open gegevensbronnen).
 *
 * Status van ELKE adapter hier: **G (geblokkeerd)**. Ze staan uit, doen geen netwerkverkeer en
 * hebben geen sleutels. Ze bestaan zodat een latere, goedgekeurde koppeling op één plek in de app
 * past en vooraf getest is (contracttests met nagebootste antwoorden, zonder netwerk).
 *
 * Regels (SUPERMARKT-INTEGRATIES.md, MASTER-M9):
 * - geen scraping, geen nagebouwde app-API's, nooit inloggen namens de gebruiker;
 * - een winkelkoppeling draait later op de SERVER, met de sleutel op de server (nooit in de browser);
 * - verkeer gaat alleen via de meegegeven `haal`-functie: zonder expliciete `haal` is er geen
 *   netwerk, en een adapter die uit staat, roept `haal` nooit aan;
 * - prijzen van een open bron zijn nooit "actueel" (label "gemelde prijs van <datum>");
 * - allergenen van een open bron zijn alleen een EXTRA waarschuwing; Foodlo's eigen regels
 *   (src/lib/veiligheid.ts) blijven de enige beslissing.
 * Aanzetten kan pas na akkoord van de eigenaar (zie CONFIGURATIE-HANDLEIDING.md, "Winkelkoppelingen").
 */

/** Wat een adapter mag doen (een echte winkel kan meer dan een open bron). */
export type AdapterKan = {
  producten: boolean;
  prijzen: boolean;
  mandje: boolean;
  productinfo: boolean;
};

/** Minimale vorm van `fetch`, zodat tests een nagebootst antwoord kunnen geven. */
export type Haal = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export type AdapterInfo = {
  id: string;
  naam: string;
  soort: "winkel" | "open-bron";
  /** Altijd "G" tot de eigenaar een koppeling goedkeurt. */
  status: "G";
  kan: AdapterKan;
  /** Wat er nodig is voor deze koppeling aan kan (gewone taal, voor de handleiding). */
  nodig: readonly string[];
  /** Waar het onderzoek staat. */
  bron: string;
};

/** Fout als iemand een adapter gebruikt die (nog) uit staat. Gewone taal voor het scherm. */
export class AdapterUit extends Error {
  constructor(naam: string) {
    super(`De koppeling met ${naam} staat uit: er is nog geen akkoord. Er is niets verstuurd.`);
    this.name = "AdapterUit";
  }
}

/** Fout van de bron zelf (netwerk, 5xx, onverwacht antwoord). Nooit stil een lege lijst. */
export class AdapterFout extends Error {
  constructor(naam: string, reden: string) {
    super(`${naam} gaf geen bruikbaar antwoord (${reden}).`);
    this.name = "AdapterFout";
  }
}

export type AdapterOpties = {
  /** Alleen `true` na akkoord van de eigenaar; standaard uit. */
  aan?: boolean | undefined;
  /** De enige weg naar buiten. Zonder `haal` geen netwerk (ook als `aan` waar is). */
  haal?: Haal | undefined;
};

/** Geeft de `haal`-functie terug als de adapter echt mag werken; gooit anders `AdapterUit`. */
export function magHalen(info: AdapterInfo, opties: AdapterOpties): Haal {
  if (!opties.aan || !opties.haal) throw new AdapterUit(info.naam);
  return opties.haal;
}

/** JSON ophalen met nette fouten (geen ruwe foutmeldingen naar het scherm). */
export async function haalJson(info: AdapterInfo, haal: Haal, url: string): Promise<unknown> {
  let antwoord: Awaited<ReturnType<Haal>>;
  try {
    antwoord = await haal(url, { headers: { accept: "application/json" } });
  } catch {
    throw new AdapterFout(info.naam, "geen verbinding");
  }
  if (!antwoord.ok) throw new AdapterFout(info.naam, `status ${antwoord.status}`);
  try {
    return await antwoord.json();
  } catch {
    throw new AdapterFout(info.naam, "onleesbaar antwoord");
  }
}

export const tekstOf = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;
export const getalOf = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
