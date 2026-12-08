/**
 * M9-D (D-07) — Vanuit Lijst: "Neem je lijst mee naar de winkel" (kopiëren, delen, afdrukken,
 * webwinkel). Eigen component, zodat het grote lijstscherm alleen een knop en dit blad krijgt.
 */
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { LijstOverdragen } from "@/components/winkel/LijstOverdragen";
import type { CategorieId } from "@/lib/categorie";
import type { OverdrachtRegel } from "@/lib/supermarkt/overdracht";

export function MeenemenSheet({
  open,
  onSluit,
  titel,
  regels,
  volgorde,
  correcties,
}: {
  open: boolean;
  onSluit: () => void;
  titel: string;
  regels: readonly OverdrachtRegel[];
  volgorde: readonly CategorieId[];
  correcties: Record<string, CategorieId>;
}) {
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onSluit()}>
      <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-2xl">
        <SheetHeader>
          <SheetTitle>Lijst meenemen</SheetTitle>
          <SheetDescription>
            {regels.length} {regels.length === 1 ? "product" : "producten"} nog te kopen, per
            afdeling in de volgorde van je winkel.
          </SheetDescription>
        </SheetHeader>
        <div className="mt-4 pb-4">
          <LijstOverdragen
            titel={titel}
            regels={regels}
            volgorde={volgorde}
            correcties={correcties}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
