/**
 * Weekbudget van de aangemelde gebruiker: op het account (planprofiel, voorstel 0013) en, als
 * terugval, op dit toestel. Bewaren schrijft beide, zodat wissen ook echt wist.
 *
 * M9-D (D-12): één bron zonder stil overschrijven. Zie `beslisWeekbudget` in budget-bron.ts:
 * het account wint niet stil van een bedrag dat je hier (offline) wijzigde; bij een echt
 * verschil kies je zelf (`verschil` + `kies`).
 */
import { useEffect, useSyncExternalStore } from "react";
import { useAuth } from "@/hooks/useAuth";
import { usePlanProfiel } from "@/hooks/usePlanProfiel";
import { BUDGET_GEWIJZIGD, leesWeekbudget, zetWeekbudget } from "@/lib/budget";
import {
  beslisWeekbudget,
  leesBudgetBasis,
  zetBudgetBasis,
  type BudgetBesluit,
} from "@/lib/budget-bron";

function abonneer(melding: () => void) {
  window.addEventListener(BUDGET_GEWIJZIGD, melding);
  window.addEventListener("storage", melding);
  return () => {
    window.removeEventListener(BUDGET_GEWIJZIGD, melding);
    window.removeEventListener("storage", melding);
  };
}

// Meerdere schermdelen gebruiken deze hook tegelijk: één synchronisatie per stand.
const bezig = new Set<string>();

export type WeekbudgetStand = {
  budget: number | null;
  zet: (bedrag: number | null) => void;
  /** Er is een verschil tussen account en dit toestel: de gebruiker moet kiezen. */
  verschil: BudgetBesluit["verschil"] | null;
  kies: (welk: "account" | "toestel") => void;
  opslag: "account" | "toestel";
  laden: boolean;
};

export function useWeekbudgetStand(): WeekbudgetStand {
  const { user } = useAuth();
  const id = user?.id ?? null;
  const plan = usePlanProfiel();
  const toestel = useSyncExternalStore(
    abonneer,
    () => leesWeekbudget(id),
    () => null,
  );
  const basis = useSyncExternalStore(
    abonneer,
    () => leesBudgetBasis(id),
    () => undefined,
  );
  const account = plan.profiel.weekbudget ?? null;
  const besluit: BudgetBesluit = plan.laden
    ? { budget: plan.opslag === "account" ? (account ?? toestel) : toestel, actie: "geen" }
    : beslisWeekbudget({ opslag: plan.opslag, account, toestel, basis });
  const bewaarAccount = plan.bewaar;

  useEffect(() => {
    if (!id || plan.laden || plan.opslag !== "account") return;
    const stand = `${id}:${besluit.actie}:${account}:${toestel}`;
    if (besluit.actie === "naarToestel") {
      zetBudgetBasis(id, account);
      if (toestel !== account) zetWeekbudget(id, account);
      else window.dispatchEvent(new Event(BUDGET_GEWIJZIGD));
    } else if (besluit.actie === "naarAccount" && !bezig.has(stand)) {
      bezig.add(stand);
      void bewaarAccount({ weekbudget: toestel })
        .then(() => {
          zetBudgetBasis(id, toestel);
          window.dispatchEvent(new Event(BUDGET_GEWIJZIGD));
        })
        .catch(() => undefined)
        .finally(() => bezig.delete(stand));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, plan.laden, plan.opslag, besluit.actie, account, toestel]);

  function zet(b: number | null) {
    if (!id) return;
    zetWeekbudget(id, b);
    if (plan.opslag === "account")
      void plan
        .bewaar({ weekbudget: b })
        .then(() => {
          zetBudgetBasis(id, b);
          window.dispatchEvent(new Event(BUDGET_GEWIJZIGD));
        })
        .catch(() => undefined);
  }

  return {
    budget: besluit.budget,
    zet,
    verschil: besluit.actie === "keuze" ? (besluit.verschil ?? null) : null,
    kies: (welk) => {
      if (!besluit.verschil) return;
      zet(welk === "account" ? besluit.verschil.account : besluit.verschil.toestel);
    },
    opslag: plan.opslag,
    laden: plan.laden,
  };
}

export function useWeekbudget(): [number | null, (bedrag: number | null) => void] {
  const s = useWeekbudgetStand();
  return [s.budget, s.zet];
}
