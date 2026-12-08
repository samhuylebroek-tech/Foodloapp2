/**
 * A-010 — variatie over 2 à 3 weken en een restjesdag voorstellen.
 */
import { describe, expect, it } from "vitest";
import type { Restje } from "@/lib/intelligentie/restjes";
import { restjesdagVoorstel } from "@/lib/intelligentie/restjes-week";
import { aanvulKandidaten, bruikbaarIdee, type BronRecept } from "./bronnen";
import {
  BRON_VOORRANG,
  EIWIT_PER_TWEE_WEKEN,
  stelMenuSamen,
  VARIATIE_DAGEN,
  variatieOverWeken,
  type PlanContext,
  type PlanKandidaat,
} from "./engine";

const r = (id: string, title: string, ingredienten: string[]): PlanKandidaat => ({
  id,
  title,
  minuten: 30,
  category: "hoofdgerecht",
  tags: [],
  ingredienten,
  regels: ingredienten.map((name) => ({ name, quantity: 1, unit: "" })),
  servings: 4,
  vereist: [],
  moeilijkheid: "makkelijk",
});

const KIP = r("kip", "Kip met rijst", ["kipfilet", "rijst", "paprika"]);
const KIP2 = r("kip2", "Kip curry", ["kipfilet", "kokosmelk", "rijst"]);
const KIP3 = r("kip3", "Kippensoep", ["kip", "wortel", "selder"]);
const ZALM = r("zalm", "Zalm uit de oven", ["zalm", "citroen", "krieltjes"]);
const LINZEN = r("linzen", "Linzensoep", ["linzen", "wortel", "ui"]);
const BOLO = r("bolo", "Spaghetti bolognese", ["spaghetti", "rundergehakt", "passata"]);
const STOOF = r("stoof", "Stoofvlees", ["rundvlees", "uien", "bier"]);
const WORST = r("worst", "Worst met appelmoes", ["braadworst", "appelmoes", "aardappelen"]);

