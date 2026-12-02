import { describe, expect, it } from "vitest";
import { leesBestandBytes, soortVanBestand, bronVermelding } from "@/lib/capture/bestand";
import { leesDocxTekst, ontsnapXml, tekstUitDocumentXml } from "@/lib/capture/docx-tekst";
import { leesCMap, leesPdfTekst, tekstUitInhoud, tokens } from "@/lib/capture/pdf-tekst";
import { inhoudVoorRegels, maakDocx, maakOudWord, maakPdf } from "@/lib/capture/testbestanden";
import { leesReceptTekst } from "@/lib/recept-tekst";

const RECEPT = [
  "Preisoep van oma",
  "Voor 4 personen · klaar in 35 min",
  "Ingrediënten",
  "3 preien",
  "2 aardappelen",
  "1 l groentebouillon",
  "Bereiding",
  "Snij de prei in ringen.",
  "Stoof de prei 5 minuten in boter.",
  "Voeg aardappelen en bouillon toe en kook 25 minuten.",
];

describe("PDF met tekstlaag", () => {
  it("leest een gewone (niet ingepakte) PDF", async () => {
    const pdf = await maakPdf({ paginas: [inhoudVoorRegels(RECEPT)] });
    const r = await leesPdfTekst(pdf);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.tekst.split("\n")).toEqual(RECEPT);
  });

  it("pakt FlateDecode-stromen uit met DecompressionStream", async () => {
    const pdf = await maakPdf({ paginas: [inhoudVoorRegels(RECEPT)], inpakken: true });
    const r = await leesPdfTekst(pdf);
    expect(r.ok && r.tekst).toContain("Stoof de prei 5 minuten in boter.");
  });

  it("houdt de volgorde van meerdere pagina's", async () => {
    const pdf = await maakPdf({
      paginas: [inhoudVoorRegels(RECEPT.slice(0, 6)), inhoudVoorRegels(RECEPT.slice(6))],
      inpakken: true,
    });
    const r = await leesPdfTekst(pdf);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.paginas).toBe(2);
      expect(r.tekst.indexOf("Bereiding")).toBeGreaterThan(r.tekst.indexOf("3 preien"));
    }
  });

  it("vertaalt een ToUnicode-tabel (Word-PDF met hex-codes)", async () => {
    const cmap = [
      "/CIDInit /ProcSet findresource begin",
      "begincmap",
      "1 begincodespacerange <0000> <FFFF> endcodespacerange",
      "2 beginbfchar <0001> <0050> <0002> <00EB> endbfchar",
      "1 beginbfrange <0010> <0012> <0061> endbfrange",
      "endcmap",
    ].join("\n");
    // 0001=P, 0002=ë, 0010..0012 = a b c
    const inhoud = "BT /F1 12 Tf 72 700 Td <0001001000110012> Tj 0 -14 Td <0002> Tj ET";
    const pdf = await maakPdf({ paginas: [inhoud], toUnicode: cmap, inpakken: true });
    const r = await leesPdfTekst(pdf);
    expect(r.ok && r.tekst).toBe("Pabc\në");
  });

  it("TJ-arrays: grote tussenruimte wordt een spatie, kerning niet", () => {
    const t = tekstUitInhoud("BT [(Pre)-20(isoep)-400(van)-300(oma)] TJ ET", new Map());
    expect(t).toBe("Preisoep van oma");
  });

  it("escapes, octaal en ' (volgende regel)", () => {
    const t = tekstUitInhoud("BT (Saus \\(zelf\\)) Tj (cr\\350me) ' ET", new Map());
    expect(t).toBe("Saus (zelf)\ncrème");
  });

  it("slaat inline-afbeeldingen en woordenboeken over", () => {
    const tk = tokens("/P <</MCID 0>> BDC BI /W 1 /H 1 ID \x00\x01 EI (ok) Tj");
    expect(tk.some((t) => t.t === "str" && t.v === "ok")).toBe(true);
  });

  it("CMap met array-bereik", () => {
    const c = leesCMap(
      "begincodespacerange <00> <FF> endcodespacerange beginbfrange <41> <42> [<0058> <0059>] endbfrange",
    );
    expect(c.breedte).toBe(1);
    expect(c.codes.get(0x42)).toBe("Y");
  });

  it("scan zonder tekstlaag → geen-tekst (met afbeelding)", async () => {
    const pdf = await maakPdf({ paginas: [""], scan: true });
    const r = await leesPdfTekst(pdf);
    expect(r).toEqual({ ok: false, reden: "geen-tekst", afbeeldingen: 1 });
  });

  it("geen PDF of beveiligde PDF → eerlijke reden", async () => {
    expect((await leesPdfTekst(new TextEncoder().encode("hallo"))).ok).toBe(false);
    const beveiligd = new TextEncoder().encode(
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Encrypt 5 0 R >>",
    );
    const r = await leesPdfTekst(beveiligd);
    expect(!r.ok && r.reden).toBe("versleuteld");
  });

  it("PDF-tekst door dezelfde parser als plakken: naam, personen, tijd, ingrediënten, stappen", async () => {
    const pdf = await maakPdf({ paginas: [inhoudVoorRegels(RECEPT)], inpakken: true });
    const r = await leesPdfTekst(pdf);
    if (!r.ok) throw new Error("niet gelezen");
    const { recept } = leesReceptTekst(r.tekst);
    expect(recept.title).toBe("Preisoep van oma");
    expect(recept.servings).toBe(4);
    expect(recept.ingredients.map((i) => i.name)).toEqual(
      expect.arrayContaining(
        ["prei", "aardappel", "groentebouillon"].map((n) => expect.stringContaining(n)),
      ),
    );
    expect(recept.instructions).toHaveLength(3);
  });
});

