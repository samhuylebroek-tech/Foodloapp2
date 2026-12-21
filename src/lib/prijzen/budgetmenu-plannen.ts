/**
 * M10-B (DEEL 3C/4D) — "Zet dit menu in mijn weekmenu" vanaf /budget.
 *
 * - Recepten uit de Foodlo-keuken worden eerst naar je eigen recepten gekopieerd (met de bron
 *   "Foodlo-keuken" in de labels, zie `voegToeAanMijnRecepten`), zodat lijst, kost en kookstand
 *   met je eigen kopie werken. Eigen recepten blijven wat ze zijn.
 * - Elk gerecht komt op de eerstvolgende vrije avond (vanaf `vanaf`, binnen 14 dagen). Een avond
 *   waarop al iets staat, slaat Foodlo over: er wordt nooit iets stil overschreven.
 * - Het weekmenu en de lijst gaan samen mee (`wijzigMenu`), met één "Ongedaan maken" dat ook de
 *   nieuwe kopieën weer weghaalt.
 */
import { supabase } from "@/integrations/supabase/client";
import {
  lijstUitleg,
  planErbij,
  planSamen,
  wijzigMenu,
  type LijstEffect,
} from "@/lib/kringloop-db";
import type { PlanKandidaat } from "@/lib/planner/engine";
import { bewaarInKookboek } from "@/lib/planner/bronnen-db";

export const PLAN_MOMENT = "avondeten";
export const ZOEK_DAGEN = 14;

/** YYYY-MM-DD + n dagen (lokale kalender, geen tijdzoneverschuiving). */
export function plusDag(datum: string, n: number): string {
  const [j, m, d] = datum.split("-").map(Number) as [number, number, number];
  const x = new Date(j, m - 1, d + n, 12);
  return x.toLocaleDateString("sv-SE");
}

/**
 * De eerste `aantal` vrije avonden vanaf `vanaf` (inclusief), binnen `ZOEK_DAGEN`. Bezette
 * avonden worden overgeslagen. Minder vrije avonden dan gerechten → een kortere lijst (eerlijk).
 */
export function vrijeAvonden(vanaf: string, aantal: number, bezet: ReadonlySet<string>): string[] {
  const uit: string[] = [];
  for (let i = 0; i < ZOEK_DAGEN && uit.length < aantal; i++) {
    const d = plusDag(vanaf, i);
    if (!bezet.has(d)) uit.push(d);
  }
  return uit;
}

export type BudgetmenuRecept = { id: string; title: string; bron: "eigen" | "catalogus" };

/** Wat er gepland wordt (puur, testbaar): per gerecht een datum, of "geen plaats". */
export function planVoorstel(
  recepten: readonly BudgetmenuRecept[],
  vanaf: string,
  bezet: ReadonlySet<string>,
): { gepland: { recept: BudgetmenuRecept; datum: string }[]; geenPlaats: BudgetmenuRecept[] } {
  const datums = vrijeAvonden(vanaf, recepten.length, bezet);
  return {
    gepland: datums.map((datum, i) => ({ recept: recepten[i]!, datum })),
    geenPlaats: recepten.slice(datums.length),
  };
}

/** Tekst voor de bevestiging, in gewone taal. */
export function planUitleg(o: {
  gepland: number;
  geenPlaats: number;
  overgeslagen: number;
  nieuw: number;
  effect: LijstEffect | null;
}): string {
  const delen = [
    o.gepland === 1
      ? "1 gerecht staat in je weekmenu"
      : `${o.gepland} gerechten staan in je weekmenu`,
  ];
  if (o.overgeslagen)
    delen.push(
      `${o.overgeslagen} ${o.overgeslagen === 1 ? "avond was" : "avonden waren"} al gepland en ${o.overgeslagen === 1 ? "bleef" : "bleven"} zoals ze ${o.overgeslagen === 1 ? "was" : "waren"}`,
    );
  if (o.geenPlaats)
    delen.push(
      `${o.geenPlaats} ${o.geenPlaats === 1 ? "gerecht kreeg" : "gerechten kregen"} geen vrije avond in de komende ${ZOEK_DAGEN} dagen`,
    );
  if (o.nieuw)
    delen.push(
      `${o.nieuw} ${o.nieuw === 1 ? "recept" : "recepten"} uit de Foodlo-keuken in je kookboek gezet`,
    );
  const lijst = o.effect ? lijstUitleg(o.effect) : "";
  delen.push(lijst || "lijst: niets veranderd");
  return delen.join(" · ");
}

/**
 * Zet de gerechten in je eigen weekmenu (niet het gezinsmenu). Gooit een fout als het niet lukt;
 * dan is er niets veranderd (kopieën en plannen worden teruggedraaid).
 */
export async function zetBudgetmenuInWeek(o: {
  userId: string;
  recepten: readonly BudgetmenuRecept[];
  vanaf: string;
  personen: number;
}): Promise<{
  gepland: { recept: BudgetmenuRecept; datum: string }[];
  geenPlaats: BudgetmenuRecept[];
  overgeslagen: number;
  nieuw: number;
  effect: LijstEffect;
  tekst: string;
  herstel: () => Promise<void>;
}> {
  const tot = plusDag(o.vanaf, ZOEK_DAGEN - 1);
  const { data, error } = await supabase
    .from("meal_plan")
    .select("plan_date")
    .eq("user_id", o.userId)
    .is("group_id", null)
    .eq("meal_type", PLAN_MOMENT)
    .gte("plan_date", o.vanaf)
    .lte("plan_date", tot);
  if (error) throw error;
  const bezet = new Set((data ?? []).map((r) => r.plan_date as string));
  const voorstel = planVoorstel(o.recepten, o.vanaf, bezet);
  // Hoeveel bezette avonden lagen tussen de eerste en de laatste geplande avond?
  const laatste = voorstel.gepland.at(-1)?.datum;
  const overgeslagen = laatste
    ? [...bezet].filter((d) => d >= o.vanaf && d <= laatste).length
    : bezet.size;
  if (!voorstel.gepland.length)
    return {
      ...voorstel,
      overgeslagen,
      nieuw: 0,
      effect: { erbij: 0, minder: 0, weg: 0 },
      tekst: planUitleg({
        gepland: 0,
        geenPlaats: voorstel.geenPlaats.length,
        overgeslagen,
        nieuw: 0,
        effect: null,
      }),
      herstel: async () => undefined,
    };
  const kandidaten = voorstel.gepland.map(
    ({ recept }) =>
      ({ id: recept.id, title: recept.title, bron: { soort: recept.bron } }) as PlanKandidaat,
  );
  const kopie = await bewaarInKookboek(o.userId, kandidaten);
  let r: Awaited<ReturnType<typeof wijzigMenu>>;
  try {
    r = await wijzigMenu(
      o.userId,
      planSamen(
        voorstel.gepland.map(({ recept, datum }) =>
          planErbij({
            userId: o.userId,
            recipeId: kopie.ids.get(recept.id) ?? recept.id,
            datum,
            moment: PLAN_MOMENT,
            personen: o.personen,
          }),
        ),
      ),
    );
  } catch (fout) {
    await kopie.herstel().catch(() => undefined);
    throw fout;
  }
  return {
    ...voorstel,
    overgeslagen,
    nieuw: kopie.nieuw,
    effect: r.effect,
    tekst: planUitleg({
      gepland: voorstel.gepland.length,
      geenPlaats: voorstel.geenPlaats.length,
      overgeslagen,
      nieuw: kopie.nieuw,
      effect: r.effect,
    }),
    herstel: async () => {
      await r.herstel();
      await kopie.herstel();
    },
  };
}
