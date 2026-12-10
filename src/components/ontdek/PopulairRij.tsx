/**
 * M10-D: "Populair" op Ontdek — wat veel mensen leuk vinden (voorstel 0035).
 * Niets tonen als de functie ontbreekt, bij een fout of zonder populaire recepten: dit is een
 * extraatje, geen kernfunctie. Allergie en dieet filteren hard (veiligheid.ts).
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { RecipePhoto } from "@/components/RecipePhoto";
import { leesKennismaking } from "@/lib/kennismaking";
import { likesTekst } from "@/lib/likes";
import { haalPopulair, veiligPopulair, verborgenTekst } from "@/lib/populair";

const MAX = 6;

export function PopulairRij() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["populair", user?.id],
    enabled: !!user,
    queryFn: () => haalPopulair(12),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  if (!user || !q.data?.beschikbaar || !q.data.items.length) return null;
  const kennis = leesKennismaking(user.id);
  const { getoond, verborgen } = veiligPopulair(q.data.items, {
    allergieen: kennis.allergieen,
    dieet: kennis.dieet,
  });
  return (
    <section aria-labelledby="populair-titel" className="space-y-3" data-testid="populair">
      <div>
        <h2 id="populair-titel" className="text-sectietitel">
          Populair
        </h2>
        <p className="text-base text-muted-foreground">
          Recepten van makers die veel mensen leuk vinden.
        </p>
      </div>
      {getoond.length ? (
        <ul className="space-y-2" aria-label="Populaire recepten">
          {getoond.slice(0, MAX).map((i) => (
            <li key={i.recept.id} className="@container">
              <Link
                to="/recepten/$id"
                params={{ id: i.recept.id }}
                className="paneel flex min-h-24 items-center gap-3 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RecipePhoto
                  path={i.recept.image_url}
                  alt=""
                  recept={i.recept}
                  className="size-[80px] shrink-0 rounded-xl @max-[22rem]:hidden"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-lg font-semibold leading-snug break-words hyphens-auto">
                    {i.recept.title}
                  </span>
                  <span className="mt-1 flex items-start gap-1.5 text-[0.95rem] text-muted-foreground">
                    <Heart className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 break-words">{likesTekst(i.telling)}</span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {verborgen ? (
        <p className="text-base text-muted-foreground" data-testid="populair-verborgen">
          {verborgenTekst(verborgen, getoond.length)}
        </p>
      ) : null}
    </section>
  );
}
