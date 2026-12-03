/**
 * M6 — Vraag Foodlo: gesprek per sessie bewaren, zonder gezondheidsgegevens en zonder voorstellen.
 */
import { describe, expect, it } from "vitest";
import {
  bewaarGesprek,
  GESPREK_PREFIX,
  isGevoeligBericht,
  leesGesprek,
  MAX_BERICHTEN,
  NIET_BEWAARD,
  teBewaren,
  wisAlleGesprekken,
} from "./gesprek-sessie";

function nepOpslag() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

describe("Vraag Foodlo: gesprek per sessie (M6)", () => {
  it("bewaart tekst en onderwerp; na herladen komt het terug", () => {
    const s = nepOpslag();
    bewaarGesprek(
      "u1",
      [
        { id: "a-jij", wie: "jij", tekst: "Wat eten we morgen?" },
        { id: "a", wie: "foodlo", tekst: "Ik begreep: plan morgen.", bron: "regels" },
      ],
      { datum: "2026-12-04", receptId: "r1" },
      s,
    );
    const g = leesGesprek("u1", s);
    expect(g.berichten.map((b) => b.tekst)).toEqual([
      "Wat eten we morgen?",
      "Ik begreep: plan morgen.",
    ]);
    expect(g.onderwerp).toEqual({ datum: "2026-12-04", receptId: "r1" });
    // Een andere gebruiker ziet niets.
    expect(leesGesprek("u2", s).berichten).toEqual([]);
  });

  it("voorstellen komen niet terug (alleen: er was er een)", () => {
    const g = teBewaren([
      {
        id: "a",
        wie: "foodlo",
        tekst: "Ik begreep: maak maandag goedkoper.",
        bron: "regels",
        voorstel: { titel: "x", stappen: [() => 1] },
      },
    ]);
    expect(g.berichten[0]).toEqual({
      id: "a",
      wie: "foodlo",
      tekst: "Ik begreep: maak maandag goedkoper.",
      bron: "regels",
      hadVoorstel: true,
    });
    expect(JSON.stringify(g)).not.toContain("stappen");
  });

  it("geen gezondheidsgegevens: zo'n bericht wordt vervangen", () => {
    expect(isGevoeligBericht("Lotte is allergisch voor noten")).toBe(true);
    expect(isGevoeligBericht("Iets met pompoen voor morgen")).toBe(false);
    expect(isGevoeligBericht("Plan pasta met walnoten op vrijdag")).toBe(false);
    expect(isGevoeligBericht("Iets vegetarisch voor Gust")).toBe(true);
    expect(isGevoeligBericht("Wat zei de arts?")).toBe(true);
    expect(isGevoeligBericht("Een taart voor de kaarsen")).toBe(false);
    const g = teBewaren([
      { id: "1", wie: "jij", tekst: "Zonder gluten, ik heb coeliakie" },
      { id: "2", wie: "foodlo", tekst: "Ik begreep: zonder noten (allergie).", bron: "regels" },
      { id: "3", wie: "jij", tekst: "Plan pasta op vrijdag" },
    ]);
    expect(g.berichten.map((b) => b.tekst)).toEqual([
      NIET_BEWAARD,
      NIET_BEWAARD,
      "Plan pasta op vrijdag",
    ]);
  });

  it("de laatste opdracht zelf niet, en hoogstens 40 berichten", () => {
    const veel = Array.from({ length: 50 }, (_, i) => ({
      id: String(i),
      wie: "jij" as const,
      tekst: `vraag ${i}`,
    }));
    const g = teBewaren(veel, {
      datum: "2026-12-04",
      laatste: { soort: "zonder", wat: "noten" } as never,
    });
    expect(g.berichten).toHaveLength(MAX_BERICHTEN);
    expect(g.berichten[0]!.tekst).toBe("vraag 10");
    expect(g.onderwerp).toEqual({ datum: "2026-12-04" });
  });

  it("afmelden wist alle bewaarde gesprekken (en niets anders)", () => {
    const s = nepOpslag();
    s.setItem(`${GESPREK_PREFIX}u1`, "{}");
    s.setItem(`${GESPREK_PREFIX}u2`, "{}");
    s.setItem("iets-anders", "blijft");
    wisAlleGesprekken(s);
    expect([...s.m.keys()]).toEqual(["iets-anders"]);
  });

  it("kapotte of lege opslag: gewoon een leeg gesprek", () => {
    const s = nepOpslag();
    s.setItem(`${GESPREK_PREFIX}u1`, "{kapot");
    expect(leesGesprek("u1", s).berichten).toEqual([]);
    expect(leesGesprek(null, s).berichten).toEqual([]);
    bewaarGesprek("u1", [], undefined, s);
    expect(s.getItem(`${GESPREK_PREFIX}u1`)).toBeNull();
  });
});
