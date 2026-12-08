/**
 * M9-D (D-08) — Mandjegeschiedenis.
 *
 * Een mandje staat op je account in `winkel_mandjes` (voorstel 0024) als die tabel bestaat;
 * anders op dit toestel (laatste 10). Of je het mandje daarna meenam naar een winkel
 * ("overgedragen"), staat op dit toestel: die tabel kent geen status (een echte status vraagt
 * een nieuw voorstel samen met een winkelpartner). "Besteld" bestaat niet in Foodlo: dat kan
 * alleen met een echte bevestiging van de winkel, en die is er nu nooit.
 */
import type { MandjeStatus } from "./overdracht";

export type MandjeRegelOpslag = {
  lijst: string;
  product: string;
  merk?: string | null;
  inhoud?: string;
  aantal: number;
  prijs_cent: number | null;
};

export type BewaardMandje = {
  id: string;
  referentie: string;
  created_at: string;
  regels: MandjeRegelOpslag[];
  totaal_cent: number;
  zonder_prijs: number;
  niet_gevonden: string[];
  list_id?: string | null;
};

export type Overdracht = { status: MandjeStatus; winkel: string | null; op: string };

export const MAX_TOESTEL_MANDJES = 10;
const mandjesSleutel = (u: string) => `foodlo:mandjes:${u}`;
const overdrachtSleutel = (u: string) => `foodlo:mandje-overdracht:${u}`;

function leesJson<T>(sleutel: string, terug: T): T {
  try {
    const w = window.localStorage.getItem(sleutel);
    return w ? (JSON.parse(w) as T) : terug;
  } catch {
    return terug;
  }
}

function schrijfJson(sleutel: string, waarde: unknown) {
  try {
    window.localStorage.setItem(sleutel, JSON.stringify(waarde));
  } catch {
    // opslag vol of geblokkeerd
  }
}

/** Ruwe rij (databank of toestel) → geldig mandje, of null. */
export function leesMandje(ruw: unknown): BewaardMandje | null {
  if (!ruw || typeof ruw !== "object") return null;
  const r = ruw as Record<string, unknown>;
  if (typeof r["id"] !== "string" || typeof r["referentie"] !== "string") return null;
  const regels = Array.isArray(r["regels"]) ? (r["regels"] as MandjeRegelOpslag[]) : [];
  return {
    id: r["id"],
    referentie: r["referentie"],
    created_at: typeof r["created_at"] === "string" ? r["created_at"] : new Date(0).toISOString(),
    regels: regels.filter((x) => x && typeof x.product === "string"),
    totaal_cent: Number(r["totaal_cent"]) || 0,
    zonder_prijs: Number(r["zonder_prijs"]) || 0,
    niet_gevonden: Array.isArray(r["niet_gevonden"])
      ? (r["niet_gevonden"] as unknown[]).filter((x): x is string => typeof x === "string")
      : [],
    list_id: typeof r["list_id"] === "string" ? r["list_id"] : null,
  };
}

export function leesToestelMandjes(userId: string): BewaardMandje[] {
  const ruw = leesJson<unknown[]>(mandjesSleutel(userId), []);
  return (Array.isArray(ruw) ? ruw : []).map(leesMandje).filter((m): m is BewaardMandje => !!m);
}

export function bewaarToestelMandje(userId: string, m: BewaardMandje) {
  const lijst = [m, ...leesToestelMandjes(userId).filter((x) => x.id !== m.id)].slice(
    0,
    MAX_TOESTEL_MANDJES,
  );
  schrijfJson(mandjesSleutel(userId), lijst);
}

export function leesOverdrachten(userId: string): Record<string, Overdracht> {
  const r = leesJson<Record<string, Overdracht>>(overdrachtSleutel(userId), {});
  return r && typeof r === "object" ? r : {};
}

export function zetOverdracht(userId: string, mandjeId: string, winkel: string | null) {
  const alle = leesOverdrachten(userId);
  alle[mandjeId] = { status: "overgedragen", winkel, op: new Date().toISOString() };
  // Alleen de laatste 30 onthouden.
  const recent = Object.entries(alle)
    .sort((a, b) => b[1].op.localeCompare(a[1].op))
    .slice(0, 30);
  schrijfJson(overdrachtSleutel(userId), Object.fromEntries(recent));
}

export function statusVan(
  mandjeId: string,
  overdrachten: Record<string, Overdracht>,
): { status: MandjeStatus; winkel: string | null } {
  const o = overdrachten[mandjeId];
  return o ? { status: o.status, winkel: o.winkel } : { status: "testmandje", winkel: null };
}
