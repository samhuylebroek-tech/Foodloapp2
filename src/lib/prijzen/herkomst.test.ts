import { describe, expect, it } from "vitest";
import {
  herkomstVanTotaal,
  MAX_DAGEN_ACTUEEL,
  ONBEKEND,
  prijsLabel,
  prijsUitleg,
  RICHTPRIJS,
  soortVanWaarneming,
  teltMee,
  waarneming,
} from "./herkomst";

const NU = new Date("2026-12-08T12:00:00");

describe("prijsherkomst (D-01)", () => {
  it("vijf labels, overal dezelfde woorden", () => {
    expect(prijsLabel(waarneming({ bron: "winkel", tijdstip: "2026-12-03" }, NU), NU)).toBe(
      "Winkelprijs van 3 dec.",
    );
    expect(prijsLabel(waarneming({ bron: "eigen", tijdstip: "2026-12-03" }, NU), NU)).toBe(
      "Jouw prijs van 3 dec.",
    );
    expect(prijsLabel(waarneming({ bron: "eigen", tijdstip: "2026-09-01" }, NU), NU)).toBe(
      "Oudere prijs (1 sep.)",
    );
    expect(prijsLabel(RICHTPRIJS, NU)).toBe("Richtprijs");
    expect(prijsLabel({ soort: "geschat", bron: "richtprijs" }, NU)).toBe("Schatting");
    expect(prijsLabel(ONBEKEND, NU)).toBe("Prijs onbekend");
  });

  it("ouder dan 60 dagen = oudere prijs; zonder datum nooit actueel", () => {
    const grens = new Date(NU);
    grens.setDate(grens.getDate() - MAX_DAGEN_ACTUEEL);
    const dag = grens.toISOString().slice(0, 10);
    expect(soortVanWaarneming({ bron: "eigen", tijdstip: dag }, NU)).toBe("geverifieerd");
    grens.setDate(grens.getDate() - 2);
    expect(
      soortVanWaarneming({ bron: "eigen", tijdstip: grens.toISOString().slice(0, 10) }, NU),
    ).toBe("ouder");
    expect(soortVanWaarneming({ bron: "winkel", tijdstip: null }, NU)).toBe("ouder");
    expect(soortVanWaarneming({ bron: "winkel", tijdstip: "geen datum" }, NU)).toBe("ouder");
    // Gemelde prijzen (Open Prices) zijn nooit actueel.
    expect(soortVanWaarneming({ bron: "gemeld", tijdstip: "2026-12-07" }, NU)).toBe("ouder");
    expect(prijsLabel(waarneming({ bron: "gemeld", tijdstip: "2026-12-07" }, NU), NU)).toBe(
      "Gemelde prijs van 7 dec.",
    );
  });

  it("testgegevens zijn altijd zichtbaar als test, nooit als winkelprijs", () => {
    const h = { soort: "geverifieerd" as const, bron: "test" as const, test: true };
    expect(prijsLabel(h, NU)).toBe("Testprijs (verzonnen)");
    expect(prijsUitleg(h, NU)).toMatch(/verzonnen/);
    expect(herkomstVanTotaal([h, RICHTPRIJS]).test).toBe(true);
  });

  it("onbekend telt nooit mee", () => {
    expect(teltMee(ONBEKEND)).toBe(false);
    expect(teltMee(RICHTPRIJS)).toBe(true);
    expect(prijsUitleg(ONBEKEND, NU)).toMatch(/telt niet mee/);
  });

  it("totaal: leeg of alles onbekend = onbekend; richtprijzen of iets onbekend = schatting", () => {
    expect(herkomstVanTotaal([]).soort).toBe("onbekend");
    expect(herkomstVanTotaal([ONBEKEND, ONBEKEND]).soort).toBe("onbekend");
    expect(herkomstVanTotaal([RICHTPRIJS, RICHTPRIJS]).soort).toBe("geschat");
    const eigen = waarneming({ bron: "eigen", tijdstip: "2026-12-05", winkel: "Colruyt" }, NU);
    expect(herkomstVanTotaal([eigen, ONBEKEND]).soort).toBe("geschat");
    expect(herkomstVanTotaal([eigen, RICHTPRIJS]).soort).toBe("geschat");
  });

  it("totaal van alleen eigen prijzen: zwakste soort en oudste datum", () => {
    const nieuw = waarneming({ bron: "eigen", tijdstip: "2026-12-05", winkel: "Colruyt" }, NU);
    const oud = waarneming({ bron: "eigen", tijdstip: "2026-08-01", winkel: "Colruyt" }, NU);
    const t = herkomstVanTotaal([nieuw, oud]);
    expect(t.soort).toBe("ouder");
    expect(t.tijdstip).toBe("2026-08-01");
    expect(t.winkel).toBe("Colruyt");
    expect(herkomstVanTotaal([nieuw, nieuw]).soort).toBe("geverifieerd");
  });
});
