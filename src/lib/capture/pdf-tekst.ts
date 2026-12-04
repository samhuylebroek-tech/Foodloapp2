/**
 * M4 — Tekst uit een PDF halen in de browser, zonder pakket.
 *
 * Werkt voor PDF's met een tekstlaag (opgeslagen uit Word, Pages, een website of een
 * receptenprogramma): objecten lezen, stromen uitpakken met `DecompressionStream("deflate")`
 * (FlateDecode), daarna de tekstoperatoren Tj, TJ, ' en " volgen. Lettertypes met een
 * ToUnicode-tabel (meestal bij Word) worden vertaald; ook objecten in een objectstroom.
 *
 * Bewust NIET: tekenen, gescande pagina's lezen (OCR), versleutelde PDF's. Een PDF zonder
 * tekstlaag geeft `geen-tekst` terug; het scherm stuurt dan eerlijk door naar "Foto van recept".
 */
import { alsBinaireTekst, kanUitpakken, naarBytes, pakUit } from "@/lib/capture/inpakken";

export type PdfReden =
  "geen-pdf" | "versleuteld" | "geen-tekst" | "stuk" | "uitpakken-niet-beschikbaar";

export type PdfUitkomst =
  | { ok: true; tekst: string; paginas: number }
  | { ok: false; reden: PdfReden; afbeeldingen: number };

type PdfObject = { nr: number; dict: string; stroom: Uint8Array | null };

type CMap = { breedte: number; codes: Map<number, string> };

const MAX_OBJECTEN = 20_000;

/** Leest alle objecten (ook die in objectstromen) en pakt stromen uit. */
async function leesObjecten(
  bin: string,
): Promise<{ objecten: Map<number, PdfObject>; afbeeldingen: number }> {
  const objecten = new Map<number, PdfObject>();
  let afbeeldingen = 0;
  const kop = /(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  const objectStromen: PdfObject[] = [];
  while ((m = kop.exec(bin)) && objecten.size < MAX_OBJECTEN) {
    const nr = Number(m[1]);
    const begin = m.index + m[0].length;
    const streamPos = bin.indexOf("stream", begin);
    const eindObj = bin.indexOf("endobj", begin);
    if (eindObj < 0) break;
    if (streamPos >= 0 && streamPos < eindObj && bin.slice(streamPos - 3, streamPos) !== "end") {
      const dict = bin.slice(begin, streamPos);
      let dataBegin = streamPos + "stream".length;
      if (bin[dataBegin] === "\r") dataBegin++;
      if (bin[dataBegin] === "\n") dataBegin++;
      const eindStroom = bin.indexOf("endstream", dataBegin);
      if (eindStroom < 0) break;
      const lengte = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
      let dataEind = eindStroom;
      if (lengte && dataBegin + Number(lengte[1]) <= eindStroom) {
        dataEind = dataBegin + Number(lengte[1]);
      } else {
        while (dataEind > dataBegin && /[\r\n]/.test(bin[dataEind - 1] ?? "")) dataEind--;
      }
      const ruw = naarBytes(bin.slice(dataBegin, dataEind));
      const volgendeEind = bin.indexOf("endobj", eindStroom);
      kop.lastIndex = volgendeEind < 0 ? bin.length : volgendeEind + 6;
      if (/\/Subtype\s*\/Image/.test(dict)) {
        afbeeldingen++;
        objecten.set(nr, { nr, dict, stroom: null });
        continue;
      }
      const filters = [...dict.matchAll(/\/(\w+Decode)\b/g)].map((x) => x[1]);
      let stroom: Uint8Array | null = null;
      if (filters.length === 0) stroom = ruw;
      else if (filters.length === 1 && filters[0] === "FlateDecode") {
        try {
          stroom = await pakUit(ruw, "deflate");
        } catch {
          stroom = null;
        }
      }
      const obj = { nr, dict, stroom };
      objecten.set(nr, obj);
      if (/\/Type\s*\/ObjStm/.test(dict) && stroom) objectStromen.push(obj);
      continue;
    }
    objecten.set(nr, { nr, dict: bin.slice(begin, eindObj), stroom: null });
    kop.lastIndex = eindObj + 6;
  }
  // Objecten in objectstromen (PDF 1.5+, vaak bij Word): alleen woordenboeken, geen stromen.
  for (const os of objectStromen) {
    const tekst = alsBinaireTekst(os.stroom!);
    const n = Number(/\/N\s+(\d+)/.exec(os.dict)?.[1] ?? 0);
    const eerste = Number(/\/First\s+(\d+)/.exec(os.dict)?.[1] ?? 0);
    const getallen = tekst.slice(0, eerste).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n; i++) {
      const nr = getallen[i * 2];
      const plek = getallen[i * 2 + 1];
      if (nr === undefined || plek === undefined || objecten.has(nr)) continue;
      const volgende = getallen[i * 2 + 3];
      const eind = volgende === undefined ? tekst.length : eerste + volgende;
      objecten.set(nr, { nr, dict: tekst.slice(eerste + plek, eind), stroom: null });
    }
  }
  return { objecten, afbeeldingen };
}

