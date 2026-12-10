/**
 * M9-D (D-09) — Eigen prijzen: "Wat kostte dit?" bewaard met datum en winkel.
 *
 * Opslag: op je account in `prijs_waarnemingen` (voorstel 0030; je gezin leest mee, nooit
 * publiek) of, zolang die tabel niet bestaat, op dit toestel ("op dit toestel, wacht op
 * activatie"). Label: "Jouw prijs van <datum>"; ouder dan 60 dagen → "Oudere prijs".
 * Een eigen prijs vervangt nooit stil iets: de app toont altijd het label.
 */
import type { Prijs, PrijsBron } from "@/lib/budget";
import { naarBasis, stukgewicht } from "@/lib/ingredient/eenheden";
import { canoniekeNaam } from "@/lib/product-herkenning";
import { lokaleDatum } from "@/lib/tijd";
import { waarneming, type PrijsHerkomst } from "./herkomst";

export type EigenPrijs = {
  id: string;
  /** Productnaam zoals ingevuld ("halfvolle melk"). */
  product: string;
  /** Vergelijkingssleutel (canonieke naam). */
  sleutel: string;
  /** Winkel (keten-id uit winkels.ts of vrije naam), of null. */
  winkel: string | null;
  prijs_cent: number;
  /** Voor hoeveel? (1 l, 500 g, 6 stuks). Null = per stuk/verpakking. */
  hoeveelheid: number | null;
  eenheid: string;
  /** YYYY-MM-DD */
  waargenomen_op: string;
  /** Van wie (gezin leest mee). */
  user_id?: string | null;
};

export const MAX_TOESTEL_PRIJZEN = 300;

export function nieuweEigenPrijs(
  invoer: {
    product: string;
    winkel?: string | null | undefined;
    prijs_cent: number;
    hoeveelheid?: number | null | undefined;
    eenheid?: string | null | undefined;
    waargenomen_op?: string | undefined;
  },
  id: string = crypto.randomUUID(),
): EigenPrijs | null {
  const product = invoer.product.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!product) return null;
  if (!Number.isInteger(invoer.prijs_cent) || invoer.prijs_cent <= 0 || invoer.prijs_cent > 100000)
    return null;
  const q = invoer.hoeveelheid ?? null;
  if (q !== null && (!(q > 0) || q >= 100000)) return null;
  const datum = invoer.waargenomen_op ?? lokaleDatum();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return null;
  return {
    id,
    product,
    sleutel: canoniekeNaam(product) || product.toLowerCase(),
    winkel: (invoer.winkel ?? "").trim().slice(0, 40) || null,
    prijs_cent: invoer.prijs_cent,
    hoeveelheid: q,
    eenheid: (invoer.eenheid ?? "").trim().slice(0, 20),
    waargenomen_op: datum,
  };
}

/** Prijs (per kg/l of per stuk) uit een eigen prijs, voor de kostenbron. */
export function prijsVanEigen(p: EigenPrijs): Prijs | null {
  const euro = p.prijs_cent / 100;
  const m = naarBasis(p.hoeveelheid ?? 1, p.eenheid);
  if (!m || m.waarde <= 0) return null;
  // Gekend stukgewicht (ui, citroen …): zo past een kiloprijs ook op "3 uien" en omgekeerd.
  const g = stukgewicht(p.product);
  const kgPerStuk = g ? { kgPerStuk: g / 1000 } : {};
  if (m.familie === "g" || m.familie === "ml")
    return { perKg: euro / (m.waarde / 1000), ...kgPerStuk };
  if (m.familie === "stuk") return { perStuk: euro / m.waarde, ...kgPerStuk };
  return null;
}

