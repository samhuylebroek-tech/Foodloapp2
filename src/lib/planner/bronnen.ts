/**
 * A-001 — kandidaten voor de planner uit drie bronnen:
 *   1. je eigen kookboek (en dat van je gezin): `useKandidaten` in usePlannerGegevens;
 *   2. de Foodlo-startcatalogus (statisch, `startcatalogus.ts`);
 *   3. openbare, niet-exclusieve recepten van makers die je volgt (na migratie 0008).
 *
 * Een recept dat je al in je kookboek hebt (zelfde titel), komt niet nog eens uit een andere bron.
 * Pure functies: geen netwerk, makkelijk te testen.
 */
import { moeilijkheidVan } from "@/lib/planner/apparatuur";
import type { KandidaatBron, PlanKandidaat } from "@/lib/planner/engine";
import type { StartRecept } from "@/lib/startcatalogus";
import { normaliseerTekst } from "@/lib/zoeken";

export type BronRecept = {
  id: string;
  title: string;
  category: string | null;
  tags: readonly string[] | null;
  servings: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  difficulty: string | null;
  instructions: readonly string[] | null;
  ingredienten: readonly { name: string; quantity: number | null; unit: string }[];
};

export type MakerRecept = BronRecept & { maker: string; handle?: string | null };

export function naarKandidaat(r: BronRecept, bron: KandidaatBron): PlanKandidaat {
  const minuten = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0);
  return {
    id: r.id,
    title: r.title,
    minuten,
    category: r.category ?? null,
    tags: [...(r.tags ?? [])],
    ingredienten: r.ingredienten.map((i) => i.name),
    regels: r.ingredienten.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })),
    servings: r.servings,
    vereist: [],
    moeilijkheid: moeilijkheidVan({
      difficulty: r.difficulty ?? "",
      stappen: [...(r.instructions ?? [])],
      minuten,
    }),
    bron,
  };
}

export function startNaarBron(r: StartRecept): BronRecept {
  return { ...r, ingredienten: r.ingredienten };
}

/** Minstens zoveel van de ingrediënten moet een hoeveelheid hebben (kost en porties). */
export const MIN_AANDEEL_HOEVEELHEID = 0.6;

/**
 * M6 — ideeën uit de tabel `inspiration_recipes` tellen als plannerbron, maar alleen als ze
 * ingrediënten mét hoeveelheden hebben: zonder ingrediëntenlijst kan Foodlo allergieën en dieet
 * niet controleren (zo'n idee komt er nooit in), zonder hoeveelheden klopt de kost en de lijst niet.
 */
export function bruikbaarIdee(r: BronRecept): boolean {
  const n = r.ingredienten.filter((i) => i.name.trim()).length;
  if (!n) return false;
  const met = r.ingredienten.filter((i) => i.name.trim() && i.quantity != null && i.quantity > 0);
  return met.length / n >= MIN_AANDEEL_HOEVEELHEID;
}

/**
 * Alle extra kandidaten (makers, ideeën uit Ontdek en de catalogus), zonder dubbels met je
 * kookboek of met elkaar. Makers komen eerst (bij gelijke titel wint de maker die je volgt), dan
 * de ideeën uit de tabel, dan de statische catalogus.
 */
export function aanvulKandidaten(o: {
  eigenTitels: Iterable<string>;
  catalogus: readonly BronRecept[];
  makers?: readonly MakerRecept[] | undefined;
  /** M6: ideeën uit `inspiration_recipes` (alleen bruikbare; zie `bruikbaarIdee`). */
  ideeen?: readonly BronRecept[] | undefined;
}): PlanKandidaat[] {
  const gezien = new Set([...o.eigenTitels].map((t) => normaliseerTekst(t)));
  const uit: PlanKandidaat[] = [];
  for (const m of o.makers ?? []) {
    const t = normaliseerTekst(m.title);
    if (gezien.has(t) || !m.ingredienten.length) continue;
    gezien.add(t);
    uit.push(naarKandidaat(m, { soort: "maker", maker: m.maker, handle: m.handle ?? undefined }));
  }
  for (const c of [...(o.ideeen ?? []).filter(bruikbaarIdee), ...o.catalogus]) {
    const t = normaliseerTekst(c.title);
    if (gezien.has(t)) continue;
    gezien.add(t);
    uit.push(naarKandidaat(c, { soort: "catalogus" }));
  }
  return uit;
}

/** Hoeveel gekozen gerechten komen niet uit je kookboek (voor de uitleg bij bewaren). */
export function telNieuw(keuzes: readonly { kandidaat: PlanKandidaat }[]): number {
  return keuzes.filter((k) => k.kandidaat.bron && k.kandidaat.bron.soort !== "eigen").length;
}
