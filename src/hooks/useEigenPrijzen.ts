/**
 * M9-D (D-09) — Eigen prijzen van de aangemelde gebruiker (en zijn gezin): op het account in
 * `prijs_waarnemingen` (voorstel 0030) of, zolang die tabel niet bestaat, op dit toestel.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import type { PrijsBron } from "@/lib/budget";
import { db, useModuleBeschikbaar } from "@/lib/module-beschikbaar";
import {
  EIGEN_PRIJZEN_GEWIJZIGD,
  eigenBron,
  leesEigenPrijs,
  leesToestelPrijzen,
  schrijfToestelPrijzen,
  type EigenPrijs,
} from "@/lib/prijzen/eigen";

export const PRIJZEN_TABEL = "prijs_waarnemingen";

export type EigenPrijzenStand = {
  prijzen: EigenPrijs[];
  bron: PrijsBron;
  opslag: "account" | "toestel";
  laden: boolean;
  fout: boolean;
  bewaar: (p: EigenPrijs) => Promise<"account" | "toestel">;
  verwijder: (id: string) => Promise<void>;
};

export function useEigenPrijzen(): EigenPrijzenStand {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { beschikbaar, laden: modLaden } = useModuleBeschikbaar(PRIJZEN_TABEL);
  const sleutel = ["eigen-prijzen", user?.id, beschikbaar];
  const { data, isLoading, isError } = useQuery({
    queryKey: sleutel,
    enabled: !!user && !modLaden,
    staleTime: 60_000,
    queryFn: async (): Promise<EigenPrijs[]> => {
      const toestel = leesToestelPrijzen(user!.id);
      if (!beschikbaar) return toestel;
      // RLS (0030): eigen rijen + die van je actieve gezin. Nooit publiek.
      const { data, error } = await db
        .from(PRIJZEN_TABEL)
        .select("id, user_id, product, winkel, prijs_cent, hoeveelheid, eenheid, waargenomen_op")
        .order("waargenomen_op", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []).map(leesEigenPrijs).filter((p): p is EigenPrijs => !!p);
    },
  });

  useEffect(() => {
    const opnieuw = () => void qc.invalidateQueries({ queryKey: ["eigen-prijzen"] });
    window.addEventListener(EIGEN_PRIJZEN_GEWIJZIGD, opnieuw);
    return () => window.removeEventListener(EIGEN_PRIJZEN_GEWIJZIGD, opnieuw);
  }, [qc]);

  const prijzen = useMemo(() => data ?? [], [data]);
  const bron = useMemo(() => eigenBron(prijzen), [prijzen]);

  async function bewaar(p: EigenPrijs): Promise<"account" | "toestel"> {
    if (!user) throw new Error("niet aangemeld");
    if (beschikbaar) {
      const { error } = await db.from(PRIJZEN_TABEL).insert({
        id: p.id,
        user_id: user.id,
        product: p.product,
        sleutel: p.sleutel,
        winkel: p.winkel,
        prijs_cent: p.prijs_cent,
        hoeveelheid: p.hoeveelheid,
        eenheid: p.eenheid,
        waargenomen_op: p.waargenomen_op,
        bron: "eigen",
      });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["eigen-prijzen"] });
      return "account";
    }
    schrijfToestelPrijzen(user.id, [{ ...p, user_id: user.id }, ...leesToestelPrijzen(user.id)]);
    return "toestel";
  }

  async function verwijder(id: string) {
    if (!user) return;
    if (beschikbaar) {
      const { error } = await db.from(PRIJZEN_TABEL).delete().eq("id", id);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["eigen-prijzen"] });
      return;
    }
    schrijfToestelPrijzen(
      user.id,
      leesToestelPrijzen(user.id).filter((p) => p.id !== id),
    );
  }

  return {
    prijzen,
    bron,
    opslag: beschikbaar ? "account" : "toestel",
    laden: !!user && (modLaden || isLoading),
    fout: isError,
    bewaar,
    verwijder,
  };
}
