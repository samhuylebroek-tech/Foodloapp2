/**
 * Instellingen › Weekmenu › "Lijst volgt je weekmenu" (beslissing 5). Standaard aan; uit = eerst
 * vragen (bovenaan Lijst). Een keuze op dit toestel.
 */
import { Groep } from "@/components/mobiel/Lijst";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { useLijstSync, zetLijstSync } from "@/lib/lijst-sync";

export function LijstSyncInstelling() {
  const { user } = useAuth();
  const stand = useLijstSync(user?.id);
  return (
    <Groep
      titel="Boodschappenlijst"
      voet="Aan: plan, vervang of schrap je een gerecht, of verandert het aantal personen, dan past Foodlo je lijst meteen aan. Wat je zelf op de lijst zette en wat je al afvinkte, blijft staan. Elke keer kan je het ongedaan maken. Uit: je lijst blijft zoals ze is en Lijst vraagt of de ontbrekende dingen erop mogen. Deze keuze geldt op dit toestel."
    >
      <label className="flex min-h-16 cursor-pointer items-center gap-3.5 px-4 py-3">
        <span className="min-w-0 flex-1 text-[1.05rem] font-semibold leading-snug">
          Lijst volgt mijn weekmenu automatisch
        </span>
        <Switch
          checked={stand === "automatisch"}
          disabled={!user}
          onCheckedChange={(aan) => user && zetLijstSync(user.id, aan ? "automatisch" : "vragen")}
        />
      </label>
    </Groep>
  );
}
