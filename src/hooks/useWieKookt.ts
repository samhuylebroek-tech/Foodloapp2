/**
 * M10-D: wie kookt per geplande maaltijd. Op het account (voorstel 0034, `meal_plan.kok_lid_id`)
 * of, zolang die kolom niet bestaat, op dit toestel. `zet()` bewaart met "Ongedaan maken".
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import type { HuishoudenLid } from "@/lib/gezin-veiligheid";
import {
  bewaarToestelKok,
  haalKoks,
  isGeweigerd,
  kokVan,
  leesToestelKoks,
  zetKok,
} from "@/lib/wie-kookt";

type Stand = { opslag: "account" | "toestel"; koks: Record<string, string | null> };

const LEEG: Stand = { opslag: "account", koks: {} };

export function useWieKookt(planIds: readonly string[], leden: readonly HuishoudenLid[]) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const ids = [...new Set(planIds)].sort();
  const { data = LEEG } = useQuery({
    queryKey: ["wie-kookt", user?.id ?? "", ids.join(",")],
    enabled: !!user && ids.length > 0 && leden.length > 0,
    queryFn: async (): Promise<Stand> => {
      const r = await haalKoks(ids);
      if (r.beschikbaar) return { opslag: "account", koks: r.koks };
      const toestel = leesToestelKoks(user?.id);
      return {
        opslag: "toestel",
        koks: Object.fromEntries(ids.map((id) => [id, toestel[id] ?? null])),
      };
    },
  });

  async function opslaan(planId: string, lidId: string | null) {
    if (data.opslag === "account") {
      const r = await zetKok(planId, lidId);
      if (r === "ok") return;
    }
    bewaarToestelKok(user?.id, planId, lidId);
  }

  function ververs() {
    void qc.invalidateQueries({ queryKey: ["wie-kookt"] });
  }

  /** Bewaart de kok (of niemand), met melding en "Ongedaan maken". */
  async function zet(planId: string, lidId: string | null, titel: string) {
    const vorige = data.koks[planId] ?? null;
    if (vorige === lidId) return true;
    try {
      await opslaan(planId, lidId);
    } catch (e) {
      toast.error(
        isGeweigerd(e)
          ? "Je mag in dit weekmenu niet kiezen wie kookt. Vraag het aan wie het menu beheert."
          : "Wie kookt, kon niet bewaard worden. Probeer het opnieuw.",
      );
      return false;
    }
    ververs();
    const naam = kokVan(leden, lidId)?.naam;
    toast.success(naam ? `${naam} kookt: ${titel}` : `Niemand gekozen om te koken: ${titel}`, {
      duration: 8000,
      action: {
        label: "Ongedaan maken",
        onClick: async () => {
          try {
            await opslaan(planId, vorige);
            toast("Teruggezet");
          } catch {
            toast.error("Terugzetten lukte niet. Kijk even na wie kookt.");
          } finally {
            ververs();
          }
        },
      },
    });
    return true;
  }

  return {
    leden,
    /** Waar de keuze bewaard wordt: op je account, of (vóór voorstel 0034) op dit toestel. */
    opslag: data.opslag,
    /** De kok van een maaltijd, of null. Een lid dat het gezin verliet, telt niet meer. */
    kokVan: (planId: string) => kokVan(leden, data.koks[planId]),
    zet,
  };
}

export type WieKookt = ReturnType<typeof useWieKookt>;
