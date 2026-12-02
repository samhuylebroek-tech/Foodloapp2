/**
 * "Laat Foodlo kiezen" (weekvoorstel) via de ene planning-engine (P1, BUG-152-rest).
 *
 * Zelfde vorm en gedrag als het oude `kiesUitEigen`:
 * - per dag één gerecht uit je eigen (al veilig gefilterde) recepten;
 * - weekdoelen (x vlees, x vis, x vegetarisch): een dag zonder eigen wens vult het doel aan
 *   dat het verst achterloopt; een eigen wens per dag gaat voor;
 * - de kooktijd van de dag is een zachte regel (te lang = lager), geen filter;
 * - "over" = overslaan; wat al vastligt (`vast`) blijft; eerder getoond (`uitgesloten`) niet
 *   opnieuw; recent gemaakt = lager.
 * Nieuw via de engine: dezelfde harde filters als overal (veiligheid, moment: geen
 * ontbijtgerecht als avondeten, herhaling binnen 7 dagen) en dezelfde score (variatie,
 * overlap, seizoen, sterren …). Deterministisch, geen AI.
 */
import type { Dieet } from "@/lib/kennismaking";
import type { Recipe } from "@/lib/types";
import {
  minutenVan,
  soortVan,
  type DagRegel,
  type Soortkeuze,
  type Weekdoelen,
} from "@/lib/weekmenu-voorstel";
import { stelMenuSamen, type Filter, type PlanKandidaat } from "./engine";

export function kiesViaEngine(opts: {
  recepten: Recipe[];
  ingredienten: Record<string, string[]>;
  regels: DagRegel[];
  doelen: Weekdoelen;
  vermijd: string;
  recentPerRecept?: Record<string, string>;
  vast?: Record<string, string>;
  uitgesloten?: Record<string, string[]>;
  /** Je eigen regels (dubbel met de voorfilter, bewust). */
  allergieen?: readonly string[];
  dieet?: Dieet | undefined;
  /**
   * Op vraag van de gebruiker ("Mag een gerecht twee keer in de week"): de regel "niet twee keer
   * binnen 7 dagen" versoepelen. Nooit veiligheid of mee-eters.
   */
  ookHerhaling?: boolean;
}): LaatKiezenKeuze[] {
  const perId = new Map(opts.recepten.map((r) => [r.id, r]));
  const kandidaten: PlanKandidaat[] = opts.recepten.map((r) => ({
    id: r.id,
    title: r.title,
    minuten: minutenVan(r),
    category: r.category ?? null,
    tags: r.tags ?? [],
    ingredienten: opts.ingredienten[r.id] ?? [],
  }));
  const soort = new Map(
    opts.recepten.map((r) => [r.id, soortVan(r, opts.ingredienten[r.id] ?? [])]),
  );
  const nogNodig = { ...opts.doelen };
  const gekozen: { datum: string; recipeId: string }[] = [];
  for (const [sleutel, id] of Object.entries(opts.vast ?? {}))
    gekozen.push({ datum: sleutel.split("|")[0]!, recipeId: id });
  const uitkomst = new Map<string, Recipe | null>();
  // Waarom een dag leeg bleef (de filter waarna niets overbleef), voor een eerlijke uitleg.
  const waaromLeeg = new Map<string, Filter>();
  // Dagen met een eigen wens eerst (moeilijkst in te vullen), daarna in datumvolgorde.
  const volgorde = [...opts.regels].sort(
    (a, b) => Number(!!b.soort) - Number(!!a.soort) || a.datum.localeCompare(b.datum),
  );
  for (const regel of volgorde) {
    const sleutel = `${regel.datum}|${regel.moment}`;
    if (regel.over) {
      uitkomst.set(sleutel, null);
      continue;
    }
    const vastId = opts.vast?.[sleutel];
    if (vastId) {
      uitkomst.set(sleutel, perId.get(vastId) ?? null);
      continue;
    }
    let gewenst: Soortkeuze = regel.soort;
    if (!gewenst) {
      const open = (["vis", "vlees", "vega"] as const).filter((s) => nogNodig[s] > 0);
      gewenst = open.length
        ? ([...open].sort((a, b) => nogNodig[b] - nogNodig[a])[0] ?? null)
        : null;
    }
    const menu = stelMenuSamen({
      dagen: [
        {
          datum: regel.datum,
          moment: regel.moment === "maaltijd" ? undefined : regel.moment,
          maxMinuten: regel.maxMinuten,
          soort: gewenst,
        },
      ],
      kandidaten,
      allergieen: opts.allergieen,
      dieet: opts.dieet,
      vermijd: opts.vermijd,
      // Kooktijd is hier een zachte regel, zoals vroeger.
      versoepel: opts.ookHerhaling ? ["tijd", "herhaling"] : ["tijd"],
      alGepland: new Set(gekozen.map((g) => g.recipeId)),
      vast: gekozen,
      uitgesloten: opts.uitgesloten,
      geschiedenis: {
        laatst: opts.recentPerRecept ?? {},
        komend: new Set(),
        minutenPerWeekdag: {},
      },
    });
    const dagUitkomst = menu.dagen[0];
    const id = dagUitkomst?.keuze?.id ?? null;
    if (!id && dagUitkomst?.status === "leeg" && dagUitkomst.krapste)
      waaromLeeg.set(sleutel, dagUitkomst.krapste);
    const recept = id ? (perId.get(id) ?? null) : null;
    if (recept) {
      gekozen.push({ datum: regel.datum, recipeId: recept.id });
      const s = soort.get(recept.id)!;
      if (nogNodig[s] > 0) nogNodig[s] -= 1;
    }
    uitkomst.set(sleutel, recept);
  }
  return opts.regels.map((r) => {
    const sleutel = `${r.datum}|${r.moment}`;
    const recept = uitkomst.get(sleutel) ?? null;
    return {
      datum: r.datum,
      moment: r.moment,
      recept,
      waaromLeeg: recept || r.over ? null : (waaromLeeg.get(sleutel) ?? null),
    };
  });
}

export type LaatKiezenKeuze = {
  datum: string;
  moment: string;
  recept: Recipe | null;
  /** Alleen bij een lege dag: de filter waarna niets overbleef (bv. "herhaling"). */
  waaromLeeg: Filter | null;
};
