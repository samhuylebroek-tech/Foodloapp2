/**
 * M9-D — "Werkelijk uitgegeven" per week: alleen wat jij invult (kassabon), nooit verzonnen.
 * Op dit toestel tot voorstel 0030 actief is (dan op je account in `budget_weken.werkelijk`).
 */
import { lokaleDatum } from "@/lib/tijd";

const sleutel = (u: string) => `foodlo:werkelijk-uitgegeven:${u}`;
export const WERKELIJK_GEWIJZIGD = "foodlo:werkelijk-gewijzigd";

/** Maandag van de week van `d` (YYYY-MM-DD, lokale tijd). */
export function maandagVan(d: Date = new Date()): string {
  const m = new Date(d);
  m.setHours(12, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return lokaleDatum(m);
}

/** De 7 dagen vanaf maandag. */
export function dagenVanWeek(maandag: string): string[] {
  const start = new Date(`${maandag}T12:00:00`);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return lokaleDatum(d);
  });
}

export function leesWerkelijk(userId: string | null | undefined): Record<string, number> {
  if (!userId) return {};
  try {
    const r = JSON.parse(window.localStorage.getItem(sleutel(userId)) ?? "{}") as unknown;
    if (!r || typeof r !== "object") return {};
    return Object.fromEntries(
      Object.entries(r as Record<string, unknown>).filter(
        ([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === "number" && v >= 0 && v <= 100000,
      ),
    ) as Record<string, number>;
  } catch {
    return {};
  }
}

export function zetWerkelijk(userId: string, week: string, bedrag: number | null) {
  const alle = leesWerkelijk(userId);
  if (bedrag === null) delete alle[week];
  else alle[week] = Math.round(bedrag * 100) / 100;
  // Alleen de laatste 26 weken.
  const recent = Object.entries(alle)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 26);
  try {
    window.localStorage.setItem(sleutel(userId), JSON.stringify(Object.fromEntries(recent)));
  } catch {
    // opslag geblokkeerd
  }
  window.dispatchEvent(new Event(WERKELIJK_GEWIJZIGD));
}
