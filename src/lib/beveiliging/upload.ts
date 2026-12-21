/**
 * M11 — Uploads van foto's: type op basis van de eerste bytes ("magic bytes"), niet op de naam
 * of het opgegeven type. SVG, HTML, PDF, scripts en al de rest worden geweigerd, ook als de
 * bestandsnaam ".jpg" zegt. Plus een maximale grootte vóór verwerking.
 *
 * EXIF/GPS: foto's worden op het toestel altijd opnieuw getekend (canvas) vóór ze bewaard worden
 * (src/lib/photos.ts → verkleinFoto); daarbij verdwijnen EXIF, GPS en andere metadata.
 * Uitzondering: GIF blijft origineel (animatie); GIF draagt geen EXIF/GPS.
 */

export type BeeldType = "jpeg" | "png" | "webp" | "gif" | "avif" | "heic";

export const MIME: Record<BeeldType, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heic: "image/heic",
};

/** Grootste foto die we vóór verkleinen aannemen (telefoonfoto's zijn zelden > 15 MB). */
export const MAX_FOTO_BYTES = 20 * 1024 * 1024;

const ascii = (b: Uint8Array, van: number, tot: number) =>
  String.fromCharCode(...Array.from(b.subarray(van, tot)));

/** Herkent het beeldtype uit de eerste bytes; null = geen (toegestane) foto. */
export function herkenBeeldType(b: Uint8Array): BeeldType | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && ascii(b, 1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a) return "png";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "webp";
  if (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a") return "gif";
  if (ascii(b, 4, 8) === "ftyp") {
    const merk = ascii(b, 8, 12);
    if (merk === "avif" || merk === "avis") return "avif";
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(merk))
      return "heic";
  }
  return null;
}

export class OngeldigeFotoFout extends Error {
  constructor(public readonly code: "GEEN_AFBEELDING" | "TE_GROOT") {
    super(code === "TE_GROOT" ? "Deze foto is te groot." : "Dit bestand is geen foto.");
    this.name = "OngeldigeFotoFout";
  }
}

/** Controleert een gekozen bestand: echte foto (bytes) en niet te groot. Geeft het type terug. */
export async function controleerFoto(bestand: Blob, max = MAX_FOTO_BYTES): Promise<BeeldType> {
  if (bestand.size > max) throw new OngeldigeFotoFout("TE_GROOT");
  const kop = new Uint8Array(await bestand.slice(0, 32).arrayBuffer());
  const type = herkenBeeldType(kop);
  if (!type) throw new OngeldigeFotoFout("GEEN_AFBEELDING");
  return type;
}

/** Klopt het opgegeven type (Content-Type) met de bytes? Voor foto's die de server ophaalt. */
export function typeKlopt(opgegeven: string, bytes: Uint8Array): BeeldType | null {
  const echt = herkenBeeldType(bytes);
  if (!echt) return null;
  const t = opgegeven.split(";")[0]!.trim().toLowerCase().replace("image/jpg", "image/jpeg");
  if (t === MIME[echt]) return echt;
  if (echt === "heic" && t === "image/heif") return echt;
  return null;
}
