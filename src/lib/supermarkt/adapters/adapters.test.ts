import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { prijsLabel } from "@/lib/prijzen/herkomst";
import { AdapterFout, AdapterUit, type Haal } from "./contract";
import { ALLE_ADAPTERS, adapterAan } from "./index";
import {
  extraAllergieWaarschuwing,
  naarGemeldePrijzen,
  naarProductInfo,
  zoekGemeldePrijzen,
  zoekProduct,
} from "./open-food-facts";
import { naarVoorstel, partnerVoorstellen, WINKEL_ADAPTERS } from "./winkels";

const fixture = (n: string) =>
  JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", n), "utf8")) as unknown;
const antwoord =
  (data: unknown, status = 200): Haal =>
  async () => ({ ok: status < 400, status, json: async () => data });
const NU = new Date("2026-12-08T12:00:00");

describe("alle koppelingen: status G, standaard uit, geen netwerk", () => {
  it("zeven koppelingen, allemaal G en uit", () => {
    expect(ALLE_ADAPTERS.map((a) => a.id)).toEqual([
      "colruyt",
      "delhaize",
      "carrefour",
      "ah",
      "jumbo",
      "open-food-facts",
      "open-prices",
    ]);
    for (const a of ALLE_ADAPTERS) {
      expect(a.status).toBe("G");
      expect(adapterAan(a.id)).toBe(false);
      expect(a.nodig.length).toBeGreaterThan(0);
    }
  });

  it("uit: gooit AdapterUit en roept haal NOOIT aan (ook niet met een haal-functie)", async () => {
    const haal = vi.fn(antwoord({ producten: [] }));
    for (const w of WINKEL_ADAPTERS)
      await expect(partnerVoorstellen(w, "melk", { haal })).rejects.toBeInstanceOf(AdapterUit);
    await expect(zoekProduct("5400000000001", { haal })).rejects.toBeInstanceOf(AdapterUit);
    await expect(zoekGemeldePrijzen("5400000000001", { haal })).rejects.toBeInstanceOf(AdapterUit);
    expect(haal).not.toHaveBeenCalled();
  });

  it("aan zonder haal-functie: nog steeds geen netwerk (geen stille fetch)", async () => {
    const echteFetch = vi.spyOn(globalThis, "fetch");
    await expect(partnerVoorstellen(WINKEL_ADAPTERS[0]!, "melk", { aan: true })).rejects.toThrow(
      /staat uit/,
    );
    expect(echteFetch).not.toHaveBeenCalled();
    echteFetch.mockRestore();
  });

  it("de foutmelding is gewone taal en zegt dat er niets verstuurd is", async () => {
    await expect(partnerVoorstellen(WINKEL_ADAPTERS[1]!, "melk")).rejects.toThrow(
      "De koppeling met Delhaize staat uit: er is nog geen akkoord. Er is niets verstuurd.",
    );
  });
});

describe("winkelcontract (partner, nagebootst)", () => {
  it("partnerproduct → voorstel met label 'partner'; onvolledig of prijs ≤ 0 = geen prijs", () => {
    expect(
      naarVoorstel({
        naam: "Halfvolle melk",
        inhoud: "1 l",
        prijs_cent: 109,
        prijs_op: "2026-12-07T08:00:00Z",
        merk: "Boni",
        maat: { quantity: 1, unit: "l" },
      }),
    ).toEqual({
      naam: "Halfvolle melk",
      inhoud: "1 l",
      prijsCent: 109,
      prijsOp: "2026-12-07T08:00:00Z",
      label: "partner",
      merk: "Boni",
      maat: { quantity: 1, unit: "l" },
    });
    expect(naarVoorstel({ inhoud: "1 l" })).toBeNull();
    expect(naarVoorstel({ naam: "X", prijs_cent: 0, prijs_op: "2026-12-07" })).toMatchObject({
      prijsCent: null,
      prijsOp: null,
    });
    expect(naarVoorstel({ naam: "X", prijs_cent: 1.5 })?.prijsCent).toBeNull();
  });

  it("aan + nagebootste server: één verzoek naar de Foodlo-server, nooit naar de winkel", async () => {
    const haal = vi.fn(
      antwoord({ producten: [{ naam: "Melk", inhoud: "1 l", prijs_cent: 99 }, { x: 1 }] }),
    );
    const r = await partnerVoorstellen(WINKEL_ADAPTERS[0]!, "melk & co", {
      aan: true,
      haal,
      basisUrl: "https://foodlo.invalid/api/",
    });
    expect(r).toHaveLength(1);
    expect(haal).toHaveBeenCalledTimes(1);
    expect(haal.mock.calls[0]![0]).toBe(
      "https://foodlo.invalid/api/winkels/colruyt/producten?q=melk%20%26%20co",
    );
  });

  it("fouten van de bron worden nette AdapterFouten (geen stille lege lijst)", async () => {
    const opties = { aan: true, basisUrl: "https://foodlo.invalid" };
    const w = WINKEL_ADAPTERS[2]!;
    await expect(
      partnerVoorstellen(w, "melk", { ...opties, haal: antwoord({}, 503) }),
    ).rejects.toBeInstanceOf(AdapterFout);
    await expect(
      partnerVoorstellen(w, "melk", { ...opties, haal: antwoord({ iets: 1 }) }),
    ).rejects.toThrow(/onverwacht antwoord/);
    await expect(
      partnerVoorstellen(w, "melk", {
        ...opties,
        haal: async () => {
          throw new Error("ECONNRESET");
        },
      }),
    ).rejects.toThrow(/geen verbinding/);
    await expect(
      partnerVoorstellen(w, "melk", { aan: true, haal: antwoord({ producten: [] }) }),
    ).rejects.toThrow(/geen server/);
  });
});

