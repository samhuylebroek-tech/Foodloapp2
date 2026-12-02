/**
 * M2 — "Niet nu" en "Niet voor mij" op je account (tabel `aanbeveling_feedback`, voorstel 0006),
 * zodat de planner op al je toestellen hetzelfde leert. Ontbreekt de tabel (productie vóór 0006),
 * dan gebeurt er niets extra: het toestel blijft de opslag, zoals voorheen. Geen
 * gezondheidsgegevens: alleen recept-id, soort signaal en tijdstip.
 */
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { db, isOntbrekendeTabel } from "@/lib/module-beschikbaar";
import {
  NIET_NU_DAGEN,
  registreerFeedbackSchrijver,
  zetAccountFeedback,
  type AccountFeedback,
} from "./niet-nu";

export const FEEDBACK_TABEL = "aanbeveling_feedback";
type Rij = { recept_id: string | null; signaal: string; created_at: string };

/** Rijen → wat de planner moet weten. Puur (getest). */
export function feedbackUitRijen(rijen: readonly Rij[], nu = Date.now()): AccountFeedback {
  const nietNu: Record<string, number> = {};
  const nietVoorMij = new Set<string>();
  for (const r of rijen) {
    if (!r.recept_id) continue;
    const t = Date.parse(r.created_at);
    if (r.signaal === "niet_voor_mij") nietVoorMij.add(r.recept_id);
    else if (r.signaal === "niet_nu" && Number.isFinite(t) && nu - t < NIET_NU_DAGEN * 86400000)
      nietNu[r.recept_id] = Math.max(nietNu[r.recept_id] ?? 0, t);
  }
  return { nietNu, nietVoorMij: [...nietVoorMij] };
}

/** null = tabel bestaat (nog) niet. */
export async function laadFeedback(userId: string): Promise<AccountFeedback | null> {
  const { data, error } = await db
    .from(FEEDBACK_TABEL)
    .select("recept_id, signaal, created_at")
    .eq("user_id", userId)
    .in("signaal", ["niet_nu", "niet_voor_mij"])
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    if (isOntbrekendeTabel(error)) return null;
    throw error;
  }
  return feedbackUitRijen((data ?? []) as Rij[]);
}

let tabelOntbreekt = false;

async function schrijf(
  actie: "zet" | "herstel",
  signaal: "niet_nu" | "niet_voor_mij",
  userId: string,
  receptId: string,
) {
  if (tabelOntbreekt) return;
  // Eerst oude rijen van hetzelfde signaal weg (geen UPDATE in 0006), dan eventueel opnieuw.
  const weg = await db
    .from(FEEDBACK_TABEL)
    .delete()
    .eq("user_id", userId)
    .eq("recept_id", receptId)
    .eq("signaal", signaal);
  if (weg.error) {
    if (isOntbrekendeTabel(weg.error)) tabelOntbreekt = true;
    return;
  }
  if (actie === "herstel") return;
  await db.from(FEEDBACK_TABEL).insert({ user_id: userId, recept_id: receptId, signaal });
}

registreerFeedbackSchrijver((actie, signaal, userId, receptId) => {
  void schrijf(actie, signaal, userId, receptId).catch(() => {
    /* zonder internet: het toestel onthoudt het; bij de volgende keuze opnieuw */
  });
});

/** Onzichtbaar (AppShell): laadt je feedback van het account voor de planner. */
export function FeedbackLader() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["aanbeveling-feedback", user?.id],
    enabled: !!user,
    staleTime: 60 * 1000,
    retry: 1,
    queryFn: () => laadFeedback(user!.id),
  });
  const klaar = q.isSuccess;
  const data = q.data;
  useEffect(() => {
    if (!user || !klaar) return;
    if (data === null) tabelOntbreekt = true;
    zetAccountFeedback(user.id, data ?? null);
  }, [user, klaar, data]);
  return null;
}
