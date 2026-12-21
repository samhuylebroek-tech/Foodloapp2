/**
 * M10-B (DEEL 6, B-01) — "Vind ik leuk" op openbare recepten (voorstel 0033, niet uitgevoerd).
 *
 * - Je zet en wist alleen je eigen like; niemand ziet WIE iets leuk vindt (ook de maker niet).
 * - De telling is een totaal van de databank (`recept_likes_telling`): '0', 'minder dan 5' of een
 *   getal. Geen telling (null) bij een recept dat niet openbaar is of een open melding heeft.
 * - Zonder de tabel (productie vóór 0033) toont de app niets: geen knop, geen telling.
 * - Likes veranderen niets aan allergie, dieet, veiligheid of rangschikking.
 */
import { db } from "@/lib/module-beschikbaar";

export const LIKES_MODULE = "recept_likes";

/** Telling uit de databank → tekst voor het scherm. Onbekend of verborgen → null (niets tonen). */
export function likesTekst(telling: string | null | undefined): string | null {
  if (telling == null) return null;
  const t = String(telling).trim();
  if (t === "0") return "Nog niemand vindt dit leuk";
  if (t === "minder dan 5") return "Minder dan 5 mensen vinden dit leuk";
  const n = Number(t);
  if (!Number.isInteger(n) || n < 5) return null; // onverwacht antwoord: liever niets dan iets fout
  return `${n.toLocaleString("nl-BE")} mensen vinden dit leuk`;
}

/**
 * Tekst na je eigen tik, zonder op de server te wachten. Een exact getal onder 5 tonen we nooit,
 * ook niet na je eigen like (anders zie je "1" en weet je dat jij de enige bent).
 */
export function naEigenTik(telling: string | null, nuLeuk: boolean): string | null {
  if (telling == null) return null;
  const n = Number(telling);
  if (telling === "0") return nuLeuk ? "minder dan 5" : "0";
  if (telling === "minder dan 5") return "minder dan 5";
  if (!Number.isInteger(n)) return null;
  const nieuw = n + (nuLeuk ? 1 : -1);
  return nieuw < 5 ? "minder dan 5" : String(nieuw);
}

export async function haalLikeStand(
  recipeId: string,
  userId: string,
): Promise<{ leuk: boolean; telling: string | null }> {
  const [eigen, telling] = await Promise.all([
    db.from(LIKES_MODULE).select("id").eq("recipe_id", recipeId).eq("user_id", userId).limit(1),
    db.rpc("recept_likes_telling", { p_recipe: recipeId }),
  ]);
  if (eigen.error) throw eigen.error;
  return {
    leuk: !!eigen.data?.length,
    telling: telling.error ? null : ((telling.data as string | null) ?? null),
  };
}

export async function zetLike(recipeId: string, userId: string, leuk: boolean): Promise<void> {
  if (leuk) {
    const { error } = await db.from(LIKES_MODULE).insert({ recipe_id: recipeId, user_id: userId });
    // Al leuk (dubbel): geen fout voor de gebruiker.
    if (error && error.code !== "23505") throw error;
    return;
  }
  const { error } = await db
    .from(LIKES_MODULE)
    .delete()
    .eq("recipe_id", recipeId)
    .eq("user_id", userId);
  if (error) throw error;
}
