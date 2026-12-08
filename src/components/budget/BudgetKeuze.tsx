/**
 * M9-D (D-12) — Twee verschillende weekbudgetten (account en dit toestel): jij kiest. Nooit stil
 * overschrijven. Zelfde patroon als bij allergieën (M2).
 */
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWeekbudgetStand } from "@/hooks/useWeekbudget";
import { euro } from "@/lib/budget";

export function BudgetKeuze() {
  const { verschil, kies } = useWeekbudgetStand();
  if (!verschil) return null;
  const tekst = (b: number | null) => (b === null ? "geen budget" : euro(b));
  return (
    <div
      role="alert"
      data-testid="budget-keuze"
      className="space-y-3 rounded-2xl border-2 border-[var(--honing)] bg-[var(--honing-zacht)] p-4 text-[var(--honing-foreground)]"
    >
      <p className="flex items-start gap-2 text-base font-semibold">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        Je weekbudget is op twee plaatsen anders. Welk wil je houden?
      </p>
      <p className="text-base">
        Op je account: <strong>{tekst(verschil.account)}</strong>. Op dit toestel:{" "}
        <strong>{tekst(verschil.toestel)}</strong>.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="bg-card" onClick={() => kies("account")}>
          Houd {tekst(verschil.account)} (account)
        </Button>
        <Button variant="outline" className="bg-card" onClick={() => kies("toestel")}>
          Houd {tekst(verschil.toestel)} (dit toestel)
        </Button>
      </div>
    </div>
  );
}
