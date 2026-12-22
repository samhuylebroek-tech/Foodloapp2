import { TriangleAlert } from "lucide-react";
import type { AllergieOordeel } from "@/lib/veiligheid";

/**
 * Kort label op een receptkaart: mogelijk allergeen, of niet te controleren (geen
 * ingrediënten). Het oordeel komt altijd uit de vaste regels van veiligheid.ts, nooit uit AI.
 * Gebruikt op Ontdek en (sinds de A-Z-test van 21 dec 2026) ook op je eigen Recepten.
 */
export function AllergieLabel({ oordeel }: { oordeel: AllergieOordeel | null }) {
  if (!oordeel || (oordeel.status !== "allergeen" && oordeel.status !== "onbekend")) return null;
  const tekst =
    oordeel.status === "allergeen"
      ? `Mogelijk ${oordeel.treffers.map((t) => t.naam.toLowerCase()).join(", ")}`
      : "Niet gecontroleerd op allergieën";
  return (
    <p
      className="flex items-start gap-1 text-[0.9rem] font-semibold text-[oklch(0.42_0.1_55)] dark:text-[oklch(0.85_0.09_75)]"
      data-testid="allergie-label"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{tekst}</span>
    </p>
  );
}
