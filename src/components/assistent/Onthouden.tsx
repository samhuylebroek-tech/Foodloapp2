/**
 * M3 — "Wat Foodlo onthoudt" in Mijn kookprofiel: wat je in Vraag Foodlo liet onthouden (of zelf
 * invulde) staat in je bestaande voorkeuren (weekmenu: liever niet, weinig tijd per weekdag).
 * Alles zichtbaar en per regel te wissen, met ongedaan maken. Geen vrije AI-tekst, geen
 * gezondheidsgegevens (die staan in Mijn allergieën).
 */
import { Link } from "@tanstack/react-router";
import { BookmarkCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { WEEKDAGEN } from "@/lib/assistent/opdrachten";
import { useVoorkeuren, type DagVoorkeur } from "@/lib/voorkeuren";
import { vermijdWoorden } from "@/lib/weekmenu-voorstel";

export function Onthouden() {
  const { weekmenu, zetWeekmenu } = useVoorkeuren();
  const vermijd = vermijdWoorden(weekmenu.vermijd ?? "");
  const dagen = Object.entries(weekmenu.perDag ?? {})
    .filter(([, d]) => (d?.maxMinuten ?? 0) > 0)
    .sort(([a], [b]) => Number(a) - Number(b));

  function wisWoord(woord: string) {
    const vorig = weekmenu.vermijd;
    zetWeekmenu({ vermijd: vermijd.filter((w) => w !== woord).join(", ") });
    toast.success(`"${woord}" gewist`, {
      action: { label: "Ongedaan maken", onClick: () => zetWeekmenu({ vermijd: vorig }) },
    });
  }

  function wisDag(sleutel: string) {
    const vorig = { ...weekmenu.perDag };
    const dag: DagVoorkeur = { ...(vorig[sleutel] ?? {}), maxMinuten: null };
    zetWeekmenu({ perDag: { ...vorig, [sleutel]: dag } });
    toast.success("Gewist", {
      action: { label: "Ongedaan maken", onClick: () => zetWeekmenu({ perDag: vorig }) },
    });
  }

  return (
    <section aria-labelledby="onthouden-titel" className="space-y-3">
      <h2 id="onthouden-titel" className="flex items-center gap-2 text-sectietitel">
        <BookmarkCheck className="size-6 shrink-0 text-primary" aria-hidden />
        Wat Foodlo onthoudt
      </h2>
      <p className="text-base text-muted-foreground">
        Wat je in "Vraag Foodlo" liet onthouden, of zelf bij je weekmenu invulde. Foodlo houdt er
        rekening mee bij elk voorstel. Allergieën en dieet staan apart, in{" "}
        <Link
          to="/mijn-voeding"
          className="font-semibold text-primary underline underline-offset-4"
        >
          Mijn allergieën
        </Link>
        .
      </p>
      {!vermijd.length && !dagen.length ? (
        <p className="rounded-2xl bg-muted p-4 text-base">
          Nog niets. Zeg bijvoorbeeld in Vraag Foodlo: "we eten geen koriander" of "op woensdag
          hebben we weinig tijd".
        </p>
      ) : (
        <ul aria-label="Wat Foodlo onthoudt" className="space-y-2">
          {vermijd.map((w) => (
            <li key={`v-${w}`} className="paneel flex flex-wrap items-center gap-3 p-3">
              <span className="min-w-0 flex-1 text-base break-words">Liever geen {w}</span>
              <Button
                variant="outline"
                size="sm"
                className="min-h-12"
                aria-label={`Wis: liever geen ${w}`}
                onClick={() => wisWoord(w)}
              >
                <Trash2 aria-hidden /> Wis
              </Button>
            </li>
          ))}
          {dagen.map(([sleutel, d]) => {
            const naam = WEEKDAGEN[Number(sleutel)]?.[0] ?? sleutel;
            return (
              <li key={`d-${sleutel}`} className="paneel flex flex-wrap items-center gap-3 p-3">
                <span className="min-w-0 flex-1 text-base break-words">
                  Op {naam}: weinig tijd (hooguit {d!.maxMinuten} minuten)
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-12"
                  aria-label={`Wis: weinig tijd op ${naam}`}
                  onClick={() => wisDag(sleutel)}
                >
                  <Trash2 aria-hidden /> Wis
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
