/**
 * M10-C (DEEL 4C) — productmatching met verpakkingen, met de voorbeelden uit het masterplan:
 * 300 g tomaten, 1 l melk, 250 g kip, 2 uien (+ el/tl, kg ↔ g, cl ↔ l). Verzonnen testproducten.
 */
import { describe, expect, it } from "vitest";
import {
  alternatievenVoor,
  kiesVerpakking,
  matchProduct,
  matchTotaal,
  overschotTekst,
} from "./matching";
import { TestSupermarktProvider, type ProductVoorstel } from "./provider";
import type { LijstRegel } from "./mandje";

const regel = (name: string, quantity: number | null, unit: string): LijstRegel => ({
  id: name,
  name,
  quantity,
  unit,
});
const p = (
  naam: string,
  prijsCent: number | null,
  quantity: number,
  unit: string,
  extra: Partial<ProductVoorstel> = {},
): ProductVoorstel => ({
  naam,
  prijsCent,
  inhoud: `${quantity} ${unit}`,
  label: "testgegevens",
  maat: { quantity, unit },
  ...extra,
});
const winkel = new TestSupermarktProvider();

describe("masterplan-voorbeelden met de testwinkel", () => {
  it("300 g tomaten → 1 × passata 500 g, 200 g over, gebruikt 60 % van de prijs", async () => {
    const r = regel("tomaten", 300, "g");
    const m = kiesVerpakking(r, await winkel.productVoorstellen("tomaten"))!;
    expect(m.product.naam).toBe("Passata (test)");
    expect(m.aantal).toBe(1);
    expect(m.totaalCent).toBe(99);
    expect(m.gebruiktCent).toBe(59); // 99 × 300/500 = 59,4
    expect(overschotTekst(m)).toBe("200 g over");
  });

  it("1 l melk → 1 × halfvolle melk 1 l (niet het 6-pak, niet bio), niets over", async () => {
    const r = regel("melk", 1, "l");
    const voorstellen = await winkel.productVoorstellen("melk");
    const m = kiesVerpakking(r, voorstellen)!;
    expect(m.product.naam).toBe("Halfvolle melk (test)");
    expect(m.aantal).toBe(1);
    expect(m.totaalCent).toBe(109);
    expect(m.overschot).toBeNull();
    expect(m.eenheidsprijs).toEqual({ cent: 109, per: "l" });
    // Alternatieven: goedkoopste eerst, het gekozen product niet opnieuw.
    const alt = alternatievenVoor(r, voorstellen, m.product).map((x) => x.product.naam);
    expect(alt).toEqual(["Halfvolle melk bio (test)", "Halfvolle melk, 6 × 1 l (test)"]);
  });

  it("250 g kip → 1 × kippenfilet 500 g, 250 g over; aankoop 649, gebruikt 325", async () => {
    const r = regel("kip", 250, "g");
    const m = kiesVerpakking(r, await winkel.productVoorstellen("kipfilet"))!;
    expect(m.product.naam).toBe("Kippenfilet (test)");
    expect([m.aantal, m.totaalCent, m.gebruiktCent]).toEqual([1, 649, 325]);
    expect(overschotTekst(m)).toBe("250 g over");
    expect(m.eenheidsprijs).toEqual({ cent: 1298, per: "kg" });
  });

  it("2 uien → 2 × losse ui (78 cent) is goedkoper dan het net van 1 kg", async () => {
    const r = regel("uien", 2, "");
    const voorstellen = await winkel.productVoorstellen("uien");
    const m = kiesVerpakking(r, voorstellen)!;
    expect(m.product.naam).toBe("Gele uien, los (test)");
    expect([m.aantal, m.totaalCent]).toEqual([2, 78]);
    // Het net: 2 uien = 240 g (stukgewicht 120 g) → 1 net, 760 g over.
    const net = matchProduct(
      r,
      voorstellen.find((x) => x.naam === "Gele uien (test)")!,
    );
    expect(net.aantal).toBe(1);
    expect(overschotTekst(net)).toBe("760 g over");
    expect(net.gebruiktCent).toBe(36); // 149 × 240/1000 = 35,76
  });

  it("synoniem: 'ajuinen' vindt de uien", async () => {
    expect((await winkel.productVoorstellen("ajuinen")).length).toBeGreaterThan(0);
  });
});

