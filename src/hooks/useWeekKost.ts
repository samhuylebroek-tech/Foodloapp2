/**
 * M9 C-10 — De geschatte kost van DEZE week (je eigen weekmenu), voor de assistent. Zelfde
 * berekening als het Week-scherm (WeekBudget): dezelfde dagen (ook als je week op zondag begint),
 * dezelfde rijen (`group_id` leeg), dezelfde ingrediënten-query (gedeelde cache) en `schatWeek`.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { schatWeek } from "@/lib/budget";
import { weekDagen, type WeekKost } from "@/lib/budget-week";
import { maandagVan } from "@/lib/prijzen/werkelijk";
import { useVoorkeuren } from "@/lib/voorkeuren";

type Ingr = { name: string; quantity: number | null; unit: string };
type Rij = {
  id: string;
  recipe_id: string | null;
  personen: number | null;
  recipes: { servings: number | null } | null;
};

export function useWeekKost(): WeekKost | null {
  const { user } = useAuth();
  const { weekmenu } = useVoorkeuren();
  const dagen = weekDagen(maandagVan(new Date()), weekmenu.startdag);
  const { data: rijen } = useQuery({
    queryKey: ["week-kost-menu", user?.id, dagen[0]],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("meal_plan")
        .select("id, recipe_id, personen, recipes(servings)")
        .eq("user_id", user!.id)
        .is("group_id", null)
        .gte("plan_date", dagen[0]!)
        .lte("plan_date", dagen[6]!);
      if (error) throw error;
      return (data ?? []) as unknown as Rij[];
    },
  });
  const ids = [
    ...new Set((rijen ?? []).map((r) => r.recipe_id).filter((x): x is string => !!x)),
  ].sort();
  // Zelfde sleutel en vorm als WeekBudget: één cache, dus nooit twee verschillende getallen.
  const { data: perRecept } = useQuery({
    queryKey: ["budget-ingredienten", ids.join(",")],
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recipe_ingredients")
        .select("recipe_id, name, quantity, unit")
        .in("recipe_id", ids);
      if (error) throw error;
      const uit: Record<string, Ingr[]> = {};
      for (const r of data ?? []) (uit[r.recipe_id as string] ??= []).push(r as Ingr);
      return uit;
    },
  });
  if (!rijen || (ids.length > 0 && !perRecept)) return null;
  return schatWeek(
    rijen.map((r) => ({
      recipe_id: r.recipe_id,
      personen: r.personen ?? null,
      servings: r.recipes?.servings ?? null,
    })),
    perRecept ?? {},
  );
}
