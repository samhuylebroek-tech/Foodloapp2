/**
 * A-001 — databankkant van de planner-bronnen:
 * - recepten van makers die je volgt (openbaar, gepubliceerd, niet exclusief; na migratie 0008);
 * - een gekozen recept buiten je kookboek eerst bewaren in je kookboek (kopie), zodat lijst,
 *   kost, kookstand en feedback met een gewoon eigen recept werken. Met ongedaan maken.
 */
import { supabase } from "@/integrations/supabase/client";
import { voegToeAanMijnRecepten } from "@/lib/inspiratie";
import { MODERATIE_VOORAF } from "@/lib/makers";
import { db, isOntbrekendeTabel } from "@/lib/module-beschikbaar";
import { normaliseerTekst } from "@/lib/zoeken";
import type { PlanKandidaat } from "./engine";
import type { BronRecept, MakerRecept } from "./bronnen";

type Rij = Record<string, unknown>;

/**
 * Openbare recepten van gevolgde makers, met ingrediënten. Exclusieve recepten tellen niet mee
 * (die blijven bij de maker, ook in het weekmenu). Ontbreekt de module: een lege lijst.
 */
export async function haalMakerRecepten(userId: string): Promise<MakerRecept[]> {
  const volgt = await db.from("follows").select("creator_id").eq("follower_id", userId).limit(200);
  if (volgt.error) {
    if (isOntbrekendeTabel(volgt.error)) return [];
    throw volgt.error;
  }
  const ids = ((volgt.data ?? []) as Rij[]).map((r) => String(r["creator_id"]));
  if (!ids.length) return [];
  const [makers, pubs] = await Promise.all([
    db.from("creators").select("id, naam, handle").in("id", ids),
    (() => {
      let q = db
        .from("recipe_publicaties")
        .select("recipe_id, creator_id, exclusief")
        .in("creator_id", ids)
        .eq("zichtbaarheid", "openbaar")
        .eq("status", "gepubliceerd");
      if (MODERATIE_VOORAF) q = q.eq("moderatie", "goedgekeurd");
      return q.limit(300);
    })(),
  ]);
  if (makers.error || pubs.error) {
    const fout = makers.error ?? pubs.error;
    if (isOntbrekendeTabel(fout)) return [];
    throw fout;
  }
  const makerVan = new Map(
    ((makers.data ?? []) as Rij[]).map((m) => [
      String(m["id"]),
      { naam: String(m["naam"] ?? "een maker"), handle: (m["handle"] as string | null) ?? null },
    ]),
  );
  const open = ((pubs.data ?? []) as Rij[]).filter((p) => p["exclusief"] !== true);
  const receptIds = [...new Set(open.map((p) => String(p["recipe_id"])))];
  if (!receptIds.length) return [];
  const [recepten, regels] = await Promise.all([
    supabase
      .from("recipes")
      .select(
        "id, title, category, tags, servings, prep_minutes, cook_minutes, difficulty, instructions",
      )
      .in("id", receptIds)
      .is("deleted_at", null),
    supabase
      .from("recipe_ingredients")
      .select("recipe_id, name, quantity, unit")
      .in("recipe_id", receptIds)
      .limit(5000),
  ]);
  if (recepten.error) throw recepten.error;
  const perRecept = new Map<string, { name: string; quantity: number | null; unit: string }[]>();
  for (const r of (regels.data ?? []) as Rij[]) {
    const id = String(r["recipe_id"]);
    const lijst = perRecept.get(id) ?? [];
    lijst.push({
      name: String(r["name"]),
      quantity: (r["quantity"] as number | null) ?? null,
      unit: String(r["unit"] ?? ""),
    });
    perRecept.set(id, lijst);
  }
  const makerPerRecept = new Map(
    open.map((p) => [String(p["recipe_id"]), String(p["creator_id"])]),
  );
  return ((recepten.data ?? []) as unknown as Rij[]).map((r) => {
    const m = makerVan.get(makerPerRecept.get(String(r["id"])) ?? "");
    return {
      id: String(r["id"]),
      title: String(r["title"]),
      category: (r["category"] as string | null) ?? null,
      tags: (r["tags"] as string[] | null) ?? [],
      servings: (r["servings"] as number | null) ?? null,
      prep_minutes: (r["prep_minutes"] as number | null) ?? 0,
      cook_minutes: (r["cook_minutes"] as number | null) ?? 0,
      difficulty: (r["difficulty"] as string | null) ?? null,
      instructions: (r["instructions"] as string[] | null) ?? [],
      ingredienten: perRecept.get(String(r["id"])) ?? [],
      maker: m?.naam ?? "een maker",
      handle: m?.handle ?? null,
    };
  });
}

/**
 * M6 — ideeën uit Ontdek (tabel `inspiration_recipes`) met hun ingrediënten, als plannerbron.
 * Alleen lezen; de filter op bruikbare ideeën (met hoeveelheden) zit in `aanvulKandidaten`.
 * Lukt het niet, dan een lege lijst: de planner gaat verder met de catalogus.
 */
