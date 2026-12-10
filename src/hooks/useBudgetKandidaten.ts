/**
 * Kandidaat-recepten voor het budgetscherm: je eigen recepten plus de Foodlo-catalogus (zonder
 * dubbele titels), met je voorraad (alleen als je die bijhoudt) en je allergieën/eetstijl.
 * Gedeeld door "Goedkope recepten" en de budgetmenu-generator (M10-C, DEEL 4D).
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePlannerGegevens } from "@/hooks/usePlannerGegevens";
import { leesKennismaking } from "@/lib/kennismaking";
import type { ReceptKandidaat } from "@/lib/prijzen/budget-overzicht";
import { STARTCATALOGUS } from "@/lib/startcatalogus";
import { useVoorraadBijhouden } from "@/lib/intelligentie/voorraad-modus";

export function useBudgetKandidaten() {
  const { user } = useAuth();
  const g = usePlannerGegevens();
  const [voorraadBijgehouden] = useVoorraadBijhouden();
  const { data: voorraad = [] } = useQuery({
    queryKey: ["pantry-namen", user?.id],
    enabled: !!user && voorraadBijgehouden,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pantry_items")
        .select("naam")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []).map((r) => (r.naam as string).trim().toLowerCase()).filter(Boolean);
    },
  });
  const kennis = leesKennismaking(user?.id);
  const kandidaten = useMemo((): ReceptKandidaat[] => {
    const eigen = g.recepten.map((r) => ({
      id: r.id,
      title: r.title,
      tags: r.tags ?? [],
      servings: r.servings ?? null,
      regels: g.regels[r.id] ?? [],
      bron: "eigen" as const,
    }));
    const titels = new Set(eigen.map((r) => r.title.toLowerCase()));
    const catalogus = STARTCATALOGUS.filter((r) => !titels.has(r.title.toLowerCase())).map((r) => ({
      id: r.id,
      title: r.title,
      tags: r.tags,
      servings: r.servings,
      regels: r.ingredienten.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })),
      bron: "catalogus" as const,
    }));
    return [...eigen, ...catalogus];
  }, [g.recepten, g.regels]);
  return {
    kandidaten,
    klaar: g.klaar,
    voorraad: voorraadBijgehouden ? voorraad : [],
    voorraadBijgehouden,
    allergieen: kennis.allergieen,
    dieet: kennis.dieet ?? null,
  };
}
