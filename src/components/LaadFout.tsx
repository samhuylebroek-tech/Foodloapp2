import type { ReactNode } from "react";
import { RotateCw, WifiOff, CloudAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/hooks/useOnline";
import { useT } from "@/lib/voorkeuren";

/**
 * M7 — Kon iets niet laden? Eerlijk zeggen waarom (geen internet of een storing), nooit doen
 * alsof het leeg is, en altijd een weg verder: "Opnieuw proberen" en eventueel een tweede weg.
 */
export function LaadFout({
  wat,
  opnieuw,
  offline: offlineGegeven,
  anders,
  compact = false,
}: {
  /** Wat er niet laadde, met lidwoord: "je weekmenu", "dit recept". */
  wat: string;
  opnieuw: () => void;
  /** Standaard: de verbinding van de browser. */
  offline?: boolean | undefined;
  /** Een tweede weg, bv. een link naar de lijst. */
  anders?: ReactNode;
  compact?: boolean;
}) {
  const t = useT();
  const online = useOnline();
  const offline = offlineGegeven ?? !online;
  return (
    <div
      role={offline ? "status" : "alert"}
      data-testid="laad-fout"
      className={`paneel flex flex-col items-center text-center ${compact ? "px-4 py-5" : "px-5 py-9"}`}
    >
      <span className="mb-3 flex size-14 items-center justify-center rounded-full bg-honing-zacht text-honing-foreground">
        {offline ? (
          <WifiOff className="size-7" aria-hidden />
        ) : (
          <CloudAlert className="size-7" aria-hidden />
        )}
      </span>
      <h2 className="text-sectietitel">
        {offline ? t("Even geen internet") : t("Dit lukte even niet")}
      </h2>
      <p className="mx-auto mt-2 max-w-sm text-base text-muted-foreground">
        {offline
          ? t(
              `Je ziet hier niets omdat ${wat} nog niet op dit toestel staat. Zodra je weer online bent, laadt Foodlo het vanzelf.`,
            )
          : t(`We konden ${wat} niet laden. Dat ligt niet aan jou; je gegevens zijn veilig.`)}
      </p>
      <div className="mt-5 flex w-full max-w-sm flex-col gap-2">
        <Button onClick={opnieuw} className="h-12 text-base">
          <RotateCw aria-hidden /> {t("Opnieuw proberen")}
        </Button>
        {anders}
      </div>
    </div>
  );
}