describe("Open Food Facts (fixture, geen netwerk)", () => {
  it("productinfo met Foodlo-allergenen en sporen", () => {
    expect(naarProductInfo(fixture("off-product.json"))).toEqual({
      code: "5400000000001",
      naam: "Choco met hazelnoot",
      merk: "Testmerk",
      inhoud: "400 g",
      allergenen: ["melk", "noten", "soja"],
      sporen: ["gluten", "pindas"],
      nutriscore: "e",
      bron: "Open Food Facts",
    });
    expect(naarProductInfo(fixture("off-onbekend.json"))).toBeNull();
    expect(naarProductInfo(null)).toBeNull();
  });

  it("allergenen alleen als EXTRA waarschuwing; zonder treffer nooit 'veilig'", () => {
    const info = naarProductInfo(fixture("off-product.json"))!;
    expect(extraAllergieWaarschuwing(info, ["noten", "pindas"])).toBe(
      "Volgens Open Food Facts kan dit product noten bevatten en sporen van pinda's bevatten. Dat is door vrijwilligers ingegeven: kijk altijd op de verpakking.",
    );
    expect(extraAllergieWaarschuwing(info, ["gluten"])).toMatch(/kan het sporen van gluten/);
    expect(extraAllergieWaarschuwing(info, ["vis"])).toBeNull();
    expect(extraAllergieWaarschuwing(info, [])).toBeNull();
    for (const t of [
      extraAllergieWaarschuwing(info, ["noten"]),
      extraAllergieWaarschuwing(info, ["gluten"]),
    ])
      expect(t).not.toMatch(/veilig|geen allerg/i);
  });

  it("aan + nagebootst antwoord: productinfo; ongeldige code = geen verzoek", async () => {
    const haal = vi.fn(antwoord(fixture("off-product.json")));
    const info = await zoekProduct("5400000000001", {
      aan: true,
      haal,
      basisUrl: "https://off.invalid",
    });
    expect(info?.naam).toBe("Choco met hazelnoot");
    expect(haal.mock.calls[0]![0]).toBe("https://off.invalid/api/v2/product/5400000000001");
    expect(await zoekProduct("abc", { aan: true, haal })).toBeNull();
    expect(haal).toHaveBeenCalledTimes(1);
  });
});

describe("Open Prices (fixture, geen netwerk)", () => {
  it("alleen euro, prijs > 0 en geldige datum; nieuwste eerst; altijd 'Gemelde prijs'", () => {
    const r = naarGemeldePrijzen(fixture("open-prices.json"), NU);
    expect(r.map((p) => [p.winkel, p.prijsCent, p.datum])).toEqual([
      ["Delhaize", 379, "2026-11-28"],
      ["Colruyt", 349, "2026-10-02"],
    ]);
    for (const p of r) {
      expect(p.herkomst.soort).toBe("ouder");
      expect(prijsLabel(p.herkomst, NU)).toMatch(/^Gemelde prijs van /);
      expect(prijsLabel(p.herkomst, NU)).not.toMatch(/Winkelprijs|Jouw prijs/);
    }
    expect(prijsLabel(r[0]!.herkomst, NU)).toBe("Gemelde prijs van 28 nov.");
    expect(naarGemeldePrijzen({ items: "x" })).toEqual([]);
    expect(naarGemeldePrijzen(null)).toEqual([]);
  });

  it("aan + nagebootst antwoord: één verzoek met de streepjescode", async () => {
    const haal = vi.fn(antwoord(fixture("open-prices.json")));
    const r = await zoekGemeldePrijzen("5400000000001", {
      aan: true,
      haal,
      basisUrl: "https://prices.invalid",
    });
    expect(r).toHaveLength(2);
    expect(haal.mock.calls[0]![0]).toBe(
      "https://prices.invalid/api/v1/prices?product_code=5400000000001",
    );
  });
});
