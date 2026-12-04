/**
 * M4 — Tekst uit een Word-bestand (.docx) halen in de browser, zonder pakket.
 *
 * Een .docx is een zip. We zoeken de centrale map, nemen `word/document.xml`, pakken die uit
 * met `DecompressionStream("deflate-raw")` en maken van elke alinea (`w:p`) een regel.
 * Een oud Word-bestand (.doc, OLE-formaat) lezen we niet: daarvoor een eerlijke melding.
 */
import { kanUitpakken, pakUit } from "@/lib/capture/inpakken";

export type DocxReden =
  "oud-word" | "geen-docx" | "geen-tekst" | "stuk" | "uitpakken-niet-beschikbaar";

export type DocxUitkomst = { ok: true; tekst: string } | { ok: false; reden: DocxReden };

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

export function isOudWord(bytes: Uint8Array): boolean {
  return OLE.every((b, i) => bytes[i] === b);
}

export function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

type ZipItem = { naam: string; methode: number; grootte: number; plek: number };

/** Leest de centrale map van een zip. */
export function zipInhoud(bytes: Uint8Array): ZipItem[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("geen-zip");
  const aantal = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const items: ZipItem[] = [];
  const decoder = new TextDecoder();
  for (let n = 0; n < aantal && p + 46 <= bytes.length; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const methode = dv.getUint16(p + 10, true);
    const grootte = dv.getUint32(p + 20, true);
    const naamLengte = dv.getUint16(p + 28, true);
    const extraLengte = dv.getUint16(p + 30, true);
    const commentaarLengte = dv.getUint16(p + 32, true);
    const plek = dv.getUint32(p + 42, true);
    const naam = decoder.decode(bytes.subarray(p + 46, p + 46 + naamLengte));
    items.push({ naam, methode, grootte, plek });
    p += 46 + naamLengte + extraLengte + commentaarLengte;
  }
  return items;
}

/** Pakt één bestand uit de zip uit. */
export async function zipBestand(bytes: Uint8Array, item: ZipItem): Promise<Uint8Array> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(item.plek, true) !== 0x04034b50) throw new Error("stuk");
  const naamLengte = dv.getUint16(item.plek + 26, true);
  const extraLengte = dv.getUint16(item.plek + 28, true);
  const begin = item.plek + 30 + naamLengte + extraLengte;
  const data = bytes.subarray(begin, begin + item.grootte);
  if (item.methode === 0) return data;
  if (item.methode === 8) return pakUit(data, "deflate-raw");
  throw new Error("onbekende-methode");
}

const ENTITEITEN: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function ontsnapXml(tekst: string): string {
  return tekst.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (heel, code: string) => {
    if (code.startsWith("#x")) return String.fromCodePoint(parseInt(code.slice(2), 16));
    if (code.startsWith("#")) return String.fromCodePoint(Number(code.slice(1)));
    return ENTITEITEN[code] ?? heel;
  });
}

/** `word/document.xml` → regels tekst (één per alinea; tabs en regeleindes blijven). */
export function tekstUitDocumentXml(xml: string): string {
  const body = /<w:body[\s\S]*<\/w:body>/.exec(xml)?.[0] ?? xml;
  const regels: string[] = [];
  for (const p of body.matchAll(/<w:p\b[^>]*\/>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const inhoud = p[1] ?? "";
    let regel = "";
    for (const deel of inhoud.matchAll(
      /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:(?:br|cr)\b[^>]*\/>/g,
    )) {
      if (deel[1] !== undefined) regel += ontsnapXml(deel[1]);
      else if (deel[0].startsWith("<w:tab")) regel += "\t";
      else regel += "\n";
    }
    regels.push(regel.replace(/[ \t]+$/g, ""));
  }
  return regels
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Hoofdfunctie: bytes van een .docx → tekst (of een eerlijke reden waarom niet). */
export async function leesDocxTekst(bytes: Uint8Array): Promise<DocxUitkomst> {
  if (isOudWord(bytes)) return { ok: false, reden: "oud-word" };
  if (!isZip(bytes)) return { ok: false, reden: "geen-docx" };
  if (!kanUitpakken()) return { ok: false, reden: "uitpakken-niet-beschikbaar" };
  try {
    const items = zipInhoud(bytes);
    const document = items.find((i) => i.naam === "word/document.xml");
    if (!document) return { ok: false, reden: "geen-docx" };
    const xml = new TextDecoder().decode(await zipBestand(bytes, document));
    const tekst = tekstUitDocumentXml(xml);
    if (tekst.replace(/\s/g, "").length < 5) return { ok: false, reden: "geen-tekst" };
    return { ok: true, tekst };
  } catch {
    return { ok: false, reden: "stuk" };
  }
}
