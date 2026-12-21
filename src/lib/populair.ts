/**
 * M10-D (DEEL 3B/6): "Populair" op Ontdek — recepten die veel mensen leuk vinden.
 *
 * - Bron: databankfunctie `populaire_recepten` (voorstel 0035, niet uitgevoerd). Die geeft alleen
 *   openbare, goedgekeurde recepten zonder open melding met minstens 5 likes, en nooit WIE.
 * - Bestaat de functie (of de likes-tabel) niet, dan toont Ontdek de rij niet (geen fout).
 * - Daarna een harde filter op allergie en dieet op dit toestel (veiligheid.ts), zoals elk ander
 *   voorstel. Zonder ingrediënten kan dat niet gecontroleerd worden: dan valt het recept af.
 * - Likes bepalen alleen deze aparte rij; sponsoring speelt hier nooit mee.
 */
import type { Dieet } from "@/lib/kennismaking";
import { likesTekst } from "@/lib/likes";
import type { ReceptKaart } from "@/lib/makers-db";
import { db } from "@/lib/module-beschikbaar";
import { isOntbrekendeTabel } from "@/lib/ontbrekende-tabel";
import { isOntbrekendeFunctie } from "@/lib/privacy/sessies";
import { magVoorstellen } from "@/lib/veiligheid";

export type PopulairItem = {
  recept: ReceptKaart;
  ingredienten: string[];
  /** Totaal als tekst ("12"); nooit onder 5. */
  telling: string;
};

export type PopulairStand = { beschikbaar: false } | { beschikbaar: true; items: PopulairItem[] };

const VELDEN =
  "id, user_id, title, image_url, category, tags, prep_minutes, cook_minutes, recipe_ingredients(name)";

export async function haalPopulair(limiet = 12): Promise<PopulairStand> {
  const { data, error } = await db.rpc("populaire_recepten", { p_limiet: limiet });
  if (error) {
    if (isOntbrekendeFunctie(error) || isOntbrekendeTabel(error)) return { beschikbaar: false };
    throw error;
  }
  const rijen = (Array.isArray(data) ? data : []) as { recipe_id: string; telling: string }[];
  // Alleen geldige tellingen (vanaf 5); iets onverwachts tonen we liever niet.
  const geldig = rijen.filter((r) => likesTekst(r.telling) && Number(r.telling) >= 5);
  if (!geldig.length) return { beschikbaar: true, items: [] };
  const { data: recepten, error: e2 } = await db
    .from("recipes")
    .select(VELDEN)
    .in(
      "id",
      geldig.map((r) => r.recipe_id),
    )
    .is("deleted_at", null);
  if (e2) throw e2;
  const perId = new Map(
    ((recepten ?? []) as (ReceptKaart & { recipe_ingredients?: { name: string }[] | null })[]).map(
      (r) => [r.id, r] as const,
    ),
  );
  // Volgorde van de databank (meeste likes eerst); een recept dat je niet mag lezen (bv. exclusief)
  // valt gewoon weg.
  const items = geldig.flatMap((g) => {
    const r = perId.get(g.recipe_id);
    if (!r) return [];
    const { recipe_ingredients, ...recept } = r;
    return [
      {
        recept,
        ingredienten: (recipe_ingredients ?? []).map((i) => i.name).filter(Boolean),
        telling: String(g.telling),
      },
    ];
  });
  return { beschikbaar: true, items };
}

/**
 * Harde filter: alleen wat past bij je allergieën en dieet (zelfde regel als Vandaag en Week).
 * `verborgen` = hoeveel populaire recepten daardoor wegvielen (zonder te zeggen welke).
 */
export function veiligPopulair(
  items: readonly PopulairItem[],
  wie: { allergieen?: readonly string[] | undefined; dieet?: Dieet | null | undefined },
): { getoond: PopulairItem[]; verborgen: number } {
  const getoond = items.filter((i) =>
    magVoorstellen(
      { title: i.recept.title, tags: i.recept.tags ?? [], ingredienten: i.ingredienten },
      wie,
    ),
  );
  return { getoond, verborgen: items.length - getoond.length };
}

/** Uitleg als er populaire recepten wegvielen door allergie of eetwijze (zonder te zeggen welke). */
export function verborgenTekst(verborgen: number, getoond: number): string | null {
  if (verborgen <= 0) return null;
  if (!getoond)
    return "De populaire recepten passen nu niet bij je allergieën of eetwijze. Daarom tonen we ze niet.";
  return verborgen === 1
    ? "Eén populair recept tonen we niet: het past niet bij je allergieën of eetwijze."
    : `${verborgen} populaire recepten tonen we niet: ze passen niet bij je allergieën of eetwijze.`;
}
