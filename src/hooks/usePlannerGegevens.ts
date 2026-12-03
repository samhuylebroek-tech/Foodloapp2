/**
 * Alles wat de planner-engine nodig heeft (P1): je recepten en die van je gezin, hoeveelheden,
 * bronnen (voorraad, geschiedenis, sterren …) en de kandidaten in de vorm van de engine.
 * Gedeeld door "Stel mijn week samen", "Maak mijn week goedkoper" en de assistent (P4).
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useVoorstelBronnen } from "@/hooks/useVoorstelBronnen";
import { alleRijen } from "@/lib/pagineer";
import { moeilijkheidVan } from "@/lib/planner/apparatuur";
import { aanvulKandidaten, startNaarBron } from "@/lib/planner/bronnen";
import { haalIdeeRecepten, haalMakerRecepten } from "@/lib/planner/bronnen-db";
import { STARTCATALOGUS } from "@/lib/startcatalogus";
import type { PlanKandidaat } from "@/lib/planner/engine";
import type { Recipe } from "@/lib/types";
import { minutenVan } from "@/lib/weekmenu-voorstel";
import { zichtbareEigenaren } from "@/lib/zichtbare-eigenaren";

export type Regel = { name: string; quantity: number | null; unit: string };

/** Alle gegevens die de engine nodig heeft (recepten, hoeveelheden, bronnen, gezin). */
export function usePlannerGegevens() {
  const { user } = useAuth();
  const { data: recepten, isSuccess: receptenKlaar } = useQuery({
    queryKey: ["planner-recepten", user?.id],
    enabled: !!user,
    queryFn: async () => {
      // Tweede laag naast RLS (BUG-105): alleen jouw recepten en die van je gezin.
      const eigenaren = await zichtbareEigenaren();
      if (!eigenaren.length) return [] as Recipe[];
      const { data, error } = await supabase
        .from("recipes")
        .select("*")
        .in("user_id", eigenaren)
        .is("deleted_at", null)
        .eq("is_concept", false)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as Recipe[];
    },
  });
  const ids = useMemo(() => (recepten ?? []).map((r) => r.id), [recepten]);
  const { data: regels, isSuccess: regelsKlaar } = useQuery({
    queryKey: ["planner-regels", ids.join(",")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const uit: Record<string, Regel[]> = {};
      for (let i = 0; i < ids.length; i += 100) {
        const { data } = await alleRijen(
          supabase
            .from("recipe_ingredients")
            .select("recipe_id, name, quantity, unit")
            .in("recipe_id", ids.slice(i, i + 100))
            .order("id"),
          20_000,
        );
        for (const r of data) (uit[r.recipe_id as string] ??= []).push(r as unknown as Regel);
      }
      return uit;
    },
  });
  // M1: ook met een leeg kookboek (voorraad en geschiedenis voor de Foodlo-keuken).
  const { data: bronnen, isSuccess: bronnenKlaar } = useVoorstelBronnen(ids, true, true);
  const klaar =
    receptenKlaar && bronnenKlaar && !!bronnen && (ids.length === 0 || (regelsKlaar && !!regels));
  return { recepten: recepten ?? [], regels: regels ?? {}, bronnen, klaar };
}

/** Kandidaten voor de engine (zelfde vorm voor samenstellen en goedkoper). */
export function useKandidaten(g: ReturnType<typeof usePlannerGegevens>): PlanKandidaat[] {
  return useMemo(
    () =>
      g.recepten.map((r) => ({
        id: r.id,
        title: r.title,
        minuten: minutenVan(r),
        category: r.category ?? null,
        tags: r.tags ?? [],
        ingredienten: g.bronnen?.ingredienten[r.id] ?? [],
        regels: g.regels[r.id] ?? [],
        servings: r.servings,
        vereist: g.bronnen?.vereist[r.id] ?? [],
        moeilijkheid: moeilijkheidVan({
          difficulty: r.difficulty,
          stappen: r.instructions,
          minuten: minutenVan(r),
        }),
      })),
    [g.recepten, g.regels, g.bronnen],
  );
}

const CATALOGUS_BRON = STARTCATALOGUS.map(startNaarBron);

/**
 * A-001 — extra kandidaten naast je kookboek: de Foodlo-startcatalogus (altijd beschikbaar) en
 * openbare recepten van makers die je volgt (alleen na migratie 0008; anders geen). Recepten die
 * al in je kookboek staan (zelfde titel), komen niet dubbel.
 */
export function useAanvulKandidaten(
  eigenTitels: readonly string[],
  aan: boolean,
): { kandidaten: PlanKandidaat[]; klaar: boolean } {
  const { user } = useAuth();
  const {
    data: makers,
    isSuccess,
    isError,
  } = useQuery({
    queryKey: ["planner-makers", user?.id],
    enabled: !!user && aan,
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: () => haalMakerRecepten(user!.id),
  });
  // M6: ideeën uit Ontdek (tabel) met hoeveelheden tellen ook mee.
  const ideeen = useQuery({
    queryKey: ["planner-ideeen"],
    enabled: !!user && aan,
    staleTime: 10 * 60_000,
    retry: 1,
    queryFn: haalIdeeRecepten,
  });
  const titels = eigenTitels.join("|");
  const kandidaten = useMemo(
    () =>
      aan
        ? aanvulKandidaten({
            eigenTitels: titels ? titels.split("|") : [],
            catalogus: CATALOGUS_BRON,
            makers: makers ?? [],
            ideeen: ideeen.data ?? [],
          })
        : [],
    [aan, titels, makers, ideeen.data],
  );
  // Lukt het ophalen van makers of ideeën niet, dan gaat het verder met de catalogus alleen.
  return {
    kandidaten,
    klaar: !aan || ((isSuccess || isError) && (ideeen.isSuccess || ideeen.isError)),
  };
}