describe("eenheden en verpakkingen", () => {
  it("2 el olie (30 ml) → 1 fles van 500 ml, 470 ml over", () => {
    const m = kiesVerpakking(regel("olijfolie", 2, "el"), [p("Olijfolie", 549, 500, "ml")])!;
    expect(m.aantal).toBe(1);
    expect(overschotTekst(m)).toBe("47 cl over");
    expect(m.gebruiktCent).toBe(33);
  });

  it("1 tl zout-vrij kruid (5 ml) en kg ↔ g, cl ↔ l rekenen mee", () => {
    expect(
      kiesVerpakking(regel("paprikapoeder", 1, "tl"), [p("Paprika", 199, 50, "ml")])!.aantal,
    ).toBe(1);
    expect(kiesVerpakking(regel("bloem", 1.5, "kg"), [p("Bloem", 99, 1000, "g")])!.aantal).toBe(2);
    expect(kiesVerpakking(regel("room", 50, "cl"), [p("Room", 129, 0.25, "l")])!.aantal).toBe(2);
  });

  it("goedkoopste aankoop wint, ook als dat twee kleine verpakkingen zijn", () => {
    const m = kiesVerpakking(regel("rijst", 900, "g"), [
      p("Rijst 1 kg", 249, 1, "kg"),
      p("Rijst 500 g", 99, 500, "g"),
    ])!;
    expect(m.product.naam).toBe("Rijst 500 g");
    expect([m.aantal, m.totaalCent]).toEqual([2, 198]);
  });

  it("gelijke prijs → minste overschot", () => {
    const m = kiesVerpakking(regel("pasta", 400, "g"), [
      p("Pasta 1 kg", 200, 1, "kg"),
      p("Pasta 500 g", 200, 500, "g"),
    ])!;
    expect(m.product.naam).toBe("Pasta 500 g");
  });

  it("onbekende prijs is nooit 'goedkoopst'; zonder enige prijs: kleinste die genoeg is", () => {
    const a = kiesVerpakking(regel("kaas", 200, "g"), [
      p("Kaas zonder prijs", null, 200, "g"),
      p("Kaas", 450, 400, "g"),
    ])!;
    expect(a.product.naam).toBe("Kaas");
    const b = kiesVerpakking(regel("kaas", 200, "g"), [
      p("Kaas groot", null, 1, "kg"),
      p("Kaas klein", null, 250, "g"),
    ])!;
    expect(b.product.naam).toBe("Kaas klein");
    expect(b.totaalCent).toBeNull();
  });

  it("eenheden die niet passen: 1 verpakking, 'niet te rekenen', geen gebruikt-bedrag", () => {
    const m = kiesVerpakking(regel("peterselie", 1, "bos"), [p("Peterselie", 129, 30, "g")])!;
    expect(m.gerekend).toBe(false);
    expect(m.aantal).toBe(1);
    expect(m.gebruiktCent).toBeNull();
  });

  it("geen voorstellen → null", () => {
    expect(kiesVerpakking(regel("saffraan", 1, "g"), [])).toBeNull();
  });
});

describe("totaal van een mandje", () => {
  it("aankoop, gebruikt en overschot; zonder prijs telt nergens mee (nooit € 0)", async () => {
    const matches = [
      kiesVerpakking(regel("tomaten", 300, "g"), await winkel.productVoorstellen("tomaten"))!,
      kiesVerpakking(regel("kip", 250, "g"), await winkel.productVoorstellen("kip"))!,
      kiesVerpakking(regel("brood", 1, ""), [
        { naam: "Bakkersbrood (test)", prijsCent: null, inhoud: "1 stuk", label: "testgegevens" },
      ])!,
    ];
    const t = matchTotaal(matches);
    expect(t.aankoopCent).toBe(99 + 649);
    expect(t.gebruiktCent).toBe(59 + 325);
    expect(t.overschotCent).toBe(99 + 649 - 59 - 325);
    expect(t.zonderPrijs).toEqual(["Bakkersbrood (test)"]);
  });
});
