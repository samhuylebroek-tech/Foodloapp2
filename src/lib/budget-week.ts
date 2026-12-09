/**
 * M9 C-10 — Eén tekst voor "wat kost mijn week?": het Week-scherm (WeekBudget) en de assistent
 * ("Vraag Foodlo") tonen hetzelfde getal met hetzelfde label. Het getal zelf komt uit
 * `schatWeek` (budget.ts, de enige kostenbron); hier staan alleen de woorden en de weekdagen.
 */
import { budgetOordeel, euro } from "@/lib/budget";
import type { PrijsHerkomst } from "@/lib/prijzen/herkomst";
import { lokaleDatum } from "@/lib/tijd";

export type WeekKost = { totaal: number; maaltijden: number; nietGeschat: number };

/** Label van een weekschatting: vaste richtprijzen, dus altijd "Schatting". */
export const WEEK_HERKOMST: PrijsHerkomst = { soort: "geschat", bron: "richtprijs" };

/** De zeven dagen van de week die bij `maandag` hoort (begint op zondag als je dat kiest). */
export function weekDagen(maandag: string, startdag: number = 0): string[] {
  const start = new Date(`${maandag}T12:00:00`);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i - (startdag === 6 ? 1 : 0));
    return lokaleDatum(d);
  });
}

/** "Geschatte kost: € 42,10 van € 60,00" — zelfde zin op Week en in de assistent. */
export function weekKostKop(week: Pick<WeekKost, "totaal">, budget: number | null): string {
  return `Geschatte kost: ${euro(week.totaal)}${budget ? ` van ${euro(budget)}` : ""}`;
}

/** "Schatting met vaste richtprijzen, geen winkelprijzen; 1 maaltijd niet geschat." */
export function weekKostBron(week: Pick<WeekKost, "nietGeschat">): string {
  const n = week.nietGeschat;
  return `Schatting met vaste richtprijzen, geen winkelprijzen${
    n ? `; ${n} ${n === 1 ? "maaltijd" : "maaltijden"} niet geschat` : ""
  }.`;
}

/** Hoe het zit tegenover je weekbudget (of null zonder budget). */
export function weekKostOordeel(
  week: Pick<WeekKost, "totaal">,
  budget: number | null,
): string | null {
  if (!budget) return null;
  const o = budgetOordeel(week.totaal, budget);
  if (o.status === "over") return `Je zit ${euro(-o.verschil)} boven je weekbudget.`;
  if (o.status === "bijna") return `Bijna aan je weekbudget: nog ${euro(o.verschil)} over.`;
  return `Nog ongeveer ${euro(o.verschil)} over deze week.`;
}