function hexNaarGetal(hex: string): number {
  return parseInt(hex || "0", 16);
}

function utf16Hex(hex: string): string {
  let uit = "";
  for (let i = 0; i + 4 <= hex.length; i += 4)
    uit += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  if (hex.length === 2) uit += String.fromCharCode(parseInt(hex, 16));
  return uit;
}

/** ToUnicode-tabel lezen (bfchar en bfrange). */
export function leesCMap(tekst: string): CMap {
  const codes = new Map<number, string>();
  const ruimte = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(tekst);
  const breedte = ruimte ? Math.max(1, Math.round((ruimte[1] ?? "00").length / 2)) : 2;
  for (const blok of tekst.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const p of (blok[1] ?? "").matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) {
      codes.set(hexNaarGetal(p[1] ?? ""), utf16Hex(p[2] ?? ""));
    }
  }
  for (const blok of tekst.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const inhoud = blok[1] ?? "";
    for (const p of inhoud.matchAll(
      /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]*)\])/g,
    )) {
      const laag = hexNaarGetal(p[1] ?? "");
      const hoog = Math.min(hexNaarGetal(p[2] ?? ""), laag + 2000);
      if (p[3] !== undefined) {
        const basis = hexNaarGetal(p[3]);
        const lengte = p[3].length;
        for (let c = laag; c <= hoog; c++) {
          codes.set(c, utf16Hex((basis + (c - laag)).toString(16).padStart(lengte, "0")));
        }
      } else {
        const lijst = [...(p[4] ?? "").matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => x[1] ?? "");
        lijst.forEach((h, i) => codes.set(laag + i, utf16Hex(h)));
      }
    }
  }
  return { breedte, codes };
}

let winAnsi: TextDecoder | null = null;
function decodeerZonderTabel(bytes: string): string {
  try {
    winAnsi ??= new TextDecoder("windows-1252");
    return winAnsi.decode(naarBytes(bytes));
  } catch {
    return bytes;
  }
}

function decodeer(bytes: string, cmap: CMap | undefined): string {
  if (!cmap) return decodeerZonderTabel(bytes);
  let uit = "";
  for (let i = 0; i < bytes.length; i += cmap.breedte) {
    let code = 0;
    for (let j = 0; j < cmap.breedte; j++) code = code * 256 + (bytes.charCodeAt(i + j) & 0xff);
    uit += cmap.codes.get(code) ?? (cmap.breedte === 1 ? decodeerZonderTabel(bytes[i] ?? "") : "");
  }
  return uit;
}

type Token =
  | { t: "str"; v: string }
  | { t: "num"; v: number }
  | { t: "name"; v: string }
  | { t: "op"; v: string }
  | { t: "arr"; v: Token[] };

const SCHEIDING = /[\s()<>[\]{}/%]/;

