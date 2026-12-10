/**
 * M9 E-01 — statistieken voor de maker zelf. Alleen totalen, nooit wie. Elk aantal onder 5 wordt
 * "minder dan 5" (ook als de databank het exacte getal zou geven, zoals de oudere functie uit
 * voorstel 0008): zo is niemand te herkennen aan een klein aantal. Wat niet gemeten wordt, blijft
 * leeg en wordt zo genoemd; er komt nooit een verzonnen cijfer.
 */

export const KLEIN_AANTAL = 5;
export const MINDER_DAN_5 = "minder dan 5";

export type Cijfer =
  { soort: "getal"; n: number } | { soort: "weinig" } | { soort: "niet-gemeten" };

export function leesCijfer(x: unknown): Cijfer {
  if (typeof x === "number" && Number.isFinite(x) && x >= 0) {
    return x < KLEIN_AANTAL ? { soort: "weinig" } : { soort: "getal", n: Math.floor(x) };
  }
  if (typeof x === "string" && x.trim().toLowerCase() === MINDER_DAN_5) return { soort: "weinig" };
  return { soort: "niet-gemeten" };
}

export function toonCijfer(c: Cijfer): string {
  if (c.soort === "getal") return c.n.toLocaleString("nl-BE");
  if (c.soort === "weinig") return MINDER_DAN_5;
  return "nog niet gemeten";
}

export type MakerStatSleutel = "weergaven" | "bewaard" | "gekookt" | "gepland" | "volgers";

export const STAT_LABELS: Record<MakerStatSleutel, string> = {
  weergaven: "Keer bekeken",
  bewaard: "Keer bewaard",
  gekookt: "Keer gekookt",
  gepland: "Keer ingepland",
  volgers: "Volgers",
};

const VOLGORDE: MakerStatSleutel[] = ["volgers", "weergaven", "bewaard", "gepland", "gekookt"];

/** De tegels in vaste volgorde, met wat (nog) niet gemeten wordt apart. */
export function makerStatistiek(extern: Record<string, unknown> | null): {
  tegels: { sleutel: MakerStatSleutel; label: string; cijfer: Cijfer }[];
  nietGemeten: string[];
} {
  const tegels = VOLGORDE.map((sleutel) => ({
    sleutel,
    label: STAT_LABELS[sleutel],
    cijfer: leesCijfer(extern?.[sleutel]),
  }));
  return {
    tegels: tegels.filter((t) => t.cijfer.soort !== "niet-gemeten"),
    nietGemeten: tegels.filter((t) => t.cijfer.soort === "niet-gemeten").map((t) => t.label),
  };
}
