/**
 * M4 — Meerdere foto's van één recept.
 * - Tekst lezen OP HET TOESTEL met `TextDetector` (Shape Detection API) als de browser die heeft:
 *   gratis, zonder AI, zonder upload. Anders: eerlijk "niet beschikbaar" en de slimme hulp (AI).
 * - Volgorde aanpassen en verkleinen vóór de AI (minder kost en minder data).
 */

export const MAX_FOTOS = 4;

/**
 * A-057 (M6): wat "foto's lezen met de slimme hulp" kost, vooraf in gewone taal. Per foto één
 * keer "foto lezen" (`kostPerFoto` credits). `null` als het niets kost (gratis of testmodus).
 */
export function fotoLeesKost(
  kostPerFoto: number,
  aantal: number,
  saldo: number | null,
): { totaal: number; tekst: string; genoeg: boolean } | null {
  const n = Math.max(1, Math.min(MAX_FOTOS, Math.floor(aantal)));
  if (!(kostPerFoto > 0)) return null;
  const totaal = kostPerFoto * n;
  const credits = (x: number) => `${x} ${x === 1 ? "credit" : "credits"}`;
  const basis =
    n === 1
      ? `Kost ${credits(totaal)}.`
      : `Kost ${credits(totaal)}: ${credits(kostPerFoto)} per foto, ${n} foto's.`;
  const genoeg = saldo === null || saldo >= totaal;
  const rest =
    saldo === null
      ? ""
      : genoeg
        ? ` Je hebt er nog ${saldo}.`
        : ` Je hebt er nog ${saldo}: haal een foto weg of lees op dit toestel.`;
  return { totaal, tekst: basis + rest, genoeg };
}

export type Detectie = {
  rawValue: string;
  boundingBox?: { x: number; y: number; width?: number; height?: number } | null;
};

type TextDetectorKlasse = new () => { detect: (bron: ImageBitmapSource) => Promise<Detectie[]> };

export function textDetectorKlasse(
  w: unknown = typeof window === "undefined" ? undefined : window,
): TextDetectorKlasse | null {
  if (!w || typeof w !== "object") return null;
  const k = (w as Record<string, unknown>)["TextDetector"];
  return typeof k === "function" ? (k as TextDetectorKlasse) : null;
}

export const OCR_NIET_BESCHIKBAAR =
  "Tekstherkenning op dit toestel is niet beschikbaar in deze browser. De slimme hulp kan de foto's wel lezen (kost credits).";

/**
 * Zet gevonden tekstblokken in leesvolgorde: van boven naar onder, en op dezelfde hoogte van
 * links naar rechts. Blokken op (bijna) dezelfde regel worden samengevoegd.
 */
export function tekstUitDetecties(detecties: readonly Detectie[]): string {
  const met = detecties
    .map((d) => ({
      tekst: d.rawValue.replace(/\s+/g, " ").trim(),
      x: d.boundingBox?.x ?? 0,
      y: d.boundingBox?.y ?? 0,
      h: d.boundingBox?.height ?? 0,
    }))
    .filter((d) => d.tekst);
  met.sort((a, b) => a.y - b.y || a.x - b.x);
  const regels: { y: number; h: number; delen: { x: number; tekst: string }[] }[] = [];
  for (const d of met) {
    const regel = regels[regels.length - 1];
    const marge = Math.max(4, Math.min(regel?.h ?? 0, d.h) * 0.5);
    if (regel && Math.abs(d.y - regel.y) <= marge) regel.delen.push({ x: d.x, tekst: d.tekst });
    else regels.push({ y: d.y, h: d.h, delen: [{ x: d.x, tekst: d.tekst }] });
  }
  return regels
    .map((r) =>
      r.delen
        .sort((a, b) => a.x - b.x)
        .map((d) => d.tekst)
        .join(" "),
    )
    .join("\n");
}

/** Leest de tekst van de foto's op het toestel. Null als de browser het niet kan. */
export async function leesFotosOpToestel(fotos: readonly Blob[]): Promise<string | null> {
  const Klasse = textDetectorKlasse();
  if (!Klasse || typeof createImageBitmap !== "function") return null;
  const detector = new Klasse();
  const paginas: string[] = [];
  for (const f of fotos) {
    const beeld = await createImageBitmap(f);
    try {
      paginas.push(tekstUitDetecties(await detector.detect(beeld)));
    } finally {
      beeld.close?.();
    }
  }
  return paginas.filter(Boolean).join("\n");
}

/** Verschuift één foto in de lijst (zelfde idee als de volgorde van stappen). */
export function verschuif<T>(lijst: readonly T[], index: number, richting: -1 | 1): T[] {
  const doel = index + richting;
  if (doel < 0 || doel >= lijst.length) return [...lijst];
  const kopie = [...lijst];
  [kopie[index], kopie[doel]] = [kopie[doel]!, kopie[index]!];
  return kopie;
}

/** Verkleint een foto tot hoogstens `max` pixels (lange zijde) als JPEG; bij een fout het origineel. */
export async function verkleinVoorAi(bestand: File, max = 1600): Promise<Blob> {
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return bestand;
    const beeld = await createImageBitmap(bestand);
    const schaal = Math.min(1, max / Math.max(beeld.width, beeld.height));
    if (schaal >= 1 && bestand.size < 1_500_000) {
      beeld.close?.();
      return bestand;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(beeld.width * schaal);
    canvas.height = Math.round(beeld.height * schaal);
    canvas.getContext("2d")?.drawImage(beeld, 0, 0, canvas.width, canvas.height);
    beeld.close?.();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
    return blob ?? bestand;
  } catch {
    return bestand;
  }
}

export function blobNaarDataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, fout) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = fout;
    r.readAsDataURL(blob);
  });
}
