import { describe, expect, it } from "vitest";
import { allergenenIn } from "@/lib/allergenen";
import type { HuishoudenLid, LidVoeding } from "@/lib/gezin-veiligheid";
import { LEGE_VOEDING } from "@/lib/persoonlijke-voeding";
import { STARTCATALOGUS } from "@/lib/startcatalogus";
import { pastBijDieet } from "@/lib/veiligheid";
import type { EtersContext } from "@/lib/voorstel-eters";
import { aanvulKandidaten, naarKandidaat, startNaarBron, telNieuw } from "./bronnen";
import {
  alternatief,
  bronLabel,
  eiwitVan,
  onzekerBuitenKookboek,
  stelMenuSamen,
  type PlanContext,
  type PlanDag,
  type PlanKandidaat,
} from "./engine";

const IK = "11111111-1111-4111-8111-111111111111";
const CATALOGUS = STARTCATALOGUS.map(startNaarBron);

const lid = (id: string, naam: string, userId: string | null = null): HuishoudenLid => ({
  id,
  group_id: "g",
  naam,
  user_id: userId,
  rol: userId ? "volwassene" : "kind",
  beheerder_id: userId ?? IK,
});
const voeding = (lidId: string, v: Partial<LidVoeding>): LidVoeding => ({
  ...LEGE_VOEDING,
  lid_id: lidId,
  delen_met_gezin: true,
  toestemming_door: IK,
  toestemming_soort: "beheerder",
  toestemming_op: "2026-12-01T10:00:00Z",
  ...v,
});

/** Een week vanaf maandag 7 december 2026 (winter), avondeten. */
function week(extra: Partial<PlanDag> = {}, n = 7): PlanDag[] {
  return Array.from({ length: n }, (_, i) => ({
    datum: `2026-12-${String(7 + i).padStart(2, "0")}`,
    moment: "avondeten",
    personen: 4,
    ...extra,
  }));
}

function eigenRecept(
  id: string,
  title: string,
  ingr: string[],
  tags: string[] = [],
): PlanKandidaat {
  return {
    id,
    title,
    minuten: 25,
    category: "hoofdgerecht",
    tags,
    ingredienten: ingr,
    regels: ingr.map((name) => ({ name, quantity: 200, unit: "g" })),
    servings: 4,
  };
}

const ctx = (c: Partial<PlanContext>): PlanContext => ({
  dagen: week(),
  kandidaten: aanvulKandidaten({ eigenTitels: [], catalogus: CATALOGUS }),
  seed: 1,
  ...c,
});

