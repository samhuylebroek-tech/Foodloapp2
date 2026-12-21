import { describe, expect, it } from "vitest";
import {
  BEVESTIGING_MOGELIJK,
  bestelStatusTekst,
  OngeldigeStap,
  volgendeStatus,
  type BestelGebeurtenis,
  type BestelStatus,
} from "./bestelstatus";

const ALLE: BestelStatus[] = [
  "lijst",
  "gekoppeld",
  "gecontroleerd",
  "testmandje",
  "overgedragen",
  "wacht-op-bevestiging",
  "bevestigd",
  "mislukt",
];
const echt: BestelGebeurtenis = {
  soort: "bevestiging",
  bron: "winkel-server",
  referentie: "CG-123456",
  gecontroleerd: true,
};

describe("M10-C C-12 — bestelstatus", () => {
  it("in deze build is 'bevestigd' vanuit geen enkele status bereikbaar", () => {
    expect(BEVESTIGING_MOGELIJK).toBe(false);
    for (const s of ALLE) {
      expect(() => volgendeStatus(s, echt)).toThrow(OngeldigeStap);
      expect(() => volgendeStatus(s, { soort: "open-checkout", officieel: true })).toThrow();
    }
  });

  it("gewone stroom: lijst → gekoppeld → gecontroleerd → testmandje (eindpunt)", () => {
    let s: BestelStatus = "lijst";
    s = volgendeStatus(s, { soort: "koppel" });
    s = volgendeStatus(s, { soort: "controleer" });
    s = volgendeStatus(s, { soort: "testmandje" });
    expect(s).toBe("testmandje");
    for (const g of [
      { soort: "overdragen", via: "webwinkel" },
      { soort: "controleer" },
      { soort: "open-checkout", officieel: true },
      echt,
    ] as BestelGebeurtenis[])
      expect(() => volgendeStatus("testmandje", g, true)).toThrow(OngeldigeStap);
  });

  it("testmandje alleen na nakijken (stap 11)", () => {
    expect(() => volgendeStatus("gekoppeld", { soort: "testmandje" })).toThrow();
  });

  it("overdragen (je bestelt zelf) is geen bestelling", () => {
    expect(volgendeStatus("lijst", { soort: "overdragen", via: "tekst" })).toBe("overgedragen");
    expect(bestelStatusTekst("overgedragen", "Colruyt")).toBe(
      "Meegenomen bij Colruyt: je bestelt en betaalt zelf in de winkel",
    );
    expect(() => volgendeStatus("overgedragen", echt, true)).toThrow();
  });

  it("toekomstige partnerroute: alleen een gecontroleerde serverbevestiging telt", () => {
    const wacht = volgendeStatus(
      "gecontroleerd",
      { soort: "open-checkout", officieel: true },
      true,
    );
    expect(wacht).toBe("wacht-op-bevestiging");
    expect(() =>
      volgendeStatus("gecontroleerd", { soort: "open-checkout", officieel: false }, true),
    ).toThrow();
    for (const nep of [
      { ...echt, bron: "browser" },
      { ...echt, bron: "gebruiker" },
      { ...echt, bron: "test" },
      { ...echt, gecontroleerd: false },
      { ...echt, referentie: " " },
      { ...echt, referentie: "TEST-000123" },
    ] as BestelGebeurtenis[])
      expect(() => volgendeStatus(wacht, nep, true)).toThrow(OngeldigeStap);
    expect(volgendeStatus(wacht, echt, true)).toBe("bevestigd");
    expect(volgendeStatus(wacht, { soort: "mislukt", reden: "betaling geweigerd" }, true)).toBe(
      "mislukt",
    );
    expect(volgendeStatus("mislukt", { soort: "opnieuw" })).toBe("gecontroleerd");
  });

  it("geen enkele tekst zegt 'besteld' behalve een echte bevestiging", () => {
    for (const s of ALLE.filter((x) => x !== "bevestigd")) {
      const t = bestelStatusTekst(s);
      expect(/(^|\s)besteld\b/i.test(t) && !/niets besteld|nog niet besteld/i.test(t)).toBe(false);
    }
  });
});
