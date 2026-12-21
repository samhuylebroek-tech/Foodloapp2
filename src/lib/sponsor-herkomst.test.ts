import { describe, expect, it } from "vitest";
import {
  behoudSysteemTags,
  isSysteemTag,
  leesSponsorTag,
  sponsorRegel,
  sponsorTag,
  tagsVoorKopie,
  zonderSysteemTags,
} from "./sponsor-herkomst";
import { receptAlsTekst } from "./recept-delen";
import { bepaalDieet } from "./dieet";
import { magVoorstellen, pastBijDieet } from "./veiligheid";
import { raadSoort } from "./soort";
import { soortVan } from "./weekmenu-voorstel";
import type { Recipe } from "./types";

const INFO = { label: "Gesponsord", partner: "In samenwerking met Vegan Vis & Co" };

describe("M10 D-01 — sponsorlabel blijft bij kopiëren", () => {
  it("heen en terug: label en partnernaam blijven exact (ook accenten en emoji)", () => {
    for (const partner of [
      "In samenwerking met Bakkerij Één",
      "In samenwerking met Kaas 🧀 BV",
      "In samenwerking met A.B. & C",
    ]) {
      const tag = sponsorTag({ label: "Gesponsord", partner });
      expect(leesSponsorTag(["pasta", tag])).toEqual({ label: "Gesponsord", partner });
    }
  });

  it("het systeemlabel bevat geen enkel leesbaar woord (alleen prefix en cijfers)", () => {
    const tag = sponsorTag(INFO);
    expect(tag).toMatch(/^foodlo\.gesponsord\.v1\.[\d-]+\.[\d-]+$/);
    expect(tag.toLowerCase()).not.toMatch(/vegan|vis|co\b/);
    expect(isSysteemTag(tag)).toBe(true);
    expect(isSysteemTag("vegan")).toBe(false);
  });

  it("kopie van het origineel (campagne loopt) krijgt het label", () => {
    const tags = tagsVoorKopie(["pasta", "snel"], INFO);
    expect(zonderSysteemTags(tags)).toEqual(["pasta", "snel"]);
    expect(leesSponsorTag(tags)).toEqual(INFO);
  });

  it("kopie van een kopie houdt het label, ook als de campagne voorbij is", () => {
    const eerste = tagsVoorKopie(["pasta"], INFO);
    const tweede = tagsVoorKopie(eerste, null);
    expect(leesSponsorTag(tweede)).toEqual(INFO);
    // Geen dubbel systeemlabel.
    expect(tweede.filter(isSysteemTag)).toHaveLength(1);
  });

  it("gewoon recept: geen label en geen systeemlabel", () => {
    expect(tagsVoorKopie(["pasta"], null)).toEqual(["pasta"]);
    expect(leesSponsorTag(["pasta"])).toBeNull();
    expect(tagsVoorKopie(null, null)).toEqual([]);
  });

  it("onleesbaar of gemanipuleerd systeemlabel → toch 'Gesponsord' (nooit ongelabeld)", () => {
    expect(leesSponsorTag(["foodlo.gesponsord.v1.abc.def"])).toEqual({
      label: "Gesponsord",
      partner: "In samenwerking met een partner",
    });
    // Een misleidend label ("Aanrader") wordt "Gesponsord".
    const tag = sponsorTag({ label: "Aanrader", partner: "In samenwerking met X" });
    expect(leesSponsorTag([tag])?.label).toBe("Gesponsord");
  });

  it("bewerken: de gebruiker ziet het systeemlabel niet, en bewaren houdt het", () => {
    const oud = tagsVoorKopie(["pasta"], INFO);
    const getoond = zonderSysteemTags(oud);
    expect(getoond).toEqual(["pasta"]);
    // Gebruiker wist alle labels en typt "snel": het sponsorlabel blijft.
    const bewaard = behoudSysteemTags(["snel"], oud);
    expect(zonderSysteemTags(bewaard)).toEqual(["snel"]);
    expect(leesSponsorTag(bewaard)).toEqual(INFO);
    // Een gebruiker kan geen systeemlabel "toevoegen" via het tekstveld.
    expect(behoudSysteemTags(["foodlo.gesponsord.v1.1.2"], ["pasta"])).toEqual([]);
  });

  it("deeltekst draagt het label direct onder de titel", () => {
    const tekst = receptAlsTekst({
      title: "Pasta",
      ingredienten: [],
      stappen: ["Kook"],
      link: "https://x/recepten/1",
      gesponsord: INFO,
    });
    expect(tekst.split("\n\n")[1]).toBe(sponsorRegel(INFO));
    expect(tekst).toContain("Gesponsord · In samenwerking met Vegan Vis & Co");
    const zonder = receptAlsTekst({ title: "Pasta", ingredienten: [], stappen: [], link: "l" });
    expect(zonder).not.toContain("Gesponsord");
  });
});

describe("M10 D-01 — sponsoring heeft geen invloed op veiligheid of soort", () => {
  const tags = tagsVoorKopie([], INFO);
  it("partnernaam 'Vegan …' maakt een recept zonder ingrediënten niet veganistisch", () => {
    expect(pastBijDieet({ title: "Stoofpot", tags, ingredienten: [] }, "veganistisch")).toBe(false);
    expect(
      magVoorstellen({ title: "Stoofpot", tags, ingredienten: [] }, { dieet: "vegetarisch" }),
    ).toBe(false);
  });
  it("soort en dieet negeren het systeemlabel", () => {
    expect(bepaalDieet("Stoofpot", tags, ["rundvlees"])).toBe("vlees");
    expect(bepaalDieet("Salade", tags, ["sla"])).toBe(bepaalDieet("Salade", [], ["sla"]));
    expect(raadSoort("Salade", tags)).toBe(raadSoort("Salade", []));
    const r = { title: "Salade", description: "", tags } as unknown as Recipe;
    expect(soortVan(r, ["sla"])).toBe("vega");
  });
});
