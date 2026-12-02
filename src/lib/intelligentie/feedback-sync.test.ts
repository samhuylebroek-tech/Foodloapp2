import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  herstelNietVoorMij,
  nietNuLijst,
  nietTonenLijst,
  nietVoorMijLijst,
  registreerFeedbackSchrijver,
  zetAccountFeedback,
  zetNietVoorMij,
} from "./niet-nu";

const DAG = 86400000;
const opslag = new Map<string, string>();

beforeEach(() => {
  opslag.clear();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => opslag.get(k) ?? null,
      setItem: (k: string, v: string) => void opslag.set(k, v),
      removeItem: (k: string) => void opslag.delete(k),
    },
  });
});
afterEach(() => {
  zetAccountFeedback("u1", null);
  registreerFeedbackSchrijver(null);
  vi.unstubAllGlobals();
});

describe("M2: feedback op je account (voorstel 0006)", () => {
  it("wat op een ander toestel 'niet voor mij' werd, geldt hier ook", () => {
    zetAccountFeedback("u1", { nietNu: {}, nietVoorMij: ["r9"] });
    expect(nietVoorMijLijst("u1")).toEqual(["r9"]);
    expect(nietTonenLijst("u1")).toContain("r9");
  });

  it("'niet nu' van het account vervalt na 7 dagen", () => {
    const nu = Date.now();
    zetAccountFeedback("u1", { nietNu: { oud: nu - 8 * DAG, vers: nu - DAG }, nietVoorMij: [] });
    expect(nietNuLijst("u1", nu)).toEqual(["vers"]);
  });

  it("zetten en terugzetten gaan ook naar het account", () => {
    const geschreven: string[] = [];
    registreerFeedbackSchrijver((a, s, u, r) => geschreven.push(`${a}:${s}:${u}:${r}`));
    zetAccountFeedback("u1", { nietNu: {}, nietVoorMij: ["r1"] });
    zetNietVoorMij("u1", "r2");
    herstelNietVoorMij("u1", "r1");
    expect(geschreven).toEqual(["zet:niet_voor_mij:u1:r2", "herstel:niet_voor_mij:u1:r1"]);
    // Terugzetten haalt het ook uit wat van het account kwam: het komt meteen terug in voorstellen.
    expect(nietVoorMijLijst("u1")).toEqual(["r2"]);
  });

  it("een kapotte schrijver breekt het toestel niet", () => {
    registreerFeedbackSchrijver(() => {
      throw new Error("geen netwerk");
    });
    zetNietVoorMij("u1", "r3");
    expect(nietVoorMijLijst("u1")).toEqual(["r3"]);
  });
});

describe("feedbackUitRijen", () => {
  it("rijen → niet nu (binnen 7 dagen) en niet voor mij", async () => {
    vi.doMock("@/lib/module-beschikbaar", () => ({ db: {}, isOntbrekendeTabel: () => false }));
    vi.doMock("@/hooks/useAuth", () => ({ useAuth: () => ({}) }));
    const { feedbackUitRijen } = await import("./feedback-db");
    const nu = Date.parse("2026-12-02T12:00:00Z");
    const f = feedbackUitRijen(
      [
        { recept_id: "a", signaal: "niet_nu", created_at: "2026-12-01T12:00:00Z" },
        { recept_id: "b", signaal: "niet_nu", created_at: "2026-11-20T12:00:00Z" },
        { recept_id: "c", signaal: "niet_voor_mij", created_at: "2026-01-01T00:00:00Z" },
        { recept_id: null, signaal: "niet_voor_mij", created_at: "2026-12-01T00:00:00Z" },
        { recept_id: "d", signaal: "gekozen", created_at: "2026-12-01T00:00:00Z" },
      ],
      nu,
    );
    expect(Object.keys(f.nietNu)).toEqual(["a"]);
    expect(f.nietVoorMij).toEqual(["c"]);
  });
});
