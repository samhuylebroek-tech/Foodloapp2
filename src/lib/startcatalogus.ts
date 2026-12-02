/**
 * A-018 — De Foodlo-startcatalogus als inspiratierecepten (zelfde vorm als `inspiration_recipes`).
 *
 * Statisch in de app: werkt vandaag ook in productie, zonder migratie en zonder netwerk. Ontdek en
 * de planner tonen deze recepten naast wat er in de tabel `inspiration_recipes` staat; bij een
 * gelijke titel wint de tabel.
 *
 * Afgeleide labels (altijd in overeenstemming met de ingrediënten, nooit met de hand):
 * - "glutenvrij" / "notenvrij": de allergenenregel (`allergenen.ts`) vindt niets;
 * - "vegetarisch" ook bij "vegan";
 * - "snel": hooguit 20 minuten in totaal;
 * - "budget": hooguit € 2,50 per persoon volgens de Foodlo-richtprijzen (schatting);
 * - het seizoen en het moment ("ontbijt", "lunch") als label, zodat zoeken en de planner ze zien.
 */
import { allergenenIn } from "@/lib/allergenen";
import { bekendeKost, kostMaaltijd } from "@/lib/budget";
import type { InspiratieIngredient, InspiratieRecept } from "@/lib/inspiratie";
import { STARTCATALOGUS_BRON, type CatalogusBron, type Seizoen } from "./startcatalogus-data";

export const SNEL_MINUTEN = 20;
export const BUDGET_PER_PERSOON = 2.5;

/** Vaste id's: de volgorde in de bron verandert nooit (alleen achteraan toevoegen). */
export function startId(index: number): string {
  return `f00dca7a-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
}

const VOORVOEGSEL = "f00dca7a-0000-4000-8000-";
export function isStartcatalogus(id: string | null | undefined): boolean {
  return !!id && id.startsWith(VOORVOEGSEL);
}

export type StartRecept = InspiratieRecept & {
  slug: string;
  seizoen: readonly Seizoen[];
  moment: CatalogusBron["moment"];
  ingredienten: InspiratieIngredient[];
};

function afgeleideLabels(b: CatalogusBron): string[] {
  const namen = b.ingr.map(([n]) => n);
  const allergenen = new Set(
    allergenenIn([...namen, b.title], ["gluten", "noten", "pindas"]).map((t) => t.id),
  );
  const uit = new Set<string>(b.tags);
  if (uit.has("vegan")) uit.add("vegetarisch");
  if (!allergenen.has("gluten")) uit.add("glutenvrij");
  if (!allergenen.has("noten") && !allergenen.has("pindas")) uit.add("notenvrij");
  if (b.prep + b.cook <= SNEL_MINUTEN) uit.add("snel");
  const kost = bekendeKost(
    kostMaaltijd(
      b.ingr.map(([name, quantity, unit]) => ({ name, quantity, unit })),
      b.servings,
      b.servings,
    ),
  );
  if (kost !== null && kost / b.servings <= BUDGET_PER_PERSOON) uit.add("budget");
  for (const s of b.seizoen) uit.add(s);
  if (b.moment === "middag") uit.add("lunch");
  if (b.moment === "ontbijt") uit.add("ontbijt");
  return [...uit];
}

export const STARTCATALOGUS: readonly StartRecept[] = STARTCATALOGUS_BRON.map((b, i) => ({
  id: startId(i),
  slug: b.slug,
  title: b.title,
  description: b.description,
  image_url: null,
  servings: b.servings,
  prep_minutes: b.prep,
  cook_minutes: b.cook,
  difficulty: b.difficulty,
  category: b.category,
  tags: afgeleideLabels(b),
  instructions: [...b.stappen],
  seizoen: b.seizoen,
  moment: b.moment,
  ingredienten: b.ingr.map(([name, quantity, unit], position) => ({
    name,
    quantity,
    unit,
    position,
  })),
}));

const PER_ID = new Map(STARTCATALOGUS.map((r) => [r.id, r]));

export function startRecept(id: string): StartRecept | null {
  return PER_ID.get(id) ?? null;
}

/** Compacte kaartdata (zonder ingrediënten), zoals de tabel ze geeft. */
export function startKaart(r: StartRecept): InspiratieRecept {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    image_url: r.image_url,
    servings: r.servings,
    prep_minutes: r.prep_minutes,
    cook_minutes: r.cook_minutes,
    difficulty: r.difficulty,
    category: r.category,
    tags: r.tags,
    instructions: r.instructions,
  };
}
