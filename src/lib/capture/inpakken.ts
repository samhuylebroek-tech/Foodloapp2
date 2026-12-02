/**
 * M4 — Uitpakken zonder extra pakket: de browser (en Node 18+) kent `DecompressionStream`.
 * - "deflate": zlib-stromen zoals in PDF (FlateDecode).
 * - "deflate-raw": rauwe deflate zoals in zip/docx.
 */

export type InpakSoort = "deflate" | "deflate-raw";

export function kanUitpakken(): boolean {
  return typeof DecompressionStream === "function";
}

/** Pakt bytes uit; gooit een fout als de stroom stuk is of de browser het niet kan. */
export async function pakUit(bytes: Uint8Array, soort: InpakSoort): Promise<Uint8Array> {
  if (!kanUitpakken()) throw new Error("uitpakken-niet-beschikbaar");
  const stroom = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream(soort));
  return new Uint8Array(await new Response(stroom).arrayBuffer());
}

/** Bytes als "binaire tekst": één teken per byte, zodat posities gelijk blijven. */
export function alsBinaireTekst(bytes: Uint8Array): string {
  let uit = "";
  const stuk = 0x8000;
  for (let i = 0; i < bytes.length; i += stuk) {
    uit += String.fromCharCode(...bytes.subarray(i, i + stuk));
  }
  return uit;
}

/** Omgekeerd: binaire tekst terug naar bytes (alleen de laagste 8 bits). */
export function naarBytes(tekst: string): Uint8Array {
  const uit = new Uint8Array(tekst.length);
  for (let i = 0; i < tekst.length; i++) uit[i] = tekst.charCodeAt(i) & 0xff;
  return uit;
}
