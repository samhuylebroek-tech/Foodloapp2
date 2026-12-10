// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  bewaarToestelMandje,
  leesMandje,
  leesOverdrachten,
  leesToestelMandjes,
  MAX_TOESTEL_MANDJES,
  statusVan,
  zetOverdracht,
} from "./mandje-geschiedenis";

const m = (id: string) => ({
  id,
  referentie: "TEST-000001",
  created_at: "2026-12-08T10:00:00Z",
  regels: [{ lijst: "melk", product: "Melk (test)", aantal: 1, prijs_cent: 109 }],
  totaal_cent: 109,
  zonder_prijs: 0,
  niet_gevonden: ["citroen"],
});

describe("mandjegeschiedenis (D-08)", () => {
  beforeEach(() => window.localStorage.clear());
  it("op het toestel: nieuwste eerst, hooguit 10", () => {
    for (let i = 0; i < 12; i++) bewaarToestelMandje("u", m(`m${i}`));
    const l = leesToestelMandjes("u");
    expect(l.length).toBe(MAX_TOESTEL_MANDJES);
    expect(l[0]!.id).toBe("m11");
  });
  it("status: testmandje tot je het meeneemt; nooit 'besteld'", () => {
    expect(statusVan("x", {})).toEqual({ status: "testmandje", winkel: null });
    zetOverdracht("u", "x", "Delhaize");
    expect(statusVan("x", leesOverdrachten("u"))).toEqual({
      status: "overgedragen",
      winkel: "Delhaize",
    });
  });
  it("ongeldige rijen vallen weg", () => {
    expect(leesMandje({ id: 1 })).toBeNull();
    expect(leesMandje({ id: "a", referentie: "TEST-1", regels: [{ product: 3 }] })?.regels).toEqual(
      [],
    );
  });
});