describe("Word (.docx)", () => {
  it("leest alinea's uit word/document.xml (deflate-raw)", async () => {
    const docx = await maakDocx(RECEPT);
    const r = await leesDocxTekst(docx);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.tekst.split("\n")).toEqual(RECEPT);
  });

  it("leest ook een niet-ingepakte zip", async () => {
    const r = await leesDocxTekst(
      await maakDocx(["Tomatensoep", "1 kg tomaten"], { inpakken: false }),
    );
    expect(r.ok && r.tekst).toBe("Tomatensoep\n1 kg tomaten");
  });

  it("speciale tekens en entiteiten", async () => {
    const r = await leesDocxTekst(await maakDocx(["Croque & co <lekker>", "crème fraîche"]));
    expect(r.ok && r.tekst).toBe("Croque & co <lekker>\ncrème fraîche");
    expect(ontsnapXml("&#233;&#x20AC;&amp;")).toBe("é€&");
  });

  it("tabs, regeleindes en lege alinea's", () => {
    const xml =
      "<w:body><w:p><w:r><w:t>200</w:t><w:tab/><w:t>g bloem</w:t><w:br/><w:t>2 eieren</w:t></w:r></w:p><w:p/><w:p/><w:p/><w:p><w:r><w:t>Klaar</w:t></w:r></w:p></w:body>";
    expect(tekstUitDocumentXml(xml)).toBe("200\tg bloem\n2 eieren\n\nKlaar");
  });

  it("oud Word (.doc) wordt herkend, niet gelezen", async () => {
    expect(await leesDocxTekst(maakOudWord())).toEqual({ ok: false, reden: "oud-word" });
  });
});

describe("één ingang voor bestanden", () => {
  it("herkent soorten aan inhoud, type en extensie", () => {
    expect(soortVanBestand("x.bin", "", new TextEncoder().encode("%PDF-1.7\n...."))).toBe("pdf");
    expect(soortVanBestand("recept.docx", "")).toBe("docx");
    expect(soortVanBestand("recept.doc", "application/msword")).toBe("doc");
    expect(soortVanBestand("IMG_1.HEIC", "")).toBe("afbeelding");
    expect(soortVanBestand("notities.txt", "text/plain")).toBe("tekst");
    expect(soortVanBestand("film.mov", "video/quicktime")).toBe("onbekend");
  });

  it("PDF → tekst; scan → doorsturen naar foto met eerlijke uitleg", async () => {
    const ok = await leesBestandBytes(
      "oma.pdf",
      "application/pdf",
      await maakPdf({ paginas: [inhoudVoorRegels(RECEPT)] }),
    );
    expect(ok.ok).toBe(true);
    const scan = await leesBestandBytes(
      "scan.pdf",
      "application/pdf",
      await maakPdf({ paginas: [""], scan: true }),
    );
    expect(scan.ok).toBe(false);
    if (!scan.ok) {
      expect(scan.naar).toBe("foto");
      expect(scan.uitleg).toMatch(/kost credits/);
    }
  });

  it(".doc → melding 'opslaan als .docx of PDF'", async () => {
    const r = await leesBestandBytes("oud.doc", "application/msword", maakOudWord());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.uitleg).toMatch(/\.docx of PDF/);
  });

  it("tekstbestand, foto, onbekend en te groot", async () => {
    const t = await leesBestandBytes(
      "r.txt",
      "text/plain",
      new TextEncoder().encode("Soep\r\n1 ui\r\n"),
    );
    expect(t).toEqual({ ok: true, soort: "tekst", tekst: "Soep\n1 ui" });
    const f = await leesBestandBytes("a.jpg", "image/jpeg", new Uint8Array(20));
    expect(!f.ok && f.naar).toBe("foto");
    const o = await leesBestandBytes("a.zip", "application/zip", new Uint8Array(20));
    expect(!o.ok && o.titel).toMatch(/kennen we niet/);
    const groot = await leesBestandBytes("g.pdf", "application/pdf", new Uint8Array(15_000_001));
    expect(!groot.ok && groot.titel).toMatch(/te groot/);
  });

  it("bronvermelding: bestandsnaam, gedicteerd, foto op het toestel", () => {
    expect(bronVermelding("bestand", "oma.pdf")).toBe("Bron: bestand “oma.pdf”.");
    expect(bronVermelding("dictee")).toMatch(/gedicteerd/);
    expect(bronVermelding("foto-toestel")).toMatch(/op je toestel/);
  });
});
