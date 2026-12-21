/**
 * M10-C (C-07, DEEL 4H) — contracttests tegen een NAGEBOOTSTE partner-API.
 *
 * Wat dit bewijst: dat Foodlo's winkeladapter het contract uit `adapters/winkels.ts` (`PartnerProduct`)
 * correct leest en elke fout netjes afhandelt, over echt HTTP (een lokale testserver in deze test,
 * geen pakket, geen internet). Wat dit NIET bewijst: dat een echte winkel dit contract aanbiedt.
 * Het contract is NIET GEVERIFIEERD met een winkel (status G, SUPERMARKT-INTEGRATIES.md).
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdapterFout, AdapterUit, type AdapterLog, type Haal } from "./contract";
import { partnerVoorstellen, WINKEL_ADAPTERS } from "./winkels";

type Gedrag = "goed" | "traag" | "429" | "500" | "onleesbaar" | "vorm" | "leeg" | "veel";
let gedrag: Gedrag = "goed";
const aanvragen: { pad: string; headers: IncomingMessage["headers"] }[] = [];
let server: Server;
let basisUrl = "";

const GOED = {
  producten: [
    {
      naam: "Halfvolle melk",
      inhoud: "1 l",
      prijs_cent: 109,
      prijs_op: "2026-12-09T08:00:00Z",
      merk: "Huismerk",
      maat: { quantity: 1, unit: "l" },
    },
    // Prijs zonder datum: mag nooit als actueel getoond worden.
    { naam: "Melk bio", inhoud: "1 l", prijs_cent: 159, prijs_op: null, bio: true },
    // Gedeeltelijk: geen naam → weg; rest blijft.
    { inhoud: "1 l", prijs_cent: 99 },
    // Ongeldige prijzen → geen prijs (nooit € 0 of negatief).
    { naam: "Melk 6-pak", inhoud: "6 l", prijs_cent: -3 },
    { naam: "Melk lactosevrij", inhoud: "1 l", prijs_cent: "1,29" },
    { naam: "Karnemelk", inhoud: "1 l", prijs_cent: 0 },
  ],
};

beforeAll(async () => {
  server = createServer((req, res) => {
    aanvragen.push({ pad: req.url ?? "", headers: req.headers });
    const stuur = (status: number, body: string, headers: Record<string, string> = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(body);
    };
    switch (gedrag) {
      case "goed":
        return stuur(200, JSON.stringify(GOED));
      case "traag":
        return void setTimeout(() => stuur(200, JSON.stringify(GOED)), 1500);
      case "429":
        return stuur(429, "{}", { "retry-after": "30" });
      case "500":
        return stuur(500, '{"fout":"intern"}');
      case "onleesbaar":
        return stuur(200, "<html>geen json</html>");
      case "vorm":
        return stuur(200, JSON.stringify({ items: [] }));
      case "leeg":
        return stuur(200, JSON.stringify({ producten: [] }));
      case "veel":
        return stuur(
          200,
          JSON.stringify({
            producten: Array.from({ length: 500 }, (_, i) => ({
              naam: `Product ${i}`,
              inhoud: "1 st",
              prijs_cent: 100,
              prijs_op: "2026-12-09",
            })),
          }),
        );
    }
  });
  await new Promise<void>((klaar) => server.listen(0, "127.0.0.1", klaar));
  basisUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
afterAll(() => new Promise<void>((klaar) => server.close(() => klaar())));

const haal: Haal = (url, init) => fetch(url, init);
const colruyt = WINKEL_ADAPTERS.find((a) => a.id === "colruyt")!;
const ZOEK = "melk voor Marie Peeters"; // mag nooit in een logregel staan

async function roep(g: Gedrag, extra: { timeoutMs?: number } = {}) {
  gedrag = g;
  const log: AdapterLog[] = [];
  try {
    const r = await partnerVoorstellen(colruyt, ZOEK, {
      aan: true,
      haal,
      basisUrl,
      logboek: (l) => log.push(l),
      ...extra,
    });
    return { r, fout: null as Error | null, log };
  } catch (e) {
    return { r: null, fout: e as Error, log };
  }
}

describe("contract met een nagebootste partner-API (NIET geverifieerd met een winkel)", () => {
  it("goed antwoord: producten gelezen, prijs zonder datum zonder tijdstip, onvolledig weggelaten", async () => {
    const { r, log } = await roep("goed");
    expect(r!.map((p) => p.naam)).toEqual([
      "Halfvolle melk",
      "Melk bio",
      "Melk 6-pak",
      "Melk lactosevrij",
      "Karnemelk",
    ]);
    expect(r![0]).toMatchObject({
      prijsCent: 109,
      prijsOp: "2026-12-09T08:00:00Z",
      label: "partner",
    });
    expect(r![1]).toMatchObject({ prijsCent: 159, prijsOp: null, bio: true });
    expect(r![2]!.prijsCent).toBeNull(); // negatief
    expect(r![3]!.prijsCent).toBeNull(); // "1,29" is geen geheel aantal cent
    expect(r![4]!.prijsCent).toBeNull(); // 0 is geen prijs
    expect(log).toEqual([
      expect.objectContaining({ adapter: "colruyt", uitkomst: "ok", status: 200 }),
    ]);
  });

  it("de aanvraag gaat naar Foodlo's server-pad, met beperkte zoekterm en zonder sleutel uit de browser", async () => {
    aanvragen.length = 0;
    await roep("goed");
    expect(aanvragen).toHaveLength(1);
    expect(aanvragen[0]!.pad).toMatch(/^\/winkels\/colruyt\/producten\?q=/);
    expect(aanvragen[0]!.headers["authorization"]).toBeUndefined();
    expect(aanvragen[0]!.headers["accept"]).toBe("application/json");
  });

  it("time-out: nette fout, logregel 'time-out', geen stille lege lijst", async () => {
    const { fout, log } = await roep("traag", { timeoutMs: 200 });
    expect(fout).toBeInstanceOf(AdapterFout);
    expect(fout!.message).toMatch(/geen antwoord binnen|te traag/);
    expect(log[0]!.uitkomst).toBe("time-out");
  });

  it("429: 'te veel aanvragen' met de wachttijd van de bron", async () => {
    const { fout, log } = await roep("429");
    expect(fout!.message).toContain("te veel aanvragen; probeer over 30 s opnieuw");
    expect(log[0]).toMatchObject({ uitkomst: "te-veel", status: 429 });
  });

  it("5xx, onleesbaar en onverwachte vorm: elk een eigen nette fout", async () => {
    expect((await roep("500")).fout!.message).toContain("status 500");
    expect((await roep("onleesbaar")).fout!.message).toContain("onleesbaar antwoord");
    expect((await roep("vorm")).fout!.message).toContain("onverwacht antwoord");
  });

  it("leeg antwoord is een lege lijst (niet gevonden), geen fout", async () => {
    const { r, fout } = await roep("leeg");
    expect(fout).toBeNull();
    expect(r).toEqual([]);
  });

  it("een bron kan de app niet overspoelen: maximaal 50 producten", async () => {
    expect((await roep("veel")).r).toHaveLength(50);
  });

  it("geen verbinding (server weg): nette fout", async () => {
    const log: AdapterLog[] = [];
    await expect(
      partnerVoorstellen(colruyt, "melk", {
        aan: true,
        haal,
        basisUrl: "http://127.0.0.1:9/",
        logboek: (l) => log.push(l),
      }),
    ).rejects.toThrow(/geen verbinding/);
    expect(log[0]!.uitkomst).toBe("fout");
  });

  it("logregels bevatten nooit de zoekterm, de url of een naam", async () => {
    const alle: AdapterLog[] = [];
    for (const g of ["goed", "429", "500", "onleesbaar"] as const)
      alle.push(...(await roep(g)).log);
    const tekst = JSON.stringify(alle);
    expect(tekst).not.toMatch(/melk|Marie|Peeters|127\.0\.0\.1|winkels\//i);
    for (const l of alle)
      expect(Object.keys(l).sort()).toEqual(["adapter", "ms", "status", "uitkomst"]);
  });

  it("adapter uit (standaard): geen enkele aanvraag naar de server", async () => {
    aanvragen.length = 0;
    await expect(partnerVoorstellen(colruyt, "melk", { haal, basisUrl })).rejects.toBeInstanceOf(
      AdapterUit,
    );
    expect(aanvragen).toHaveLength(0);
  });

  it("elke winkeladapter staat in deze build op G en volgt hetzelfde contract", async () => {
    for (const a of WINKEL_ADAPTERS) {
      expect(a.status).toBe("G");
      gedrag = "goed";
      const r = await partnerVoorstellen(a, "melk", { aan: true, haal, basisUrl });
      expect(r[0]!.label).toBe("partner");
    }
  });
});