describe("A-001 bronnen: kookboek, catalogus, makers", () => {
  it("leeg kookboek: een volle, gevarieerde week uit de Foodlo-keuken", () => {
    const menu = stelMenuSamen(ctx({}));
    const keuzes = menu.dagen.map((d) => d.keuze);
    expect(menu.dagen.every((d) => d.status === "gekozen")).toBe(true);
    expect(new Set(keuzes.map((k) => k!.title)).size).toBe(7);
    // Niet twee avonden na elkaar hetzelfde eiwit.
    for (let i = 1; i < keuzes.length; i++) {
      const a = eiwitVan(keuzes[i - 1]!.kandidaat);
      const b = eiwitVan(keuzes[i]!.kandidaat);
      if (a && b) expect(`${i}: ${a}`).not.toBe(`${i}: ${b}`);
    }
    // Elk voorstel is gelabeld als nieuw voor jou.
    for (const k of keuzes) expect(bronLabel(k!.kandidaat.bron)).toBe("Nieuw voor jou");
    expect(telNieuw(keuzes.map((k) => k!))).toBe(7);
    // Niet de hele week soep: hoogstens twee soepen of salades.
    expect(keuzes.filter((k) => k!.kandidaat.category === "soep").length).toBeLessThanOrEqual(2);
    // Geen ontbijt als avondeten.
    for (const k of keuzes) expect(k!.kandidaat.category).not.toBe("ontbijt");
  });

  it("vegetarisch gezinslid, notenallergie en 30 minuten: elke dag veilig en op tijd", () => {
    const gust = lid("gust", "Gust");
    const ik = lid("ik", "Marie", IK);
    const eters: EtersContext = {
      eters: [ik, gust],
      voeding: new Map([["gust", voeding("gust", { dieet: "vegetarisch" })]]),
      kijkerId: IK,
    };
    const menu = stelMenuSamen(
      ctx({ dagen: week({ eters, maxMinuten: 30 }), allergieen: ["noten"] }),
    );
    expect(menu.dagen.every((d) => d.status === "gekozen")).toBe(true);
    for (const d of menu.dagen) {
      const k = d.keuze!.kandidaat;
      const g = { title: k.title, tags: k.tags, ingredienten: k.ingredienten };
      expect(pastBijDieet(g, "vegetarisch"), k.title).toBe(true);
      expect(allergenenIn([...k.ingredienten, k.title], ["noten"]), k.title).toEqual([]);
      expect(k.minuten, k.title).toBeLessThanOrEqual(30);
    }
    expect(new Set(menu.dagen.map((d) => d.keuze!.title)).size).toBe(7);
  });

  it("eigen recepten gaan voor, de catalogus vult aan", () => {
    const eigen = [
      eigenRecept("e1", "Stoofpotje van oma", ["rundvlees", "uien", "wortel"]),
      eigenRecept("e2", "Tomatensoep van het huis", ["tomaten", "ui", "groentebouillon"]),
    ];
    const kandidaten = [
      ...eigen,
      ...aanvulKandidaten({ eigenTitels: eigen.map((e) => e.title), catalogus: CATALOGUS }),
    ];
    const menu = stelMenuSamen(ctx({ kandidaten }));
    const titels = menu.dagen.map((d) => d.keuze?.title);
    expect(titels).toContain("Stoofpotje van oma");
    expect(titels).toContain("Tomatensoep van het huis");
    expect(menu.dagen.every((d) => d.status === "gekozen")).toBe(true);
    const eigenKeuze = menu.dagen.find((d) => d.keuze?.id === "e1")!.keuze!;
    expect(bronLabel(eigenKeuze.kandidaat.bron)).toBeNull();
  });

  it("geen dubbels: een recept dat al in je kookboek staat, komt niet uit de catalogus", () => {
    const titel = STARTCATALOGUS[20]!.title;
    const extra = aanvulKandidaten({ eigenTitels: [titel.toUpperCase()], catalogus: CATALOGUS });
    expect(extra.some((k) => k.title === titel)).toBe(false);
    expect(extra.length).toBe(CATALOGUS.length - 1);
  });

  it("makers die je volgt: gelabeld 'Van …', voor de catalogus bij gelijke titel", () => {
    const titel = STARTCATALOGUS[25]!.title;
    const maker = {
      ...startNaarBron(STARTCATALOGUS[25]!),
      id: "maker-recept",
      maker: "Lotte Kookt",
      handle: "lottekookt",
    };
    const extra = aanvulKandidaten({ eigenTitels: [], catalogus: CATALOGUS, makers: [maker] });
    const k = extra.filter((x) => x.title === titel);
    expect(k).toHaveLength(1);
    expect(bronLabel(k[0]!.bron)).toBe("Van Lotte Kookt");
    // Zonder ingrediënten kan Foodlo niets controleren: zo'n makerrecept telt niet.
    const leeg = aanvulKandidaten({
      eigenTitels: [],
      catalogus: [],
      makers: [{ ...maker, ingredienten: [] }],
    });
    expect(leeg).toHaveLength(0);
  });

  it("veilig: een mee-eter met eigen account zonder leesbare voorkeuren → geen catalogus", () => {
    const jan = lid("jan", "Jan", "22222222-2222-4222-8222-222222222222");
    const eters: EtersContext = { eters: [jan], voeding: new Map(), kijkerId: IK };
    const catalogus = naarKandidaat(CATALOGUS[10]!, { soort: "catalogus" });
    expect(onzekerBuitenKookboek(catalogus, eters)).toBe(true);
    expect(onzekerBuitenKookboek({ ...catalogus, bron: { soort: "eigen" } }, eters)).toBe(false);
    // Met een serveroordeel voor dat recept: wel.
    expect(
      onzekerBuitenKookboek(catalogus, {
        ...eters,
        server: { [catalogus.id]: new Map([["jan", true]]) },
      }),
    ).toBe(false);
    // Een kind dat je zelf beheert, zonder voorkeuren: geen probleem.
    const kind = lid("kind", "Lotte");
    expect(
      onzekerBuitenKookboek(catalogus, { eters: [kind], voeding: new Map(), kijkerId: IK }),
    ).toBe(false);
    // A-053: een kind zonder account dat Jan beheert en niet deelt: niet te lezen → geen catalogus.
    const kindVanJan = {
      ...lid("lotte", "Lotte"),
      beheerder_id: "22222222-2222-4222-8222-222222222222",
    };
    expect(
      onzekerBuitenKookboek(catalogus, { eters: [kindVanJan], voeding: new Map(), kijkerId: IK }),
    ).toBe(true);
  });

  it("A-009: in december geen koude salade of gazpacho in het weekvoorstel", () => {
    const menu = stelMenuSamen(ctx({}));
    for (const d of menu.dagen) {
      const t = d.keuze!.kandidaat;
      expect(t.category, t.title).not.toBe("salade");
      expect(t.title).not.toMatch(/gazpacho/i);
    }
  });

  it("A-009: 'Goedkoper' kiest in de winter liever een warm gerecht dan een koude salade", () => {
    const stoof = eigenRecept("duur", "Stoverij", ["stoofvlees", "uien"], ["Belgisch"]);
    stoof.regels = [{ name: "stoofvlees", quantity: 1.2, unit: "kg" }];
    const salade = eigenRecept("sla", "Griekse salade", ["tomaten", "komkommer", "feta"]);
    salade.category = "salade";
    salade.regels = [{ name: "tomaten", quantity: 400, unit: "g" }];
    const soep = eigenRecept("soep", "Preisoep", ["prei", "aardappelen"]);
    soep.category = "soep";
    soep.regels = [
      { name: "prei", quantity: 300, unit: "g" },
      { name: "aardappelen", quantity: 400, unit: "g" },
    ];
    const c = ctx({ dagen: week({}, 1), kandidaten: [stoof, salade, soep] });
    const menu = {
      dagen: [
        {
          datum: c.dagen[0]!.datum,
          moment: "avondeten",
          status: "gekozen" as const,
          keuze: { ...stelMenuSamen({ ...c, kandidaten: [stoof] }).dagen[0]!.keuze! },
        },
      ],
      kost: { totaal: 0, geschat: 0, nietGeschat: 0 },
      budget: null,
    };
    const alt = alternatief(c, menu, 0, "goedkoper");
    expect(alt?.title).toBe("Preisoep");
  });

  it("'Ander voorstel': wat al getoond werd, zakt; de week wordt echt anders en blijft vol", () => {
    const eerste = stelMenuSamen(ctx({}));
    const eerder = Object.fromEntries(
      eerste.dagen.map((d) => [`${d.datum}|${d.moment ?? ""}`, [d.keuze!.id]]),
    );
    const tweede = stelMenuSamen(ctx({ seed: 2, eerderGetoond: eerder }));
    expect(tweede.dagen.every((d) => d.status === "gekozen")).toBe(true);
    const zelfde = tweede.dagen.filter((d, i) => d.keuze!.id === eerste.dagen[i]!.keuze!.id);
    expect(zelfde.length).toBeLessThanOrEqual(1);
  });

  it("de catalogus is groot genoeg voor twee weken zonder herhaling", () => {
    const menu = stelMenuSamen(ctx({ dagen: week({}, 14) }));
    expect(menu.dagen.every((d) => d.status === "gekozen")).toBe(true);
    // Binnen 7 dagen nooit hetzelfde gerecht.
    const titels = menu.dagen.map((d) => d.keuze!.title);
    for (let i = 0; i < titels.length; i++)
      for (let j = i + 1; j < Math.min(titels.length, i + 7); j++)
        expect(titels[i]).not.toBe(titels[j]);
  });
});
