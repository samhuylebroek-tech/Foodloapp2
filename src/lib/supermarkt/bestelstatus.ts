/**
 * M10-C (C-12, DEEL 4F stappen 11–15) — de status van een mandje, als vaste toestandsmachine.
 *
 * Regel (masterplan 4F, stap 14–15): de gebruiker bevestigt zelf bestelling en betaling bij de
 * winkel; een bestelling heet pas "bevestigd" na een ECHTE bevestiging van de winkel via een
 * officiële koppeling. In deze build bestaat zo'n koppeling niet (status G): `BEVESTIGING_MOGELIJK`
 * is `false`, dus "bevestigd" is onbereikbaar. Een testmandje blijft altijd TEST.
 *
 * Stappen: lijst → gekoppeld (producten gekozen) → gecontroleerd (gebruiker keek het mandje na) →
 *   testmandje (testwinkel)            — eindpunt, nooit verder;
 *   overgedragen (tekst/webwinkel/zoeklinks: je bestelt zelf) — eindpunt in deze build;
 *   wacht-op-bevestiging (officiële checkout geopend) → bevestigd | mislukt   — alleen met partner.
 */
export type BestelStatus =
  | "lijst"
  | "gekoppeld"
  | "gecontroleerd"
  | "testmandje"
  | "overgedragen"
  | "wacht-op-bevestiging"
  | "bevestigd"
  | "mislukt";

export type BestelGebeurtenis =
  | { soort: "koppel" }
  | { soort: "controleer" }
  | { soort: "testmandje" }
  | { soort: "overdragen"; via: "tekst" | "webwinkel" | "zoeklinks" | "afdruk" }
  | { soort: "open-checkout"; officieel: boolean }
  | {
      soort: "bevestiging";
      /** Moet van de winkel komen via de server (nooit van de browser of de gebruiker). */
      bron: "winkel-server" | "browser" | "gebruiker" | "test";
      referentie: string;
      /** Door de server gecontroleerd (handtekening/webhook-geheim). */
      gecontroleerd: boolean;
    }
  | { soort: "mislukt"; reden: string }
  | { soort: "opnieuw" };

/** Is er in deze build een officiële winkelkoppeling die een bestelling kan bevestigen? Nee (G). */
export const BEVESTIGING_MOGELIJK = false;

export class OngeldigeStap extends Error {
  constructor(van: BestelStatus, gebeurtenis: BestelGebeurtenis["soort"]) {
    super(`Dat kan niet: van "${van}" naar "${gebeurtenis}".`);
    this.name = "OngeldigeStap";
  }
}

/**
 * Volgende status, of `OngeldigeStap`. Pure functie: geen netwerk, geen opslag.
 * `mogelijk` alleen voor tests van de toekomstige partnerroute; de app gebruikt de standaard.
 */
export function volgendeStatus(
  huidig: BestelStatus,
  g: BestelGebeurtenis,
  mogelijk: boolean = BEVESTIGING_MOGELIJK,
): BestelStatus {
  switch (g.soort) {
    case "koppel":
      if (huidig === "lijst" || huidig === "gekoppeld" || huidig === "gecontroleerd")
        return "gekoppeld";
      break;
    case "controleer":
      if (huidig === "gekoppeld" || huidig === "gecontroleerd") return "gecontroleerd";
      break;
    case "testmandje":
      // Stap 11: eerst het mandje nakijken.
      if (huidig === "gecontroleerd") return "testmandje";
      break;
    case "overdragen":
      // Overdragen kan altijd vanaf de lijst (kopiëren, afdrukken) of na controle; een testmandje
      // blijft een testmandje (het overdragen ervan bestelt niets).
      if (huidig === "lijst" || huidig === "gekoppeld" || huidig === "gecontroleerd")
        return "overgedragen";
      if (huidig === "overgedragen") return "overgedragen";
      break;
    case "open-checkout":
      if (g.officieel && mogelijk && huidig === "gecontroleerd") return "wacht-op-bevestiging";
      break;
    case "bevestiging":
      if (
        mogelijk &&
        huidig === "wacht-op-bevestiging" &&
        g.bron === "winkel-server" &&
        g.gecontroleerd &&
        g.referentie.trim().length > 0 &&
        !/^TEST-/i.test(g.referentie)
      )
        return "bevestigd";
      break;
    case "mislukt":
      if (huidig === "wacht-op-bevestiging" || huidig === "gecontroleerd") return "mislukt";
      break;
    case "opnieuw":
      if (huidig === "mislukt") return "gecontroleerd";
      break;
  }
  throw new OngeldigeStap(huidig, g.soort);
}

/** Gewone taal per status (scherm). Nooit "besteld" tenzij echt bevestigd. */
export function bestelStatusTekst(s: BestelStatus, winkel?: string | null): string {
  const bij = winkel ? ` bij ${winkel}` : "";
  switch (s) {
    case "lijst":
      return "Boodschappenlijst";
    case "gekoppeld":
      return "Producten gekozen";
    case "gecontroleerd":
      return "Mandje nagekeken";
    case "testmandje":
      return "Testmandje: niets besteld";
    case "overgedragen":
      return `Meegenomen${bij}: je bestelt en betaalt zelf in de winkel`;
    case "wacht-op-bevestiging":
      return `Wacht op bevestiging${bij}: nog niet besteld`;
    case "bevestigd":
      return `Bestelling bevestigd${bij}`;
    case "mislukt":
      return "Niet gelukt: er is niets besteld";
  }
}
