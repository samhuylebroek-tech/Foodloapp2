import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { doelVoorGedeeld, isDeelMelding, kortIn } from "@/lib/capture/delen";
import { inhoudVoorRegels, maakDocx, maakOudWord, maakPdf } from "@/lib/capture/testbestanden";

const params = (pad: string) => new URL(pad, "http://x").searchParams;

describe("deelmenu → juiste importroute", () => {
  it("link en tekst gaan door naar /recepten/nieuw", async () => {
    const pad = await doelVoorGedeeld({
      title: "Stoofvlees",
      text: "Lekker",
      url: "https://voorbeeld.be/r",
    });
    expect(pad.startsWith("/recepten/nieuw?")).toBe(true);
    const p = params(pad);
    expect(p.get("title")).toBe("Stoofvlees");
    expect(p.get("text")).toBe("Lekker");
    expect(p.get("url")).toBe("https://voorbeeld.be/r");
  });

  it("geen gevaarlijke links (javascript:) en niets → kale pagina", async () => {
    expect(params(await doelVoorGedeeld({ url: "javascript:alert(1)" })).get("url")).toBeNull();
    expect(await doelVoorGedeeld({})).toBe("/recepten/nieuw");
  });

  it("PDF: tekst eruit, bestandsnaam als bron", async () => {
    const bytes = await maakPdf({
      paginas: [inhoudVoorRegels(["Wafels", "250 g bloem", "2 eieren", "Bak ze goudbruin."])],
      inpakken: true,
    });
    const p = params(
      await doelVoorGedeeld({
        bestanden: [{ naam: "wafels.pdf", type: "application/pdf", bytes }],
      }),
    );
    expect(p.get("bestand")).toBe("wafels.pdf");
    expect(p.get("text")).toContain("250 g bloem");
    expect(p.get("melding")).toBeNull();
  });

  it("Word (.docx) en oud Word (.doc)", async () => {
    const docx = await maakDocx(["Hutsepot", "1 kg wortelen"]);
    const ok = params(
      await doelVoorGedeeld({ bestanden: [{ naam: "hutsepot.docx", type: "", bytes: docx }] }),
    );
    expect(ok.get("text")).toBe("Hutsepot\n1 kg wortelen");
    const oud = params(
      await doelVoorGedeeld({
        bestanden: [{ naam: "oud.doc", type: "application/msword", bytes: maakOudWord() }],
      }),
    );
    expect(oud.get("melding")).toBe("oud-word");
  });

  it("scan-PDF en foto → foto-route met uitleg", async () => {
    const scan = await maakPdf({ paginas: [""], scan: true });
    expect(
      params(
        await doelVoorGedeeld({
          bestanden: [{ naam: "scan.pdf", type: "application/pdf", bytes: scan }],
        }),
      ).get("melding"),
    ).toBe("scan");
    const foto = params(
      await doelVoorGedeeld({
        bestanden: [{ naam: "IMG.jpg", type: "image/jpeg", bytes: new Uint8Array(30) }],
      }),
    );
    expect(foto.get("melding")).toBe("foto");
    expect(isDeelMelding("foto")).toBe(true);
    expect(isDeelMelding("iets")).toBe(false);
  });

  it("lange tekst wordt netjes ingekort (onder de kopgrens) met een vlag", async () => {
    const lang = Array.from({ length: 800 }, (_, i) => `Regel ${i} met wat crème en één ui`).join(
      "\n",
    );
    const k = kortIn(lang);
    expect(k.ingekort).toBe(true);
    expect(encodeURIComponent(k.tekst).length).toBeLessThanOrEqual(9000);
    expect(k.tekst.endsWith("ui")).toBe(true);
    const p = params(await doelVoorGedeeld({ text: lang }));
    expect(p.get("ingekort")).toBe("1");
  });

  it("manifest: share_target naar /api/delen met tekst, url en bestanden", () => {
    const m = JSON.parse(
      readFileSync(
        path.resolve(import.meta.dirname, "../../../public/manifest.webmanifest"),
        "utf8",
      ),
    );
    expect(m.share_target.action).toBe("/api/delen");
    expect(m.share_target.method).toBe("POST");
    expect(m.share_target.enctype).toBe("multipart/form-data");
    expect(m.share_target.params).toMatchObject({ title: "title", text: "text", url: "url" });
    expect(m.share_target.params.files[0].name).toBe("bestanden");
    expect(m.share_target.params.files[0].accept).toEqual(
      expect.arrayContaining(["application/pdf", ".docx", "image/*"]),
    );
  });
});