/** Leest een letterlijke string vanaf `(`; geeft de bytes en de positie na `)`. */
function leesLetterlijk(s: string, start: number): [string, number] {
  let diepte = 1;
  let i = start + 1;
  let uit = "";
  while (i < s.length && diepte > 0) {
    const c = s[i]!;
    if (c === "\\") {
      const n = s[i + 1] ?? "";
      const vertaling: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
      if (n in vertaling) {
        uit += vertaling[n];
        i += 2;
      } else if (/[0-7]/.test(n)) {
        const oct = /^[0-7]{1,3}/.exec(s.slice(i + 1, i + 4))![0];
        uit += String.fromCharCode(parseInt(oct, 8) & 0xff);
        i += 1 + oct.length;
      } else if (n === "\r" || n === "\n") {
        i += 2;
        if (n === "\r" && s[i] === "\n") i++;
      } else {
        uit += n;
        i += 2;
      }
      continue;
    }
    if (c === "(") diepte++;
    if (c === ")") {
      diepte--;
      if (diepte === 0) break;
    }
    uit += c;
    i++;
  }
  return [uit, i + 1];
}

/** Zet een inhoudsstroom om in tokens (met arrays samengevoegd). Inline-afbeeldingen worden overgeslagen. */
export function tokens(s: string): Token[] {
  const stapel: Token[][] = [[]];
  let i = 0;
  const voeg = (t: Token) => stapel[stapel.length - 1]!.push(t);
  while (i < s.length) {
    const c = s[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === "%") {
      while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++;
      continue;
    }
    if (c === "(") {
      const [v, na] = leesLetterlijk(s, i);
      voeg({ t: "str", v });
      i = na;
      continue;
    }
    if (c === "<" && s[i + 1] === "<") {
      // Woordenboek in de inhoud (bv. bij BDC): overslaan tot het bijhorende >>.
      let diepte = 0;
      while (i < s.length) {
        if (s[i] === "<" && s[i + 1] === "<") {
          diepte++;
          i += 2;
        } else if (s[i] === ">" && s[i + 1] === ">") {
          diepte--;
          i += 2;
          if (diepte === 0) break;
        } else i++;
      }
      continue;
    }
    if (c === "<") {
      const eind = s.indexOf(">", i);
      const hex = s.slice(i + 1, eind < 0 ? s.length : eind).replace(/[^0-9a-fA-F]/g, "");
      const even = hex.length % 2 ? `${hex}0` : hex;
      let v = "";
      for (let k = 0; k < even.length; k += 2)
        v += String.fromCharCode(parseInt(even.slice(k, k + 2), 16));
      voeg({ t: "str", v });
      i = eind < 0 ? s.length : eind + 1;
      continue;
    }
    if (c === "[") {
      stapel.push([]);
      i++;
      continue;
    }
    if (c === "]") {
      const arr = stapel.length > 1 ? stapel.pop()! : [];
      voeg({ t: "arr", v: arr });
      i++;
      continue;
    }
    if (c === "/") {
      let j = i + 1;
      while (j < s.length && !SCHEIDING.test(s[j]!)) j++;
      voeg({ t: "name", v: s.slice(i + 1, j) });
      i = j;
      continue;
    }
    let j = i;
    while (j < s.length && !SCHEIDING.test(s[j]!)) j++;
    if (j === i) {
      i++;
      continue;
    }
    const woord = s.slice(i, j);
    i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(woord)) {
      voeg({ t: "num", v: Number(woord) });
      continue;
    }
    voeg({ t: "op", v: woord });
    if (woord === "ID") {
      // Inline-afbeelding: ruwe bytes tot " EI".
      const eind = s.slice(i).search(/\sEI(?=[\s]|$)/);
      i = eind < 0 ? s.length : i + eind + 3;
    }
  }
  while (stapel.length > 1) {
    const arr = stapel.pop()!;
    stapel[stapel.length - 1]!.push({ t: "arr", v: arr });
  }
  return stapel[0]!;
}

