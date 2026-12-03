import { describe, expect, it } from "vitest";
import { fotoLeesKost, tekstUitDetecties, textDetectorKlasse, verschuif } from "@/lib/capture/foto";
import { leesReceptTekst } from "@/lib/recept-tekst";

const blok = (rawValue: string, x: number, y: number, height = 20) => ({
  rawValue,
  boundingBox: { x, y, width: 100, height },
});

describe("tekst op het toestel (TextDetector)", () => {
  it("alleen als de browser TextDetector kent", () => {
    expect(textDetectorKlasse({ TextDetector: class {} })).not.toBeNull();
    expect(textDetectorKlasse({})).toBeNull();
  });

  it("zet blokken in leesvolgorde en voegt blokken op dezelfde regel samen", () => {
    const tekst = tekstUitDetecties([
      blok("2 uien", 10, 80),
      blok("Stoofvlees", 10, 10),
      blok("1 kg", 10, 50),
      blok("rundvlees", 120, 52),
      blok("  ", 0, 0),
    ]);
    expect(tekst).toBe("Stoofvlees\n1 kg rundvlees\n2 uien");
  });

  it("de gelezen tekst gaat door dezelfde parser als plakken", () => {
    const tekst = tekstUitDetecties(
      [
        "Tomatensoep",
        "Ingrediënten",
        "1 kg tomaten",
        "1 ui",
        "Bereiding",
        "Kook alles 20 minuten.",
      ].map((t, i) => blok(t, 10, i * 30)),
    );
    const { recept } = leesReceptTekst(tekst);
    expect(recept.title).toBe("Tomatensoep");
    expect(recept.ingredients).toHaveLength(2);
    expect(recept.instructions).toHaveLength(1);
  });
});

describe("volgorde van de foto's", () => {
  it("hoger, lager, en niet voorbij de randen", () => {
    expect(verschuif(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(verschuif(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(verschuif(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(verschuif(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});

describe("A-057: kost per foto, vooraf gezegd", () => {
  it("per foto één keer 'foto lezen'", () => {
    expect(fotoLeesKost(3, 1, 20)).toEqual({
      totaal: 3,
      tekst: "Kost 3 credits. Je hebt er nog 20.",
      genoeg: true,
    });
    expect(fotoLeesKost(3, 4, 20)?.tekst).toBe(
      "Kost 12 credits: 3 credits per foto, 4 foto's. Je hebt er nog 20.",
    );
  });

  it("te weinig credits: zegt wat je kan doen", () => {
    const k = fotoLeesKost(3, 4, 10);
    expect(k?.genoeg).toBe(false);
    expect(k?.tekst).toContain("haal een foto weg of lees op dit toestel");
  });

  it("gratis of onbekend saldo", () => {
    expect(fotoLeesKost(0, 4, 5)).toBeNull();
    expect(fotoLeesKost(1, 1, null)).toEqual({ totaal: 1, tekst: "Kost 1 credit.", genoeg: true });
    expect(fotoLeesKost(2, 9, null)?.totaal).toBe(8);
  });
});
