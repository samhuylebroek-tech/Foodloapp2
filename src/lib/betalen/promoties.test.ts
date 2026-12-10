import { describe, expect, it } from "vitest";
import {
  affiliateLink,
  affiliateVerdeling,
  pasKortingToe,
  PROMOTIE_MODUS,
  type Kortingscode,
} from "./promoties";

describe("affiliate-links (M10-D, testmodus)", () => {
  it("alleen https, gelabeld, rel=sponsored, met de vaste makercode", () => {
    const l = affiliateLink("https://winkel.example/pompoen?kleur=oranje", {
      makerCode: "lotte-kookt",
      partnerNaam: "Hoeve Groen",
    })!;
    expect(l.url).toBe("https://winkel.example/pompoen?kleur=oranje&ref=foodlo-lotte-kookt");
    expect(l.label).toBe("Affiliate-link (test) · Hoeve Groen");
    expect(l.rel).toContain("sponsored");
    expect(l.modus).toBe("test");
    expect(PROMOTIE_MODUS).toBe("test");
  });

  it("weigert http, javascript:, wachtwoorden in de URL en een ongeldige makercode", () => {
    const o = { makerCode: "lotte", partnerNaam: "X" };
    expect(affiliateLink("http://winkel.example/a", o)).toBeNull();
    expect(affiliateLink("javascript:alert(1)", o)).toBeNull();
    expect(affiliateLink("https://jan:geheim@winkel.example/a", o)).toBeNull();
    expect(affiliateLink("https://localhost/a", o)).toBeNull();
    expect(
      affiliateLink("https://winkel.example/a", { ...o, makerCode: "Lotte Kookt!" }),
    ).toBeNull();
  });

  it("haalt persoonsgegevens en volgcodes uit de link", () => {
    const l = affiliateLink(
      "https://winkel.example/a?user_id=123&email=a%40b.be&allergieen=noten&gclid=x&maat=1kg",
      { makerCode: "chef-ahmed", partnerNaam: "X" },
    )!;
    const u = new URL(l.url);
    expect([...u.searchParams.keys()].sort()).toEqual(["maat", "ref"]);
    expect(l.url).not.toMatch(/123|a%40b|noten|gclid/);
  });

  it("commissieverdeling telt altijd op tot het totaal", () => {
    expect(affiliateVerdeling(1000, 70)).toEqual({
      makerCent: 700,
      platformCent: 300,
      modus: "test",
    });
    expect(affiliateVerdeling(333, 50)).toEqual({
      makerCent: 166,
      platformCent: 167,
      modus: "test",
    });
    expect(affiliateVerdeling(-5, 50).makerCent).toBe(0);
    expect(affiliateVerdeling(100, 150).platformCent).toBe(0);
  });
});

describe("kortingscodes (M10-D, testmodus)", () => {
  const codes: Kortingscode[] = [
    {
      code: "WELKOM20",
      soort: "procent",
      waarde: 20,
      geldigVan: "2026-12-01",
      geldigTot: "2026-12-31",
      maxGebruik: 100,
      gebruikt: 3,
      voor: "premium",
    },
    {
      code: "MAKER-5",
      soort: "bedrag",
      waarde: 500,
      geldigVan: "2026-01-01",
      geldigTot: "2026-12-31",
      maxGebruik: null,
      gebruikt: 0,
      voor: "plan-ahmed",
    },
    {
      code: "VOL-OP",
      soort: "procent",
      waarde: 10,
      geldigVan: "2026-01-01",
      geldigTot: "2026-12-31",
      maxGebruik: 1,
      gebruikt: 1,
      voor: "premium",
    },
  ];
  const dag = "2026-12-10";

  it("procent en bedrag, hoofdletterongevoelig; de verdeling klopt tot op de cent", () => {
    const r = pasKortingToe(499, " welkom20 ", codes, { dag, voor: "premium" });
    expect(r.ok && [r.prijsCent, r.kortingCent, r.modus]).toEqual([399, 100, "test"]);
    if (r.ok) {
      const v = r.verdeling;
      expect(v.btwCent + v.betaalkostenCent + v.platformCent + v.makerCent).toBe(399);
    }
    const b = pasKortingToe(399, "MAKER-5", codes, { dag, voor: "plan-ahmed" });
    expect(b.ok && b.prijsCent).toBe(0); // nooit onder 0
  });

  it("duidelijke redenen: onbekend, ander product, te vroeg, verlopen, op", () => {
    const fout = (code: string, d = dag, voor = "premium") => {
      const r = pasKortingToe(499, code, codes, { dag: d, voor });
      return r.ok ? "ok" : r.reden;
    };
    expect(fout("BESTAATNIET")).toBe("Deze code bestaat niet.");
    expect(fout("<script>")).toBe("Deze code bestaat niet.");
    expect(fout("MAKER-5")).toBe("Deze code geldt niet voor dit abonnement.");
    expect(fout("WELKOM20", "2026-11-30")).toBe("Deze code is nog niet geldig.");
    expect(fout("WELKOM20", "2027-01-01")).toBe("Deze code is verlopen.");
    expect(fout("VOL-OP")).toBe("Deze code is al te vaak gebruikt.");
  });
});