/** Volgt de tekstoperatoren van één inhoudsstroom. */
export function tekstUitInhoud(inhoud: string, fonts: Map<string, CMap | undefined>): string {
  const regels: string[] = [];
  let regel = "";
  let operanden: Token[] = [];
  let font: CMap | undefined;
  let laatsteY: number | null = null;
  const nieuweRegel = () => {
    if (regel.trim()) regels.push(regel);
    regel = "";
  };
  const schrijf = (bytes: string) => {
    regel += decodeer(bytes, font);
  };
  for (const tok of tokens(inhoud)) {
    if (tok.t !== "op") {
      operanden.push(tok);
      continue;
    }
    const op = tok.v;
    const getal = (k: number) => {
      const t = operanden[operanden.length - k];
      return t && t.t === "num" ? t.v : 0;
    };
    switch (op) {
      case "Tf": {
        const naam = operanden.find((o) => o.t === "name");
        font = naam && naam.t === "name" ? fonts.get(naam.v) : undefined;
        break;
      }
      case "Td":
      case "TD": {
        const ty = getal(1);
        const tx = getal(2);
        if (Math.abs(ty) > 0.01) nieuweRegel();
        else if (tx > 0.01 && regel && !regel.endsWith(" ")) regel += " ";
        break;
      }
      case "Tm": {
        const y = getal(1);
        if (laatsteY !== null && Math.abs(y - laatsteY) > 0.01) nieuweRegel();
        else if (laatsteY !== null && regel && !regel.endsWith(" ")) regel += " ";
        laatsteY = y;
        break;
      }
      case "T*":
        nieuweRegel();
        break;
      case "Tj": {
        const s = operanden[operanden.length - 1];
        if (s?.t === "str") schrijf(s.v);
        break;
      }
      case "'":
      case '"': {
        nieuweRegel();
        const s = operanden[operanden.length - 1];
        if (s?.t === "str") schrijf(s.v);
        break;
      }
      case "TJ": {
        const arr = operanden[operanden.length - 1];
        if (arr?.t === "arr") {
          for (const deel of arr.v) {
            if (deel.t === "str") schrijf(deel.v);
            else if (deel.t === "num" && deel.v < -250 && regel && !regel.endsWith(" "))
              regel += " ";
          }
        }
        break;
      }
      case "ET":
        break;
      default:
        break;
    }
    operanden = [];
  }
  nieuweRegel();
  return regels.join("\n");
}

const LIGATUREN: Record<string, string> = { ﬀ: "ff", ﬁ: "fi", ﬂ: "fl", ﬃ: "ffi", ﬄ: "ffl" };

function netjes(tekst: string): string {
  return tekst
    .replace(/[ﬀ-ﬄ]/g, (l) => LIGATUREN[l] ?? l)
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((r) => r.replace(/[ \t]+/g, " ").trim())
    .filter((r, i, alle) => r || (i > 0 && alle[i - 1]))
    .join("\n")
    .trim();
}

function verwijzingen(tekst: string): number[] {
  return [...tekst.matchAll(/(\d+)\s+\d+\s+R\b/g)].map((m) => Number(m[1]));
}

/** Pagina's in volgorde via de paginaboom; leeg als die niet te volgen is. */
function paginasInVolgorde(objecten: Map<number, PdfObject>): PdfObject[] {
  const catalogus = [...objecten.values()].find((o) => /\/Type\s*\/Catalog\b/.test(o.dict));
  const wortel = catalogus && /\/Pages\s+(\d+)\s+\d+\s+R/.exec(catalogus.dict);
  if (!wortel) return [];
  const uit: PdfObject[] = [];
  const gezien = new Set<number>();
  const loop = (nr: number) => {
    if (gezien.has(nr) || uit.length > 2000) return;
    gezien.add(nr);
    const o = objecten.get(nr);
    if (!o) return;
    if (/\/Type\s*\/Pages\b/.test(o.dict)) {
      const kids = /\/Kids\s*\[([^\]]*)\]/.exec(o.dict);
      for (const k of verwijzingen(kids?.[1] ?? "")) loop(k);
    } else if (/\/Type\s*\/Page\b/.test(o.dict)) uit.push(o);
  };
  loop(Number(wortel[1]));
  return uit;
}

