/**
 * M4 — Links: lokale testpagina's (zelf geschreven, tests/e2e/fixtures/import) door de echte
 * parsers: JSON-LD, microdata, zonder structuur, Instagram-bijschrift, afgeschermd, TikTok-video
 * zonder recept. Geen netwerk.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { leesStructuurData } from "@/lib/ai.functions";
import { adapterVoor, detecteerPlatform, isSociaal } from "@/lib/import.server";
import { fixtureAdres, receptZonderAi } from "@/lib/capture/link-zonder-ai";
import { leesMicrodata } from "@/lib/capture/microdata";

const MAP = path.resolve(import.meta.dirname, "../../../tests/e2e/fixtures/import");
const lees = (pad: string) => readFileSync(path.join(MAP, pad), "utf8");

function zonderAi(url: string, pad: string) {
  const html = lees(pad);
  const platform = detecteerPlatform(url);
  const { tekst } = adapterVoor(platform).tekstUit(html);
  return receptZonderAi({ html, tekst, sociaal: isSociaal(platform), platformNaam: platform });
}

describe("fixtures via *.foodlo.test", () => {
  const lokaal = { SUPABASE_URL: "http://127.0.0.1:54439" };
  it("wijst alleen in demo/E2E naar de lokale testserver", () => {
    expect(fixtureAdres("https://recepten.foodlo.test/stoofvlees-jsonld", lokaal)).toBe(
      "http://127.0.0.1:54439/__fixtures/recepten/stoofvlees-jsonld",
    );
    expect(fixtureAdres("https://tiktok.foodlo.test/@chefanna/video/1", lokaal)).toBe(
      "http://127.0.0.1:54439/__fixtures/tiktok/@chefanna/video/1",
    );
  });
  it("nooit in productie, nooit voor echte domeinen, geen pad-trucs", () => {
    expect(
      fixtureAdres("https://recepten.foodlo.test/x", { SUPABASE_URL: "https://abc.supabase.co" }),
    ).toBeNull();
    expect(fixtureAdres("https://recepten.foodlo.test/x", {})).toBeNull();
    expect(fixtureAdres("https://dagelijksekost.vrt.be/x", lokaal)).toBeNull();
    expect(fixtureAdres("https://foodlo.test.evil.com/x", lokaal)).toBeNull();
    expect(fixtureAdres("https://a.b.foodlo.test/x", lokaal)).toBeNull();
    expect(fixtureAdres("https://recepten.foodlo.test/../../etc/passwd", lokaal)).not.toContain(
      "..",
    );
  });
});

describe("JSON-LD (zonder AI)", () => {
  it("leest @graph met HowToSection, personen, tijden, foto", () => {
    const r = leesStructuurData(
      lees("recepten/stoofvlees-jsonld.html"),
      "https://recepten.foodlo.test/stoofvlees-jsonld",
    );
    expect(r?.title).toBe("Vlaamse stoofvlees met bruin bier");
    expect(r?.ingredients).toHaveLength(6);
    expect(r?.instructions).toEqual([
      "Snij de uien in ringen.",
      "Bak het vlees bruin in boter.",
      "Voeg uien, bier en brood met mosterd toe.",
      "Laat 2,5 uur zachtjes stoven.",
    ]);
    expect(r?.servings).toBe(4);
    expect(r?.cook_minutes).toBe(150);
    expect(r?.image_url).toBe("https://recepten.foodlo.test/fotos/stoofvlees.jpg");
    expect(r?.bron).toBe("paginagegevens");
  });
});

describe("microdata (zonder AI)", () => {
  it("leest itemprop-velden: naam, personen, tijden, ingrediënten, stappen, foto", () => {
    const r = leesMicrodata(
      lees("recepten/wortelsoep-microdata.html"),
      "https://recepten.foodlo.test/wortelsoep",
    );
    expect(r).not.toBeNull();
    expect(r!.title).toBe("Wortelsoep met gember");
    expect(r!.servings).toBe(6);
    expect(r!.prep_minutes).toBe(15);
    expect(r!.cook_minutes).toBe(25);
    expect(r!.category).toBe("soep");
    expect(r!.ingredients.map((i) => i.name)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("wortel"),
        expect.stringContaining("gember"),
      ]),
    );
    expect(r!.ingredients).toHaveLength(4);
    expect(r!.instructions).toHaveLength(3);
    expect(r!.image_url).toBe("https://recepten.foodlo.test/fotos/wortelsoep.jpg");
  });
  it("geen microdata → null; JSON-LD-pagina heeft geen microdata", () => {
    expect(leesMicrodata(lees("recepten/geen-recept.html"), "https://x.foodlo.test/")).toBeNull();
    expect(
      leesMicrodata(lees("recepten/stoofvlees-jsonld.html"), "https://x.foodlo.test/"),
    ).toBeNull();
  });
  it("HowToStep-microdata geeft geen dubbele stappen", () => {
    const html = `<div itemscope itemtype="http://schema.org/Recipe"><span itemprop="name">Test</span>
      <span itemprop="recipeIngredient">1 ui</span><span itemprop="recipeIngredient">2 wortels</span>
      <div itemprop="recipeInstructions"><div itemprop="step" itemscope itemtype="http://schema.org/HowToStep"><p itemprop="text">Snij alles.</p></div>
      <div itemprop="step" itemscope itemtype="http://schema.org/HowToStep"><p itemprop="text">Kook 10 minuten.</p></div></div></div>`;
    expect(leesMicrodata(html, "https://x.foodlo.test/")?.instructions).toEqual([
      "Snij alles.",
      "Kook 10 minuten.",
    ]);
  });
});

describe("terugval zonder AI", () => {
  it("website zonder structuur: paginatekst door de tekstparser", () => {
    const r = zonderAi(
      "https://recepten.foodlo.test/zonder-structuur",
      "recepten/zonder-structuur.html",
    );
    expect(r?.bron).toBe("tekst-zonder-ai");
    expect(r?.title).toBe("Appeltaart van oma");
    expect(r?.servings).toBe(8);
    expect(r?.ingredients.length).toBeGreaterThanOrEqual(5);
    expect(r?.instructions.length).toBeGreaterThanOrEqual(3);
    expect(r?.vul_aan).toBe(false);
  });
  it("website zonder recept → null (eerlijke melding, niets verzonnen)", () => {
    expect(
      zonderAi("https://recepten.foodlo.test/geen-recept", "recepten/geen-recept.html"),
    ).toBeNull();
  });
  it("Instagram-bijschrift: recept uit het bijschrift, niet uit 'X op Instagram'", () => {
    const r = zonderAi(
      "https://instagram.foodlo.test/p/pompoensoep",
      "instagram/p/pompoensoep.html",
    );
    expect(r?.bron).toBe("bijschrift-zonder-ai");
    expect(r?.title).toMatch(/^Pompoensoep/);
    expect(r?.ingredients).toHaveLength(4);
    expect(r?.instructions).toHaveLength(3);
  });
  it("TikTok-video zonder recept: link + bijschrift bewaren, 'vul aan'", () => {
    const r = zonderAi(
      "https://tiktok.foodlo.test/@chefanna/video/7300000000000000001",
      "tiktok/@chefanna/video/7300000000000000001.html",
    );
    expect(r?.bron).toBe("link-bijschrift");
    expect(r?.vul_aan).toBe(true);
    expect(r?.title).toBe("Snelle pasta met spinazie en citroen 🍋");
    expect(r?.description).toMatch(/snelste doordeweekse pasta/);
    expect(r?.ingredients).toEqual([]);
    expect(r?.instructions).toEqual([]);
  });
  it("afgeschermde Instagram-pagina: te weinig tekst (de import meldt 'afgeschermd')", () => {
    const { tekst } = adapterVoor("instagram").tekstUit(lees("instagram/p/afgeschermd.html"));
    expect(tekst.replace(/\s/g, "").length).toBeLessThan(60);
  });
});
