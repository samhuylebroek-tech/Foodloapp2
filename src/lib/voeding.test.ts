// M9 C-04: voedingswaarden per portie, lokaal berekend. Verwachte waarden volgen uit de tabel
// (per 100 g) × gewicht ÷ porties; we testen bekende combinaties en de randgevallen.
import { describe, expect, it } from "vitest";
import { berekenVoeding, canoniek, naarGram, rond, toonGetal, zoutGram } from "./voeding";

describe("canoniek en naarGram", () => {
  it("herkent aliassen en kiest de langste term", () => {
    expect(canoniek("Eieren")).toBe("ei");
    expect(canoniek("zoete aardappel")).toBe("zoeteAardappel");
    expect(canoniek("aardappelen")).toBe("aardappel");
    expect(canoniek("basmatirijst")).toBe("rijst");
    expect(canoniek("iets onbekends xyz")).toBeNull();
    expect(canoniek("   ")).toBeNull();
  });

  it("zet eenheden en stuks om naar gram", () => {
    expect(naarGram(200, "g", "rijst")).toBe(200);
    expect(naarGram(0.5, "kg", "rijst")).toBe(500);
    expect(naarGram(2, "el", "boter")).toBe(30);
    expect(naarGram(2, "stuks", "ei")).toBe(110);
    expect(naarGram(3, "", "ui")).toBe(330);
    expect(naarGram(2, "teentjes", "knoflook")).toBe(8);
    // Onbekend stuk: standaard 100 g; onbekende eenheid: geen schatting.
    expect(naarGram(1, "stuk", null)).toBe(100);
    expect(naarGram(1, "handvol", "rijst")).toBeNull();
  });
});

describe("berekenVoeding", () => {
  it("rekent per portie: 200 g rijst + 2 eieren voor 2 porties", () => {
    const r = berekenVoeding(
      [
        { name: "rijst", quantity: 200, unit: "g" },
        { name: "eieren", quantity: 2, unit: "stuks" },
      ],
      2,
    );
    expect(r.geteld).toBe(2);
    expect(r.totaal).toBe(2);
    expect(r.geschat).toBe(false);
    expect(r.ontbrekend).toEqual([]);
    // rijst 360 kcal/100 g × 2 = 720; ei 143 × 1,1 = 157,3 → 877,3 / 2 porties
    expect(r.perPortie!.kcal).toBeCloseTo(438.65, 2);
    // eiwit: 7 × 2 + 13 × 1,1 = 28,3 → 14,15
    expect(r.perPortie!.eiwit).toBeCloseTo(14.15, 2);
    // natrium: 5 × 2 + 142 × 1,1 = 166,2 → 83,1 mg
    expect(r.perPortie!.natrium).toBeCloseTo(83.1, 2);
    // micro telt mee (vitamine B12 alleen uit ei: 1,1 × 1,1 / 2)
    expect(r.perPortie!.micro.vitB12).toBeCloseTo(0.605, 3);
  });

  it("dubbele porties halveert de waarden per portie", () => {
    const ingr = [
      { name: "aardappelen", quantity: 1, unit: "kg" },
      { name: "boter", quantity: 50, unit: "g" },
    ];
    const twee = berekenVoeding(ingr, 2).perPortie!;
    const vier = berekenVoeding(ingr, 4).perPortie!;
    expect(vier.kcal).toBeCloseTo(twee.kcal / 2, 6);
    expect(vier.vet).toBeCloseTo(twee.vet / 2, 6);
  });

  it("markeert als geschat wanneer niet alles meetelt", () => {
    const r = berekenVoeding(
      [
        { name: "rijst", quantity: 200, unit: "g" },
        { name: "ui", quantity: 1, unit: "stuk" },
        { name: "geheime kruidenmix", quantity: 1, unit: "zakje" },
      ],
      2,
    );
    expect(r.perPortie).not.toBeNull();
    expect(r.geschat).toBe(true);
    expect(r.ontbrekend).toEqual(["geheime kruidenmix"]);
  });

  it("toont niets als er te weinig gegevens zijn (minder dan 2 of minder dan de helft)", () => {
    expect(berekenVoeding([{ name: "rijst", quantity: 100, unit: "g" }], 1).perPortie).toBeNull();
    const weinig = berekenVoeding(
      [
        { name: "rijst", quantity: 100, unit: "g" },
        { name: "ui", quantity: 1, unit: "stuk" },
        { name: "x1", quantity: 1, unit: "g" },
        { name: "x2", quantity: 1, unit: "g" },
        { name: "x3", quantity: 1, unit: "g" },
      ],
      1,
    );
    expect(weinig.perPortie).toBeNull();
    expect(weinig.geschat).toBe(true);
  });

  it("negeert lege namen en telt ontbrekende hoeveelheden als ontbrekend", () => {
    const r = berekenVoeding(
      [
        { name: "", quantity: 100, unit: "g" },
        { name: "rijst", quantity: 100, unit: "g" },
        { name: "melk", quantity: 2, unit: "dl" },
        { name: "suiker", quantity: null, unit: "g" },
      ],
      1,
    );
    expect(r.totaal).toBe(3);
    expect(r.ontbrekend).toContain("suiker");
  });

  it("porties 0 of negatief valt terug op 1 (nooit delen door nul)", () => {
    const ingr = [
      { name: "rijst", quantity: 100, unit: "g" },
      { name: "boter", quantity: 10, unit: "g" },
    ];
    const r0 = berekenVoeding(ingr, 0).perPortie!;
    const r1 = berekenVoeding(ingr, 1).perPortie!;
    expect(Number.isFinite(r0.kcal)).toBe(true);
    expect(r0.kcal).toBeCloseTo(r1.kcal, 6);
  });
});

describe("hulpfuncties", () => {
  it("zout uit natrium, afronden en tonen met decimale komma (Belgische notatie)", () => {
    expect(zoutGram(400)).toBeCloseTo(1, 6);
    expect(rond(3.14159, 2)).toBe(3.14);
    expect(toonGetal(438.65)).toBe("439");
    expect(toonGetal(14.15)).toBe("14,2");
    expect(toonGetal(0.605)).toBe("0,61");
    expect(toonGetal(5)).toBe("5");
  });
});
