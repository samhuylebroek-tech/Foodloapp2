import { describe, expect, it } from "vitest";
import { allergenenIn } from "@/lib/allergenen";
import { kostMaaltijd } from "@/lib/budget";
import { metStartcatalogus } from "@/lib/inspiratie";
import { pastBijDieet } from "@/lib/veiligheid";
import { isStartcatalogus, startId, startRecept, STARTCATALOGUS } from "@/lib/startcatalogus";

const heeft = (tag: string) => STARTCATALOGUS.filter((r) => r.tags.includes(tag));
const minuten = (r: { prep_minutes: number; cook_minutes: number }) =>
  r.prep_minutes + r.cook_minutes;

describe("A-018 startcatalogus", () => {
  it("bevat minstens 60 volledige recepten met unieke titels, slugs en id's", () => {
    expect(STARTCATALOGUS.length).toBeGreaterThanOrEqual(60);
    expect(new Set(STARTCATALOGUS.map((r) => r.title)).size).toBe(STARTCATALOGUS.length);
    expect(new Set(STARTCATALOGUS.map((r) => r.slug)).size).toBe(STARTCATALOGUS.length);
    expect(new Set(STARTCATALOGUS.map((r) => r.id)).size).toBe(STARTCATALOGUS.length);
    for (const r of STARTCATALOGUS) {
      expect(r.ingredienten.length, r.title).toBeGreaterThanOrEqual(4);
      expect(r.instructions.length, r.title).toBeGreaterThanOrEqual(3);
      expect(r.servings, r.title).toBeGreaterThan(0);
      expect(minuten(r), r.title).toBeGreaterThan(0);
      expect(r.description.length, r.title).toBeGreaterThan(20);
      // Hoeveelheid bij (bijna) elk ingrediënt; alleen "naar smaak" mag zonder.
      const zonder = r.ingredienten.filter((i) => i.quantity === null);
      expect(zonder.length, r.title).toBeLessThanOrEqual(1);
      for (const i of r.ingredienten)
        if (i.quantity !== null) expect(i.quantity).toBeGreaterThan(0);
    }
  });

  it("is gevarieerd: vegetarisch, vegan, vis, vlees, snel, budget, kind, ontbijt, lunch, seizoen", () => {
    expect(heeft("vegetarisch").length).toBeGreaterThanOrEqual(25);
    expect(heeft("vegan").length).toBeGreaterThanOrEqual(12);
    expect(heeft("vis").length).toBeGreaterThanOrEqual(8);
    expect(heeft("vlees").length).toBeGreaterThanOrEqual(14);
    expect(heeft("glutenvrij").length).toBeGreaterThanOrEqual(15);
    expect(heeft("notenvrij").length).toBeGreaterThanOrEqual(50);
    expect(heeft("snel").length).toBeGreaterThanOrEqual(10);
    expect(heeft("budget").length).toBeGreaterThanOrEqual(15);
    expect(heeft("kindvriendelijk").length).toBeGreaterThanOrEqual(15);
    expect(heeft("ontbijt").length).toBeGreaterThanOrEqual(6);
    expect(heeft("lunch").length).toBeGreaterThanOrEqual(8);
    for (const s of ["lente", "zomer", "herfst", "winter"])
      expect(heeft(s).length, s).toBeGreaterThanOrEqual(8);
  });

  it("de labels kloppen met de ingrediënten (dieet en allergenen)", () => {
    for (const r of STARTCATALOGUS) {
      const g = { title: r.title, tags: r.tags, ingredienten: r.ingredienten.map((i) => i.name) };
      if (r.tags.includes("vegetarisch"))
        expect(pastBijDieet(g, "vegetarisch"), r.title).toBe(true);
      if (r.tags.includes("vegan")) expect(pastBijDieet(g, "veganistisch"), r.title).toBe(true);
      if (r.tags.includes("vlees")) expect(pastBijDieet(g, "vegetarisch"), r.title).toBe(false);
      if (r.tags.includes("vis")) {
        expect(pastBijDieet(g, "vegetarisch"), r.title).toBe(false);
        expect(pastBijDieet(g, "pescotarisch"), r.title).toBe(true);
      }
      const noten = allergenenIn([...g.ingredienten, r.title], ["noten", "pindas"]);
      expect(r.tags.includes("notenvrij"), r.title).toBe(noten.length === 0);
      const gluten = allergenenIn([...g.ingredienten, r.title], ["gluten"]);
      expect(r.tags.includes("glutenvrij"), r.title).toBe(gluten.length === 0);
      // Alleen maaltijdsoorten die de planner kent.
      expect(["hoofdgerecht", "soep", "salade", "ontbijt", "bijgerecht"]).toContain(r.category);
    }
  });

  it("elk recept heeft een kostschatting uit de bestaande richtprijzen", () => {
    for (const r of STARTCATALOGUS) {
      const k = kostMaaltijd(r.ingredienten, r.servings, r.servings);
      expect(k, r.title).not.toBeNull();
      expect(k!.dekking, r.title).toBeGreaterThanOrEqual(0.75);
      expect(k!.totaal, r.title).toBeGreaterThan(0);
    }
  });

  it("vaste id's en opzoeken", () => {
    expect(startId(0)).toBe("f00dca7a-0000-4000-8000-000000000001");
    expect(isStartcatalogus(STARTCATALOGUS[3]!.id)).toBe(true);
    expect(isStartcatalogus("eeeeeeee-0000-4000-8000-000000000010")).toBe(false);
    expect(startRecept(STARTCATALOGUS[3]!.id)?.title).toBe(STARTCATALOGUS[3]!.title);
  });

  it("samen met de tabel: geen dubbele titels, de tabel wint", () => {
    const tabel = [{ ...STARTCATALOGUS[0]!, id: "tabel-1", description: "uit de tabel" }];
    const samen = metStartcatalogus(tabel);
    expect(samen.length).toBe(STARTCATALOGUS.length);
    expect(samen.filter((r) => r.title === STARTCATALOGUS[0]!.title)).toHaveLength(1);
    expect(samen[0]!.description).toBe("uit de tabel");
  });
});