const plus = (datum: string, n: number) => {
  const d = new Date(`${datum}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("sv-SE");
};

describe("variatieOverWeken (A-010)", () => {
  const DAG = "2026-12-14";

  it("zonder vorige weken: niets", () => {
    expect(variatieOverWeken(KIP, DAG, [])).toEqual({ punten: 0, reden: null });
  });

  it("hetzelfde gerecht: recenter = lager, na 3 weken niet meer", () => {
    const tienDagen = variatieOverWeken(KIP, DAG, [{ datum: plus(DAG, -10), kandidaat: KIP }]);
    const achttien = variatieOverWeken(KIP, DAG, [{ datum: plus(DAG, -18), kandidaat: KIP }]);
    const vierWeken = variatieOverWeken(KIP, DAG, [{ datum: plus(DAG, -28), kandidaat: KIP }]);
    expect(tienDagen.punten).toBeLessThan(achttien.punten);
    expect(achttien.punten).toBeLessThan(0);
    expect(vierWeken.punten).toBe(0);
    expect(VARIATIE_DAGEN).toBe(21);
  });

  it("BUG-241: na 18 dagen weegt de straf zwaarder dan eigen voorrang plus gedeelde ingrediënten", () => {
    // Een gepland catalogusgerecht wordt je eigen kopie (+3) en kan tot 4,5 krijgen voor gedeelde
    // ingrediënten; het mocht daardoor na 2,5 week niet terugkomen.
    const achttien = variatieOverWeken(KIP, DAG, [{ datum: plus(DAG, -18), kandidaat: KIP }]);
    expect(-achttien.punten).toBeGreaterThan(BRON_VOORRANG.eigen + 4.5);
  });

  it("hetzelfde gerecht met een andere id (kopie in je kookboek) telt ook", () => {
    const kopie = { ...KIP, id: "kopie" };
    expect(
      variatieOverWeken(KIP, DAG, [{ datum: plus(DAG, -9), kandidaat: kopie }]).punten,
    ).toBeLessThan(0);
  });

  it("hetzelfde eiwit te vaak in 14 dagen: lager, hoe vaker hoe lager", () => {
    const twee = [KIP2, KIP3].map((k, i) => ({ datum: plus(DAG, -(i + 2)), kandidaat: k }));
    const drie = [...twee, { datum: plus(DAG, -6), kandidaat: KIP2 }];
    const vier = [...drie, { datum: plus(DAG, -8), kandidaat: KIP3 }];
    expect(EIWIT_PER_TWEE_WEKEN).toBe(3);
    expect(variatieOverWeken(KIP, DAG, twee).punten).toBe(0);
    const p3 = variatieOverWeken(KIP, DAG, drie).punten;
    const p4 = variatieOverWeken(KIP, DAG, vier).punten;
    expect(p3).toBeLessThan(0);
    expect(p4).toBeLessThan(p3);
    // Een ander eiwit heeft er geen last van.
    expect(variatieOverWeken(ZALM, DAG, vier).punten).toBe(0);
  });

  it("een eiwit dat al twee weken niet op het menu stond: duwtje met reden", () => {
    const eerder = [KIP2, BOLO, STOOF, WORST, KIP3].map((k, i) => ({
      datum: plus(DAG, -(i * 3 + 1)),
      kandidaat: k,
    }));
    const v = variatieOverWeken(ZALM, DAG, eerder);
    expect(v.punten).toBeGreaterThan(0);
    expect(v.reden?.tekst).toBe("Afwisseling: al twee weken geen vis");
    expect(variatieOverWeken(LINZEN, DAG, eerder).reden?.tekst).toBe(
      "Afwisseling: al twee weken geen peulvruchten",
    );
  });

  it("geen 'al twee weken' als je menu maar een paar dagen teruggaat", () => {
    const eerder = [KIP2, BOLO, STOOF, WORST].map((k, i) => ({
      datum: plus(DAG, -(i + 1)),
      kandidaat: k,
    }));
    expect(variatieOverWeken(ZALM, DAG, eerder).reden).toBeNull();
  });

  it("stelMenuSamen: wat vorige week op het menu stond, komt niet meteen terug", () => {
    const kandidaten = [KIP, KIP2, KIP3, ZALM, LINZEN, BOLO, STOOF, WORST];
    const dagen = Array.from({ length: 3 }, (_, i) => ({ datum: plus(DAG, i) }));
    const zonder = stelMenuSamen({ dagen, kandidaten } as PlanContext);
    const gekozen = zonder.dagen.map((d) => d.keuze!.id);
    // Vorige week stonden precies die drie op het menu.
    const verleden = gekozen.map((id, i) => ({ datum: plus(DAG, -7 + i), recipeId: id }));
    const met = stelMenuSamen({ dagen, kandidaten, verleden } as PlanContext);
    const nu = met.dagen.map((d) => d.keuze!.id);
    expect(nu.filter((id) => gekozen.includes(id))).toEqual([]);
  });

  it("stelMenuSamen: na veel kip de vorige twee weken geen kip, met de reden erbij", () => {
    const kandidaten = [KIP, ZALM];
    const verleden = [KIP2, KIP3, KIP2, KIP3, BOLO].map((k, i) => ({
      datum: plus(DAG, -(i * 3 + 1)),
      recipeId: k.id,
    }));
    const menu = stelMenuSamen({
      dagen: [{ datum: DAG }],
      kandidaten: [...kandidaten, KIP2, KIP3, BOLO],
      alGepland: new Set(["kip2", "kip3", "bolo"]),
      verleden,
    } as PlanContext);
    expect(menu.dagen[0]!.keuze!.id).toBe("zalm");
    expect(menu.dagen[0]!.keuze!.redenen.map((x) => x.tekst)).toContain(
      "Afwisseling: al twee weken geen vis",
    );
  });

  it("veiligheid gaat voor variatie: een allergie blijft een harde regel", () => {
    const menu = stelMenuSamen({
      dagen: [{ datum: DAG }],
      kandidaten: [KIP, ZALM],
      allergieen: ["vis"],
      verleden: [0, 1, 2, 3, 4].map((i) => ({ datum: plus(DAG, -(i + 1)), recipeId: "kip" })),
    } as PlanContext);
    expect(menu.dagen[0]!.keuze!.id).toBe("kip");
  });
});

describe("restjesdagVoorstel (A-010)", () => {
  const restje = (id: string, gekookt: string, extra: Partial<Restje> = {}): Restje => ({
    id,
    titel: `Restje ${id}`,
    receptId: null,
    porties: 2,
    gekookt: Date.parse(`${gekookt}T19:00:00`),
    ...extra,
  });
  const dagen = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"].map((datum) => ({
    datum,
  }));

  it("zonder restjes: geen voorstel", () => {
    expect(restjesdagVoorstel([], dagen)).toBeNull();
  });

  it("de eerste dag waarop het restje nog goed is, met alle restjes van die dag", () => {
    const v = restjesdagVoorstel(
      [restje("a", "2026-12-13"), restje("b", "2026-12-14"), restje("c", "2026-12-09")],
      dagen,
    );
    expect(v?.datum).toBe("2026-12-14");
    expect(v?.restjes.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("al ingepland of te oud: niet voorgesteld", () => {
    expect(
      restjesdagVoorstel(
        [restje("a", "2026-12-13", { gepland: "2026-12-13" }), restje("b", "2026-12-05")],
        dagen,
      ),
    ).toBeNull();
  });

  it("al een restjesdag gekozen: geen tweede voorstel", () => {
    expect(
      restjesdagVoorstel(
        [restje("a", "2026-12-13")],
        dagen.map((d, i) => ({ ...d, restjesdag: i === 2 })),
      ),
    ).toBeNull();
  });

  it("alleen dagen die je laat plannen tellen", () => {
    const v = restjesdagVoorstel([restje("a", "2026-12-13")], dagen.slice(2));
    expect(v?.datum).toBe("2026-12-16");
    expect(restjesdagVoorstel([restje("a", "2026-12-12")], dagen.slice(2))).toBeNull();
  });
});

describe("ideeën uit Ontdek als plannerbron (M6)", () => {
  const idee = (id: string, title: string, regels: [string, number | null][]): BronRecept => ({
    id,
    title,
    category: "hoofdgerecht",
    tags: [],
    servings: 4,
    prep_minutes: 10,
    cook_minutes: 20,
    difficulty: "makkelijk",
    instructions: ["Kook alles."],
    ingredienten: regels.map(([name, quantity]) => ({ name, quantity, unit: "g" })),
  });
  const MET = idee("i1", "Pasta met pesto", [
    ["pasta", 400],
    ["pesto", 100],
    ["parmezaan", 50],
  ]);
  const ZONDER_LIJST = idee("i2", "Konijn met pruimen", []);
  const ZONDER_HOEVEELHEID = idee("i3", "Snelle wok", [
    ["noedels", null],
    ["groenten", null],
    ["sojasaus", 2],
  ]);

  it("alleen ideeën met ingrediënten en (meestal) hoeveelheden", () => {
    expect(bruikbaarIdee(MET)).toBe(true);
    expect(bruikbaarIdee(ZONDER_LIJST)).toBe(false);
    expect(bruikbaarIdee(ZONDER_HOEVEELHEID)).toBe(false);
  });

  it("komen als 'Nieuw voor jou', zonder dubbels met je kookboek of de catalogus", () => {
    const uit = aanvulKandidaten({
      eigenTitels: ["pasta met pesto"],
      catalogus: [idee("c1", "Snelle wok", [["noedels", 200]])],
      ideeen: [MET, ZONDER_LIJST, ZONDER_HOEVEELHEID, idee("i4", "Linzendahl", [["linzen", 300]])],
    });
    expect(uit.map((k) => k.id)).toEqual(["i4", "c1"]);
    expect(uit[0]!.bron).toEqual({ soort: "catalogus" });
  });

  it("dezelfde veiligheidscontrole: een idee met noten komt niet bij een notenallergie", () => {
    const noten = idee("i5", "Notentaart", [
      ["walnoten", 200],
      ["bloem", 200],
    ]);
    const kandidaten = aanvulKandidaten({ eigenTitels: [], catalogus: [], ideeen: [noten, MET] });
    const menu = stelMenuSamen({
      dagen: [{ datum: "2026-12-14" }, { datum: "2026-12-15" }],
      kandidaten,
      allergieen: ["noten"],
    } as PlanContext);
    expect(menu.dagen.map((d) => d.keuze?.id ?? null)).not.toContain("i5");
  });
});
