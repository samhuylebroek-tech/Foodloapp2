import { describe, expect, it } from "vitest";
import { WINKELS } from "@/lib/samenwerking/verdelen";
import { ketenVan, WINKELS_MET_INDELING } from "./indeling";
import { WINKEL_KETENS, winkelOpId, winkelsMetWebwinkel, winkelVanNaam, zoekLink } from "./winkels";

describe("één winkelbron (D-03)", () => {
  it("de vroegere lijsten blijven exact hetzelfde (geen gedrag weg)", () => {
    expect(WINKELS).toEqual([
      "Colruyt",
      "Delhaize",
      "Albert Heijn",
      "Aldi",
      "Lidl",
      "Bakker",
      "Slager",
      "Markt",
    ]);
    expect(WINKELS_MET_INDELING).toEqual(["Colruyt", "Delhaize", "Albert Heijn", "Aldi", "Lidl"]);
    expect(ketenVan("colruyt gent")).toBe("Colruyt");
  });

  it("vaste, unieke sleutels; klantenkaart-slugs kloppen met de demo-winkels", () => {
    const ids = WINKEL_KETENS.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(winkelOpId("ah")?.loyaltySlug).toBe("ah");
    expect(winkelOpId("bestaat-niet")).toBeNull();
  });

  it("vrije namen ruim lezen", () => {
    expect(winkelVanNaam("AH Gent")?.id).toBe("ah");
    expect(winkelVanNaam("Albert Heijn Leuven")?.id).toBe("ah");
    expect(winkelVanNaam("Delhaize Wilrijk")?.id).toBe("delhaize");
    expect(winkelVanNaam("de bakker op de hoek")?.id).toBe("bakker");
    expect(winkelVanNaam("")).toBeNull();
  });

  it("webwinkel-links: alleen https, geen login- of mandjepagina; zoekterm veilig gecodeerd", () => {
    for (const w of winkelsMetWebwinkel()) {
      expect(w.webwinkel).toMatch(/^https:\/\/www\.[a-z.]+\/$/);
      if (w.zoekpagina) expect(w.zoekpagina).toMatch(/^https:\/\/.+\{q\}/);
      expect(`${w.webwinkel}${w.zoekpagina ?? ""}`).not.toMatch(
        /login|aanmelden|cart|mandje|checkout/i,
      );
    }
    const ah = winkelOpId("ah")!;
    expect(zoekLink(ah, "melk & <script>")).toBe(
      "https://www.ah.be/zoeken?query=melk%20%26%20%3Cscript%3E",
    );
    expect(zoekLink(ah, "   ")).toBeNull();
    expect(zoekLink(winkelOpId("aldi")!, "melk")).toBeNull();
  });
});

describe("M10-C C-08 — webwinkel buiten België", () => {
  it("Jumbo waarschuwt dat het de Nederlandse webshop is; Belgische webwinkels niet", () => {
    const jumbo = winkelOpId("jumbo")!;
    expect(jumbo.webwinkelLand).toBe("NL");
    expect(jumbo.waarschuwing).toMatch(/Nederlandse webshop/);
    for (const id of ["colruyt", "delhaize", "ah", "carrefour"])
      expect(winkelOpId(id)!.waarschuwing).toBeUndefined();
  });
});
