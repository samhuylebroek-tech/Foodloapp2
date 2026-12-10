/**
 * M10-D (DEEL 5) — De elf assistent-taken uit het masterplan, elk aangetoond ZONDER AI (de
 * regelgebaseerde terugval in de intentlaag). Werkt dit, dan werkt de assistent ook als er geen
 * sleutel is, de limiet bereikt is of de gebruiker AI uitzette. Het taalmodel (alleen nagebootst)
 * zet een zin om naar dezelfde opdrachten: zie vraag-foodlo.test.ts.
 */
import { describe, expect, it } from "vitest";
import { herkenVraag, isControle, type VraagContext } from "./intentie";
import type { Opdracht } from "./opdrachten";
import { veiligeVervangers, type Eter } from "./vervangingen";
import { regelAntwoord } from "./vragen";

const VANDAAG = "2026-11-16";
const EIGEN = [
  { id: "witloof", title: "Witloof met hesp en kaassaus" },
  { id: "bolo", title: "Spaghetti bolognese" },
];
const BASIS: VraagContext = {
  vandaag: VANDAAG,
  namen: ["Marie"],
  recepten: EIGEN,
  alleRecepten: EIGEN,
};
const OP_RECEPT: VraagContext = { ...BASIS, recept: EIGEN[0]! };

const op = (zin: string, ctx: VraagContext = BASIS): Opdracht | null => {
  const h = herkenVraag(zin, ctx);
  return h.ok && !isControle(h) ? h.opdracht : null;
};

describe("DEEL 5: elke assistent-taak werkt op regels (zonder AI)", () => {
  it("1. recepten voorstellen", () => {
    expect(op("wat zullen we vanavond eten?")?.soort).toBe("idee-dag");
    expect(op("zoek een recept met kip")).toMatchObject({ soort: "zoek-recept", zoek: "kip" });
  });

  it("2. weekmenu maken", () => {
    expect(op("Plan mijn week")?.soort).toBe("week-maken");
  });

  it("3. ingrediënten vervangen (veilig voor wie meeëet)", () => {
    expect(op("zonder ui aub", OP_RECEPT)).toMatchObject({
      soort: "recept-aanpassen",
      weglaten: ["ui"],
    });
    const eters: Eter[] = [{ id: "l", naam: "Lotte", allergieen: ["noten"], redenZichtbaar: true }];
    const v = veiligeVervangers("room", eters);
    expect(v.bekend).toBe(true);
    expect(v.geschikt.length).toBeGreaterThan(0);
    expect(v.geschikt.map((x) => x.naam.toLowerCase()).join(" ")).not.toMatch(/cashew|noot|noten/);
  });

  it("4. porties aanpassen", () => {
    expect(op("Maak dit voor zes personen", OP_RECEPT)).toMatchObject({
      soort: "recept-aanpassen",
      personen: 6,
    });
  });

  it("5. budget optimaliseren", () => {
    expect(op("Maak mijn week goedkoper")?.soort).toBe("goedkoper");
    expect(op("iets goedkopers dan dit", OP_RECEPT)?.soort).toBe("goedkoper-alternatief");
  });

  it("6. voorraad en restjes gebruiken", () => {
    expect(op("wat kan ik met mijn restjes")?.soort).toBe("restjes");
    expect(op("wat kan ik koken met wat ik in huis heb")).toMatchObject({ soort: "wat-met" });
  });

  it("7. kookvragen beantwoorden", () => {
    const o = op("Hoe lang moet een ei koken?");
    expect(o?.soort).toBe("kookvraag");
    expect(regelAntwoord("mijn saus is te dun")).toBeTruthy();
  });

  it("8. recepten uitleggen (kooktermen in gewone taal)", () => {
    for (const z of [
      "wat betekent blancheren",
      "wat is sauteren?",
      "hoe moet ik pocheren",
      "wat is al dente",
    ]) {
      const o = op(z, OP_RECEPT);
      expect(o?.soort, z).toBe("kookvraag");
    }
    expect(regelAntwoord("wat is een roux")).toMatch(/boter en bloem/);
  });

  it("9. kooktijd beperken", () => {
    expect(op("ik heb morgen 15 minuten")).toMatchObject({ soort: "weinig-tijd", minuten: 15 });
    expect(op("stel een weekmenu samen met snelle gerechten")).toMatchObject({
      soort: "week-maken",
      snel: true,
    });
  });

  it("10. apparatuur meenemen (BUG-275: 'oven' is geen ingrediënt)", () => {
    for (const z of ["ik heb geen oven", "ik heb alleen een microgolf", "iets zonder oven"]) {
      const o = op(z, OP_RECEPT);
      expect(o?.soort, z).toBe("kookvraag");
      expect((o as { antwoord?: string }).antwoord, z).toMatch(/Mijn keuken/);
    }
    // Nooit "oven" weglaten als ingrediënt; een echt ingrediënt blijft werken.
    const o = op("maak dit zonder oven en zonder ui", OP_RECEPT);
    expect(o).toMatchObject({ weglaten: ["ui"] });
    console.log(JSON.stringify(op("maak dit zonder oven en zonder ui", OP_RECEPT)));
  });

  it("11. alternatieven geven", () => {
    expect(op("iets goedkopers dan dit", OP_RECEPT)?.soort).toBe("goedkoper-alternatief");
    expect(veiligeVervangers("boter", []).geschikt.length).toBeGreaterThan(1);
  });

  it("aan voorkeuren aanpassen: gezondheid wordt nooit een vrije voorkeur", () => {
    expect(op("ik ben allergisch voor noten")?.soort).toBe("allergie-melding");
    expect(op("ik lust geen koriander")).toMatchObject({ soort: "voorkeur" });
  });
});