export async function haalIdeeRecepten(): Promise<BronRecept[]> {
  const { data: recepten, error } = await supabase
    .from("inspiration_recipes")
    .select(
      "id, title, category, tags, servings, prep_minutes, cook_minutes, difficulty, instructions",
    )
    .order("title")
    .limit(300);
  if (error || !recepten?.length) return [];
  const ids = recepten.map((r) => r.id);
  const regels: { inspiration_id: string; name: string; quantity: number | null; unit: string }[] =
    [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error: fout } = await supabase
      .from("inspiration_ingredients")
      .select("inspiration_id, name, quantity, unit, position")
      .in("inspiration_id", ids.slice(i, i + 100))
      .order("position")
      .limit(5000);
    if (fout) return [];
    regels.push(...(data ?? []));
  }
  const per = new Map<string, { name: string; quantity: number | null; unit: string }[]>();
  for (const g of regels)
    (per.get(g.inspiration_id) ?? per.set(g.inspiration_id, []).get(g.inspiration_id)!).push({
      name: g.name,
      quantity: g.quantity,
      unit: g.unit ?? "",
    });
  return recepten.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category ?? null,
    tags: r.tags ?? [],
    servings: r.servings ?? null,
    prep_minutes: r.prep_minutes ?? 0,
    cook_minutes: r.cook_minutes ?? 0,
    difficulty: r.difficulty ?? null,
    instructions: r.instructions ?? [],
    ingredienten: per.get(r.id) ?? [],
  }));
}

async function verwijderKopie(id: string) {
  await supabase.from("recipe_ingredients").delete().eq("recipe_id", id);
  const { error } = await supabase.from("recipes").delete().eq("id", id);
  if (error) throw error;
}

/** Een makerrecept kopiëren naar je kookboek (zelfde regel als "Naar mijn recepten"). */
async function kopieerMakerRecept(
  userId: string,
  k: PlanKandidaat,
): Promise<{ recipeId: string; nieuw: boolean }> {
  const { data: eigen } = await supabase
    .from("recipes")
    .select("id, title")
    .eq("user_id", userId)
    .is("deleted_at", null);
  const bestaand = (eigen ?? []).find(
    (r) => normaliseerTekst(r.title as string) === normaliseerTekst(k.title),
  );
  if (bestaand) return { recipeId: bestaand.id as string, nieuw: false };
  const { data: bron, error: leesFout } = await supabase
    .from("recipes")
    .select("*")
    .eq("id", k.id)
    .maybeSingle();
  if (leesFout || !bron) throw leesFout ?? new Error("Recept niet gevonden");
  const maker = k.bron?.soort === "maker" ? k.bron.maker : null;
  const { data: nieuw, error } = await supabase
    .from("recipes")
    .insert({
      user_id: userId,
      title: bron.title,
      description: bron.description,
      image_url: bron.image_url,
      servings: bron.servings,
      prep_minutes: bron.prep_minutes,
      cook_minutes: bron.cook_minutes,
      difficulty: bron.difficulty,
      category: bron.category,
      tags: maker ? [...new Set([...(bron.tags ?? []), `Van ${maker}`])] : bron.tags,
      instructions: bron.instructions,
      source_url: bron.source_url,
    })
    .select("id")
    .single();
  if (error) throw error;
  const regels = k.regels ?? [];
  if (regels.length)
    await supabase.from("recipe_ingredients").insert(
      regels.map((i, position) => ({
        recipe_id: nieuw.id,
        name: i.name,
        quantity: i.quantity,
        unit: i.unit,
        position,
      })),
    );
  return { recipeId: nieuw.id as string, nieuw: true };
}

/**
 * Zorgt dat elk gekozen gerecht in je kookboek staat. Geeft per kandidaat-id het recept-id in je
 * kookboek, en een `herstel` dat de kopieën die hier gemaakt zijn weer weghaalt (ongedaan maken).
 * Lukt één kopie niet, dan worden de vorige teruggedraaid en gooit dit de fout.
 */
export async function bewaarInKookboek(
  userId: string,
  kandidaten: readonly PlanKandidaat[],
): Promise<{ ids: Map<string, string>; nieuw: number; herstel: () => Promise<void> }> {
  const ids = new Map<string, string>();
  const gemaakt: string[] = [];
  const herstel = async () => {
    for (const id of gemaakt.reverse()) await verwijderKopie(id);
  };
  try {
    for (const k of kandidaten) {
      if (ids.has(k.id)) continue;
      if (!k.bron || k.bron.soort === "eigen") {
        ids.set(k.id, k.id);
        continue;
      }
      if (k.bron.soort === "catalogus") {
        const r = await voegToeAanMijnRecepten(userId, k.id, undefined, { foto: false });
        ids.set(k.id, r.recipeId);
        if (r.soort === "toegevoegd") gemaakt.push(r.recipeId);
        continue;
      }
      const r = await kopieerMakerRecept(userId, k);
      ids.set(k.id, r.recipeId);
      if (r.nieuw) gemaakt.push(r.recipeId);
    }
  } catch (fout) {
    await herstel().catch(() => undefined);
    throw fout;
  }
  return { ids, nieuw: gemaakt.length, herstel };
}
