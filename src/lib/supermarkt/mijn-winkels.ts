/**
 * M9-D (D-04, D-05) — Jouw winkels: voorkeurswinkel, en wat je zelf invulde over levering en
 * minimumbedrag. Op je account in `stores` (voorstel 0029, herzien uit 0001: dezelfde tabel,
 * geen tweede systeem) of, zolang die tabel niet bestaat, op dit toestel.
 * Afdelingsvolgorde per winkel (BUG-087) staat in dezelfde rij (`categorie_volgorde`).
 */
import { normaliseerVolgorde } from "@/lib/winkelvolgorde";
import type { CategorieId } from "@/lib/categorie";
import { winkelVanNaam } from "./winkels";

export type MijnWinkel = {
  id: string;
  /** Keten-id uit winkels.ts, of null voor een vrije winkel ("de bakker op de hoek"). */
  keten: string | null;
  naam: string;
  voorkeur: boolean;
  leveringCent: number | null;
  minimumCent: number | null;
  categorieVolgorde: CategorieId[];
  /** Gedeeld met je gezin (group_id), of alleen van jou. */
  gezin?: string | null;
};

const sleutel = (u: string) => `foodlo:mijn-winkels:${u}`;
export const WINKELS_GEWIJZIGD = "foodlo:mijn-winkels-gewijzigd";

function cent(x: unknown): number | null {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100000 ? n : null;
}

export function leesMijnWinkel(ruw: unknown): MijnWinkel | null {
  if (!ruw || typeof ruw !== "object") return null;
  const r = ruw as Record<string, unknown>;
  const naam = typeof r["naam"] === "string" ? r["naam"].trim().slice(0, 60) : "";
  if (!naam || typeof r["id"] !== "string") return null;
  const keten = typeof r["keten"] === "string" ? r["keten"] : (winkelVanNaam(naam)?.id ?? null);
  const volgorde = r["categorie_volgorde"] ?? r["categorieVolgorde"];
  return {
    id: r["id"],
    keten,
    naam,
    voorkeur: r["voorkeur"] === true,
    leveringCent: cent(r["levering_cent"] ?? r["leveringCent"]),
    minimumCent: cent(r["minimum_cent"] ?? r["minimumCent"]),
    categorieVolgorde:
      Array.isArray(volgorde) && volgorde.length ? normaliseerVolgorde(volgorde) : [],
    gezin: typeof r["group_id"] === "string" ? r["group_id"] : null,
  };
}

export function leesToestelWinkels(userId: string | null | undefined): MijnWinkel[] {
  if (!userId) return [];
  try {
    const r = JSON.parse(window.localStorage.getItem(sleutel(userId)) ?? "[]") as unknown;
    return (Array.isArray(r) ? r : []).map(leesMijnWinkel).filter((w): w is MijnWinkel => !!w);
  } catch {
    return [];
  }
}

export function schrijfToestelWinkels(userId: string, winkels: readonly MijnWinkel[]) {
  try {
    window.localStorage.setItem(sleutel(userId), JSON.stringify(winkels.slice(0, 20)));
  } catch {
    // opslag geblokkeerd
  }
  window.dispatchEvent(new Event(WINKELS_GEWIJZIGD));
}

/** Eén voorkeurswinkel tegelijk: zet `naam` als voorkeur, de rest niet. Nieuwe winkel = toevoegen. */
export function metVoorkeur(
  winkels: readonly MijnWinkel[],
  naam: string,
  nieuwId: () => string = () => crypto.randomUUID(),
): MijnWinkel[] {
  const bestaat = winkels.some((w) => w.naam.toLowerCase() === naam.toLowerCase());
  const basis = bestaat
    ? winkels
    : [
        ...winkels,
        {
          id: nieuwId(),
          keten: winkelVanNaam(naam)?.id ?? null,
          naam,
          voorkeur: false,
          leveringCent: null,
          minimumCent: null,
          categorieVolgorde: [],
        },
      ];
  return basis.map((w) => ({ ...w, voorkeur: w.naam.toLowerCase() === naam.toLowerCase() }));
}

export function voorkeurswinkel(winkels: readonly MijnWinkel[]): MijnWinkel | null {
  return winkels.find((w) => w.voorkeur) ?? null;
}

/** Naar de databankrij (voorstel 0029). */
export function naarRij(w: MijnWinkel, userId: string) {
  return {
    id: w.id,
    user_id: userId,
    naam: w.naam,
    keten: w.keten,
    voorkeur: w.voorkeur,
    levering_cent: w.leveringCent,
    minimum_cent: w.minimumCent,
    categorie_volgorde: w.categorieVolgorde,
  };
}