/** Meest recente eigen prijs voor dit ingrediënt (en deze winkel, als gegeven). */
export function besteEigenPrijs(
  prijzen: readonly EigenPrijs[],
  ingredient: string,
  winkel?: string | null,
): EigenPrijs | null {
  const s = canoniekeNaam(ingredient) || ingredient.toLowerCase();
  let beste: EigenPrijs | null = null;
  for (const p of prijzen) {
    if (p.sleutel !== s) continue;
    if (winkel && (p.winkel ?? "").toLowerCase() !== winkel.toLowerCase()) continue;
    if (!prijsVanEigen(p)) continue;
    if (!beste || p.waargenomen_op > beste.waargenomen_op) beste = p;
  }
  return beste;
}

/** Kostenbron uit eigen prijzen (optioneel alleen één winkel). */
export function eigenBron(
  prijzen: readonly EigenPrijs[],
  opties: { winkel?: string | null; winkelNaam?: string | null; nu?: Date } = {},
): PrijsBron {
  return {
    naam: opties.winkelNaam ? `Jouw prijzen bij ${opties.winkelNaam}` : "Jouw prijzen",
    soort: "echt",
    prijsVoor(ingredient: string) {
      const p = besteEigenPrijs(prijzen, ingredient, opties.winkel);
      return p ? prijsVanEigen(p) : null;
    },
    herkomstVoor(ingredient: string): PrijsHerkomst | null {
      const p = besteEigenPrijs(prijzen, ingredient, opties.winkel);
      if (!p) return null;
      return waarneming(
        { bron: "eigen", tijdstip: p.waargenomen_op, winkel: opties.winkelNaam ?? p.winkel },
        opties.nu,
      );
    },
  };
}

// ---------- toestel ----------
const sleutel = (u: string) => `foodlo:eigen-prijzen:${u}`;
export const EIGEN_PRIJZEN_GEWIJZIGD = "foodlo:eigen-prijzen-gewijzigd";

export function leesEigenPrijs(ruw: unknown): EigenPrijs | null {
  if (!ruw || typeof ruw !== "object") return null;
  const r = ruw as Record<string, unknown>;
  const p = nieuweEigenPrijs(
    {
      product: typeof r["product"] === "string" ? r["product"] : "",
      winkel: typeof r["winkel"] === "string" ? r["winkel"] : null,
      prijs_cent: Number(r["prijs_cent"]),
      hoeveelheid: r["hoeveelheid"] == null ? null : Number(r["hoeveelheid"]),
      eenheid: typeof r["eenheid"] === "string" ? r["eenheid"] : "",
      waargenomen_op:
        typeof r["waargenomen_op"] === "string" ? r["waargenomen_op"].slice(0, 10) : undefined,
    },
    typeof r["id"] === "string" ? r["id"] : undefined,
  );
  if (!p) return null;
  return { ...p, user_id: typeof r["user_id"] === "string" ? r["user_id"] : null };
}

export function leesToestelPrijzen(userId: string | null | undefined): EigenPrijs[] {
  if (!userId) return [];
  try {
    const r = JSON.parse(window.localStorage.getItem(sleutel(userId)) ?? "[]") as unknown;
    return (Array.isArray(r) ? r : []).map(leesEigenPrijs).filter((p): p is EigenPrijs => !!p);
  } catch {
    return [];
  }
}

export function schrijfToestelPrijzen(userId: string, prijzen: readonly EigenPrijs[]) {
  try {
    window.localStorage.setItem(
      sleutel(userId),
      JSON.stringify(
        [...prijzen]
          .sort((a, b) => b.waargenomen_op.localeCompare(a.waargenomen_op))
          .slice(0, MAX_TOESTEL_PRIJZEN),
      ),
    );
  } catch {
    // opslag vol of geblokkeerd
  }
  window.dispatchEvent(new Event(EIGEN_PRIJZEN_GEWIJZIGD));
}

/** "2,49" of "€ 2,49" → 249 cent; null als het geen geldig bedrag is. */
export function leesPrijsCent(tekst: string): number | null {
  const schoon = tekst.replace(/[€\s]/g, "").replace(",", ".");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(schoon)) return null;
  const n = Math.round(Number(schoon) * 100);
  return n > 0 && n <= 100000 ? n : null;
}
