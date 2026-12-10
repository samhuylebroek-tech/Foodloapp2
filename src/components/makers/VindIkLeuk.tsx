/**
 * M10-B (DEEL 6) — "Vind ik leuk" op een openbaar recept van een maker. Apart van "Bewaar in…".
 * Alleen een totaal (nooit wie); zonder de tabel uit voorstel 0033 toont dit niets.
 * Je eigen recept: alleen het totaal, geen knop.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { haalLikeStand, LIKES_MODULE, likesTekst, naEigenTik, zetLike } from "@/lib/likes";
import { useModuleBeschikbaar } from "@/lib/module-beschikbaar";

export function VindIkLeuk({ receptId, eigen }: { receptId: string; eigen: boolean }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const module = useModuleBeschikbaar(LIKES_MODULE);
  const sleutel = ["recept-likes", receptId, user?.id];
  const { data } = useQuery({
    queryKey: sleutel,
    enabled: !!user && module.beschikbaar,
    queryFn: () => haalLikeStand(receptId, user!.id),
    staleTime: 30 * 1000,
  });
  const [bezig, setBezig] = useState(false);
  if (!user || !module.beschikbaar || !data) return null;
  const tekst = likesTekst(data.telling);
  // Verborgen telling (open melding, niet openbaar): geen knop en geen telling.
  if (data.telling == null) return null;

  async function wissel() {
    if (!user || !data) return;
    const nieuw = !data.leuk;
    setBezig(true);
    const vorige = data;
    qc.setQueryData(sleutel, { leuk: nieuw, telling: naEigenTik(data.telling, nieuw) });
    try {
      await zetLike(receptId, user.id, nieuw);
      void qc.invalidateQueries({ queryKey: ["recept-likes", receptId] });
    } catch {
      qc.setQueryData(sleutel, vorige);
      toast.error("Dat lukte niet. Er is niets veranderd. Probeer opnieuw.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="vind-ik-leuk">
      {eigen ? null : (
        <Button
          type="button"
          variant={data.leuk ? "default" : "outline"}
          aria-pressed={data.leuk}
          disabled={bezig}
          onClick={() => void wissel()}
          className="min-h-11"
        >
          {bezig ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : (
            <Heart className={data.leuk ? "size-5 fill-current" : "size-5"} aria-hidden />
          )}
          {data.leuk ? "Je vindt dit leuk" : "Vind ik leuk"}
        </Button>
      )}
      {tekst ? (
        <p className="text-[0.95rem] text-muted-foreground" aria-live="polite">
          {tekst}
          <span className="sr-only">. Foodlo toont nooit wie iets leuk vindt.</span>
        </p>
      ) : null}
    </div>
  );
}