/** Lettertypenamen (/F1) naar hun ToUnicode-tabel, over alle bronnen heen. */
function lettertypes(objecten: Map<number, PdfObject>): Map<string, CMap | undefined> {
  const tabellen = new Map<number, CMap>();
  const tabelVan = (fontNr: number): CMap | undefined => {
    const font = objecten.get(fontNr);
    const ref = font && /\/ToUnicode\s+(\d+)\s+\d+\s+R/.exec(font.dict);
    if (!ref) return undefined;
    const nr = Number(ref[1]);
    if (!tabellen.has(nr)) {
      const stroom = objecten.get(nr)?.stroom;
      if (!stroom) return undefined;
      tabellen.set(nr, leesCMap(alsBinaireTekst(stroom)));
    }
    return tabellen.get(nr);
  };
  const namen = new Map<string, CMap | undefined>();
  const leesFontDict = (inhoud: string) => {
    for (const p of inhoud.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
      if (!namen.has(p[1]!) || !namen.get(p[1]!)) namen.set(p[1]!, tabelVan(Number(p[2])));
    }
  };
  for (const o of objecten.values()) {
    const direct = /\/Font\s*<<([\s\S]*?)>>/.exec(o.dict);
    if (direct) leesFontDict(direct[1] ?? "");
    const indirect = /\/Font\s+(\d+)\s+\d+\s+R/.exec(o.dict);
    if (indirect) leesFontDict(objecten.get(Number(indirect[1]))?.dict ?? "");
  }
  return namen;
}

function lijktInhoud(tekst: string): boolean {
  return /\bBT\b/.test(tekst) && /T[jJ]\b|'/.test(tekst) && !/begincmap/.test(tekst);
}

/** Hoofdfunctie: bytes van een PDF → tekst (of een eerlijke reden waarom niet). */
export async function leesPdfTekst(bytes: Uint8Array): Promise<PdfUitkomst> {
  const bin = alsBinaireTekst(bytes);
  if (!bin.slice(0, 1024).includes("%PDF-"))
    return { ok: false, reden: "geen-pdf", afbeeldingen: 0 };
  if (/\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(bin)) {
    return { ok: false, reden: "versleuteld", afbeeldingen: 0 };
  }
  if (!kanUitpakken() && /FlateDecode/.test(bin)) {
    return { ok: false, reden: "uitpakken-niet-beschikbaar", afbeeldingen: 0 };
  }
  let objecten: Map<number, PdfObject>;
  let afbeeldingen = 0;
  try {
    ({ objecten, afbeeldingen } = await leesObjecten(bin));
  } catch {
    return { ok: false, reden: "stuk", afbeeldingen: 0 };
  }
  if (!objecten.size) return { ok: false, reden: "stuk", afbeeldingen };
  const fonts = lettertypes(objecten);

  const paginas = paginasInVolgorde(objecten);
  const stukken: string[] = [];
  const gebruikt = new Set<number>();
  for (const p of paginas) {
    const inhoud = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(p.dict);
    const delen = verwijzingen(inhoud?.[1] ?? "")
      .map((nr) => {
        gebruikt.add(nr);
        const s = objecten.get(nr)?.stroom;
        return s ? alsBinaireTekst(s) : "";
      })
      .join("\n");
    if (delen) stukken.push(tekstUitInhoud(delen, fonts));
  }
  if (!stukken.some((s) => s.trim())) {
    // Terugval: elke stroom die op een inhoudsstroom lijkt, in volgorde van objectnummer.
    const nummers = [...objecten.keys()].sort((a, b) => a - b);
    for (const nr of nummers) {
      const s = objecten.get(nr)?.stroom;
      if (!s || gebruikt.has(nr)) continue;
      const t = alsBinaireTekst(s);
      if (lijktInhoud(t)) stukken.push(tekstUitInhoud(t, fonts));
    }
  }
  const tekst = netjes(stukken.join("\n"));
  if (tekst.replace(/\s/g, "").length < 3) return { ok: false, reden: "geen-tekst", afbeeldingen };
  return { ok: true, tekst, paginas: Math.max(1, paginas.length) };
}
