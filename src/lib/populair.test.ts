import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const recepten = vi.fn();
vi.mock("@/lib/module-beschikbaar", () => ({
  db: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({
      select: () => ({ in: (_k: string, ids: string[]) => ({ is: () => recepten(ids) }) }),
    }),
  },
}));

import { haalPopulair, veiligPopulair, verborgenTekst, type PopulairItem } from "@/lib/populair";

const kaart = (id: string, title: string, tags: string[] = []) => ({
  id,
  user_id: "maker",
  title,
  image_url: null,
  category: null,
  tags,
  prep_minutes: null,
  cook_minutes: null,
});
const item = (id: string, title: string, ingredienten: string[], tags: string[] = []) =>
  ({ recept: kaart(id, title, tags), ingredienten, telling: "7" }) as PopulairItem;

describe("Populair op Ontdek (M10-D, voorstel 0035)", () => {
  beforeEach(() => {
    rpc.mockReset();
    recepten.mockReset();
  });

  it("zonder de databankfunctie: niet beschikbaar (de rij verdwijnt), geen fout", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "not found" } });
    expect(await haalPopulair()).toEqual({ beschikbaar: false });
    rpc.mockResolvedValue({ data: null, error: { code: "42P01", message: "x" } });
    expect(await haalPopulair()).toEqual({ beschikbaar: false });
  });

  it("andere fouten gaan door (geen stil 'niets populair')", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "stuk" } });
    await expect(haalPopulair()).rejects.toBeTruthy();
  });

  it("houdt de volgorde van de databank, laat tellingen onder 5 en onleesbare recepten weg", async () => {
    rpc.mockResolvedValue({
      data: [
        { recipe_id: "b", telling: "9" },
        { recipe_id: "a", telling: "6" },
        { recipe_id: "x", telling: "minder dan 5" },
        { recipe_id: "geheim", telling: "8" },
      ],
      error: null,
    });
    recepten.mockResolvedValue({
      data: [
        { ...kaart("a", "Soep"), recipe_ingredients: [{ name: "wortel" }] },
        { ...kaart("b", "Salade"), recipe_ingredients: [{ name: "sla" }] },
      ],
      error: null,
    });
    const r = await haalPopulair();
    expect(r.beschikbaar).toBe(true);
    if (!r.beschikbaar) return;
    expect(r.items.map((i) => [i.recept.id, i.telling])).toEqual([
      ["b", "9"],
      ["a", "6"],
    ]);
    expect(r.items[1]!.ingredienten).toEqual(["wortel"]);
    expect(recepten.mock.calls[0]![0]).toEqual(["b", "a", "geheim"]);
  });

  it("vraagt hoogstens de limiet en stuurt geen persoonsgegevens mee", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await haalPopulair(12);
    expect(rpc).toHaveBeenCalledWith("populaire_recepten", { p_limiet: 12 });
  });

  it("harde filter: allergie en dieet (veiligheid.ts), zonder ingrediënten valt het af", () => {
    const lijst = [
      item("1", "Kip-tajine met abrikozen", ["kippendijen", "amandelen"], ["vlees"]),
      item("2", "Wortelsoep", ["wortelen", "ui"], ["vegetarisch"]),
      item("3", "Stoemp met spekjes", ["aardappelen", "spekblokjes"], ["vlees"]),
      item("4", "Mysterie", []),
    ];
    const noten = veiligPopulair(lijst, { allergieen: ["noten"] });
    expect(noten.getoond.map((i) => i.recept.id)).toEqual(["2", "3"]);
    expect(noten.verborgen).toBe(2);
    const vega = veiligPopulair(lijst, { dieet: "vegetarisch" });
    expect(vega.getoond.map((i) => i.recept.id)).not.toContain("1");
    expect(vega.getoond.map((i) => i.recept.id)).not.toContain("3");
    expect(vega.getoond.map((i) => i.recept.id)).toContain("2");
    const niets = veiligPopulair(lijst, {});
    expect(niets.getoond).toHaveLength(4);
  });

  it("uitleg zonder te zeggen welk recept wegviel", () => {
    expect(verborgenTekst(0, 3)).toBeNull();
    expect(verborgenTekst(1, 2)).toMatch(/^Eén populair recept tonen we niet/);
    expect(verborgenTekst(2, 0)).toMatch(/passen nu niet bij je allergieën/);
  });
});
