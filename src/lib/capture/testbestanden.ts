/**
 * M4 — Testbestanden maken in de test zelf (geen echte bestanden van derden in de repository).
 * Een PDF met tekstlaag (gewoon of FlateDecode, met of zonder ToUnicode) en een .docx-zip.
 * Ook gebruikt door de E2E-test om uploadbestanden te maken.
 */

async function pak(bytes: Uint8Array, soort: "deflate" | "deflate-raw"): Promise<Uint8Array> {
  const stroom = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream(soort));
  return new Uint8Array(await new Response(stroom).arrayBuffer());
}

function latin1(tekst: string): Uint8Array {
  const uit = new Uint8Array(tekst.length);
  for (let i = 0; i < tekst.length; i++) uit[i] = tekst.charCodeAt(i) & 0xff;
  return uit;
}

function plak(delen: Uint8Array[]): Uint8Array {
  const totaal = delen.reduce((n, d) => n + d.length, 0);
  const uit = new Uint8Array(totaal);
  let p = 0;
  for (const d of delen) {
    uit.set(d, p);
    p += d.length;
  }
  return uit;
}

/** Escapet tekst voor een PDF-string tussen haakjes. */
export function pdfString(tekst: string): string {
  return `(${tekst.replace(/[\\()]/g, (c) => `\\${c}`)})`;
}

/** Inhoudsstroom met één regel per Tj, 14 punt onder elkaar. */
export function inhoudVoorRegels(regels: string[]): string {
  const delen = ["BT", "/F1 12 Tf", "72 760 Td"];
  regels.forEach((r, i) => {
    if (i > 0) delen.push("0 -14 Td");
    delen.push(`${pdfString(r)} Tj`);
  });
  delen.push("ET");
  return delen.join("\n");
}

export type PdfOpties = {
  /** Eén inhoudsstroom per pagina. */
  paginas: string[];
  inpakken?: boolean;
  /** ToUnicode-tabel voor /F1 (tekst in de inhoud is dan hex met codes uit deze tabel). */
  toUnicode?: string;
  /** Alleen een afbeelding, geen tekst (een "scan"). */
  scan?: boolean;
};

/** Bouwt een kleine, geldige PDF (met xref) uit inhoudsstromen. */
export async function maakPdf(opties: PdfOpties): Promise<Uint8Array> {
  const objecten: Uint8Array[] = [];
  const n = opties.paginas.length;
  // 1 catalogus, 2 pagina's, 3 lettertype, 4 (optioneel) ToUnicode, daarna per pagina: pagina + inhoud.
  const eersteP = 5;
  const kids = opties.paginas.map((_, i) => `${eersteP + i * 2} 0 R`).join(" ");
  const obj = (nr: number, inhoud: Uint8Array | string) =>
    typeof inhoud === "string"
      ? latin1(`${nr} 0 obj\n${inhoud}\nendobj\n`)
      : plak([latin1(`${nr} 0 obj\n`), inhoud, latin1("\nendobj\n")]);
  const stroom = async (dict: string, data: string) => {
    let bytes = latin1(data);
    let filter = "";
    if (opties.inpakken) {
      bytes = await pak(bytes, "deflate");
      filter = " /Filter /FlateDecode";
    }
    return plak([
      latin1(`<< ${dict}${filter} /Length ${bytes.length} >>\nstream\n`),
      bytes,
      latin1("\nendstream"),
    ]);
  };
  objecten.push(obj(1, "<< /Type /Catalog /Pages 2 0 R >>"));
  objecten.push(obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
  objecten.push(
    obj(
      3,
      `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica${opties.toUnicode ? " /ToUnicode 4 0 R" : ""} >>`,
    ),
  );
  objecten.push(
    opties.toUnicode ? obj(4, await stroom("", opties.toUnicode)) : obj(4, "<< /Leeg true >>"),
  );
  for (let i = 0; i < n; i++) {
    const pNr = eersteP + i * 2;
    const resources = opties.scan
      ? "<< /XObject << /Im1 99 0 R >> >>"
      : "<< /Font << /F1 3 0 R >> >>";
    objecten.push(
      obj(
        pNr,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources ${resources} /Contents ${pNr + 1} 0 R >>`,
      ),
    );
    objecten.push(
      obj(
        pNr + 1,
        await stroom("", opties.scan ? "q 595 0 0 842 0 0 cm /Im1 Do Q" : opties.paginas[i]!),
      ),
    );
  }
  if (opties.scan) {
    objecten.push(
      obj(
        99,
        plak([
          latin1(
            "<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode /Length 4 >>\nstream\n",
          ),
          new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
          latin1("\nendstream"),
        ]),
      ),
    );
  }
  const kop = latin1("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const plekken: number[] = [];
  let p = kop.length;
  for (const o of objecten) {
    plekken.push(p);
    p += o.length;
  }
  const xref = [
    "xref",
    `0 ${objecten.length + 1}`,
    "0000000000 65535 f ",
    ...plekken.map((x) => `${String(x).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objecten.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(p),
    "%%EOF",
  ].join("\n");
  return plak([kop, ...objecten, latin1(xref)]);
}

/** Bouwt een minimale .docx (zip met word/document.xml) met één alinea per regel. */
export async function maakDocx(
  regels: string[],
  opties: { inpakken?: boolean } = {},
): Promise<Uint8Array> {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const alineas = regels
    .map((r) =>
      r === ""
        ? "<w:p/>"
        : `<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr><w:r><w:t xml:space="preserve">${esc(r)}</w:t></w:r></w:p>`,
    )
    .join("");
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${alineas}<w:sectPr/></w:body></w:document>`;
  const bestanden: [string, string][] = [
    [
      "[Content_Types].xml",
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ],
    ["word/document.xml", document],
  ];
  const enc = new TextEncoder();
  const lokaal: Uint8Array[] = [];
  const centraal: Uint8Array[] = [];
  let plek = 0;
  for (const [naam, inhoud] of bestanden) {
    const ruw = enc.encode(inhoud);
    const inpakken = opties.inpakken !== false;
    const data = inpakken ? await pak(ruw, "deflate-raw") : ruw;
    const naamBytes = enc.encode(naam);
    const kop = new DataView(new ArrayBuffer(30));
    kop.setUint32(0, 0x04034b50, true);
    kop.setUint16(4, 20, true);
    kop.setUint16(8, inpakken ? 8 : 0, true);
    kop.setUint32(18, data.length, true);
    kop.setUint32(22, ruw.length, true);
    kop.setUint16(26, naamBytes.length, true);
    lokaal.push(new Uint8Array(kop.buffer), naamBytes, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(10, inpakken ? 8 : 0, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, ruw.length, true);
    c.setUint16(28, naamBytes.length, true);
    c.setUint32(42, plek, true);
    centraal.push(new Uint8Array(c.buffer), naamBytes);
    plek += 30 + naamBytes.length + data.length;
  }
  const centraalBytes = plak(centraal);
  const eind = new DataView(new ArrayBuffer(22));
  eind.setUint32(0, 0x06054b50, true);
  eind.setUint16(8, bestanden.length, true);
  eind.setUint16(10, bestanden.length, true);
  eind.setUint32(12, centraalBytes.length, true);
  eind.setUint32(16, plek, true);
  return plak([...lokaal, centraalBytes, new Uint8Array(eind.buffer)]);
}

/** Begin van een oud Word-bestand (OLE); genoeg om het te herkennen. */
export function maakOudWord(): Uint8Array {
  const b = new Uint8Array(512);
  b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  return b;
}
