/**
 * M9-D (D-04, D-05) — Jouw winkels (voorkeurswinkel, levering, minimum, afdelingsvolgorde):
 * op je account in `stores` (voorstel 0029) of, zolang die tabel niet bestaat, op dit toestel.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { db, useModuleBeschikbaar } from "@/lib/module-beschikbaar";
import {
  leesMijnWinkel,
  leesToestelWinkels,
  metVoorkeur,
  naarRij,
  schrijfToestelWinkels,
  voorkeurswinkel,
  WINKELS_GEWIJZIGD,
  type MijnWinkel,
} from "@/lib/supermarkt/mijn-winkels";

export const WINKELS_TABEL = "stores";

export function useMijnWinkels() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { beschikbaar, laden: modLaden } = useModuleBeschikbaar(WINKELS_TABEL);
  const sleutel = ["mijn-winkels", user?.id, beschikbaar];
  const { data, isLoading, isError } = useQuery({
    queryKey: sleutel,
    enabled: !!user && !modLaden,
    staleTime: 60_000,
    queryFn: async (): Promise<MijnWinkel[]> => {
      if (!beschikbaar) return leesToestelWinkels(user!.id);
      const { data, error } = await db
        .from(WINKELS_TABEL)
        .select(
          "id, user_id, group_id, naam, keten, voorkeur, levering_cent, minimum_cent, categorie_volgorde",
        )
        .order("positie");
      if (error) throw error;
      // Eigen winkels en die van je gezin (RLS); de voorkeur is altijd die van jezelf.
      return (data ?? [])
        .map((r) => {
          const w = leesMijnWinkel(r);
          return w && (r as { user_id?: string }).user_id !== user!.id
            ? { ...w, voorkeur: false }
            : w;
        })
        .filter((w): w is MijnWinkel => !!w);
    },
  });

  useEffect(() => {
    const opnieuw = () => void qc.invalidateQueries({ queryKey: ["mijn-winkels"] });
    window.addEventListener(WINKELS_GEWIJZIGD, opnieuw);
    return () => window.removeEventListener(WINKELS_GEWIJZIGD, opnieuw);
  }, [qc]);

  const winkels = useMemo(() => data ?? [], [data]);

  async function bewaarAlle(nieuw: MijnWinkel[]) {
    if (!user) return;
    qc.setQueryData(sleutel, nieuw);
    if (beschikbaar) {
      const eigen = nieuw.filter((w) => !w.gezin || w.gezin === null);
      const { error } = await db.from(WINKELS_TABEL).upsert(
        eigen.map((w) => naarRij(w, user.id)),
        { onConflict: "id" },
      );
      if (error) {
        await qc.invalidateQueries({ queryKey: ["mijn-winkels"] });
        throw error;
      }
    } else schrijfToestelWinkels(user.id, nieuw);
  }

  return {
    winkels,
    voorkeur: voorkeurswinkel(winkels),
    opslag: beschikbaar ? ("account" as const) : ("toestel" as const),
    laden: !!user && (modLaden || isLoading),
    fout: isError,
    zetVoorkeur: (naam: string) => bewaarAlle(metVoorkeur(winkels, naam)),
    zetKosten: (naam: string, k: { leveringCent: number | null; minimumCent: number | null }) => {
      const basis = winkels.some((w) => w.naam === naam)
        ? winkels
        : metVoorkeur(winkels, naam).map((w) => ({
            ...w,
            voorkeur: winkels.find((x) => x.id === w.id)?.voorkeur ?? false,
          }));
      return bewaarAlle(basis.map((w) => (w.naam === naam ? { ...w, ...k } : w)));
    },
    zetVolgorde: (winkelId: string, volgorde: MijnWinkel["categorieVolgorde"]) =>
      bewaarAlle(
        winkels.map((w) => (w.id === winkelId ? { ...w, categorieVolgorde: volgorde } : w)),
      ),
  };
}
