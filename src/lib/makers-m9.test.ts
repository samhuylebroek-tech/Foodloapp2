import { describe, expect, it } from "vitest";
import { LINK_REL, leesLinks, platformVan, toonLink, valideerLink } from "./makers-links";
import { leesCijfer, makerStatistiek, toonCijfer } from "./makers-statistiek";

describe("M9 E-01: sociale links (veilige URL-validatie)", () => {
  it("aanvaardt https-links en zet https:// ervoor als het ontbreekt", () => {
    expect(valideerLink("instagram.com/chef.m")).toEqual({
      link: { platform: "Instagram", url: "https://instagram.com/chef.m" },
    });
    expect(valideerLink(" https://WWW.YouTube.com/@chefm ")).toEqual({
      link: { platform: "YouTube", url: "https://www.youtube.com/@chefm" },
    });
    expect(valideerLink("https://chef-m.be")).toEqual({
      link: { platform: "Website", url: "https://chef-m.be" },
    });
  });

  it.each([
    ["http://chef-m.be", /beveiligde/],
    ["javascript:alert(1)", /beveiligde/],
    ["data:text/html,<b>x</b>", /beveiligde/],
    ["https://user:pw@chef-m.be", /wachtwoord/],
    ["https://localhost/x", /websitenaam/],
    ["https://127.0.0.1/x", /websitenaam/],
    ["https://chef-m.be:8443/x", /poort/],
    ["https://chef-m.be/<script>", /tekens/],
    ["https://chef m.be", /tekens/],
    [`https://chef-m.be/${"a".repeat(200)}`, /te lang/],
    ["", /Vul/],
  ])("weigert %s", (invoer, fout) => {
    const r = valideerLink(invoer);
    expect("fout" in r && r.fout).toMatch(fout);
  });

  it("leest uit de databank alleen geldige links, hoogstens 5, zonder dubbels", () => {
    const ruw = [
      { url: "https://instagram.com/a" },
      { url: "https://instagram.com/a" },
      { url: "http://oud.be" },
      { url: "javascript:alert(1)" },
      "rommel",
      ...Array.from({ length: 6 }, (_, i) => ({ url: `https://site${i}.be` })),
    ];
    const links = leesLinks(ruw);
    expect(links).toHaveLength(5);
    expect(links[0]).toEqual({ platform: "Instagram", url: "https://instagram.com/a" });
    expect(links.every((l) => l.url.startsWith("https://"))).toBe(true);
    expect(leesLinks(null)).toEqual([]);
  });

  it("rel is noopener nofollow; platformnaam en zichtbare tekst", () => {
    expect(LINK_REL).toBe("noopener nofollow");
    expect(platformVan("vm.tiktok.com")).toBe("TikTok");
    expect(toonLink("https://www.instagram.com/chef.m/")).toBe("instagram.com/chef.m");
  });
});

describe("M9 E-01: makerstatistiek (geaggregeerd, < 5 = 'minder dan 5')", () => {
  it("kleine aantallen worden nooit exact getoond, ook niet als de databank ze geeft", () => {
    for (const n of [0, 1, 2, 3, 4]) expect(toonCijfer(leesCijfer(n))).toBe("minder dan 5");
    expect(toonCijfer(leesCijfer("minder dan 5"))).toBe("minder dan 5");
    expect(toonCijfer(leesCijfer(5))).toBe("5");
    expect(toonCijfer(leesCijfer(1234))).toBe((1234).toLocaleString("nl-BE"));
  });

  it("wat niet gemeten wordt, krijgt geen verzonnen cijfer", () => {
    for (const x of [null, undefined, -1, Number.NaN, "12", {}])
      expect(leesCijfer(x)).toEqual({ soort: "niet-gemeten" });
    // Oude databankfunctie (0008): geen weergaven en gekookt.
    const s = makerStatistiek({ volgers: 12, bewaard: 3, gepland: 7 });
    expect(s.tegels.map((t) => [t.label, toonCijfer(t.cijfer)])).toEqual([
      ["Volgers", "12"],
      ["Keer bewaard", "minder dan 5"],
      ["Keer ingepland", "7"],
    ]);
    expect(s.nietGemeten).toEqual(["Keer bekeken", "Keer gekookt"]);
    expect(makerStatistiek(null).tegels).toEqual([]);
  });
});
