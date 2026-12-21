/**
 * P1 Slimme planner — "Stel mijn week samen" (Week) en "Maak mijn week goedkoper".
 *
 * 1. Weekcontext: per dag wie meeëet, "Weinig tijd", "Niet thuis", "Feestelijk", "Restjesdag";
 *    welke dagen, 1 of 2 weken, welke maaltijdmomenten. Budget en prijzen staan erbij.
 * 2. Voorstel: per dag een gerecht met waarom, porties en kost; "Goedkoper", "Sneller",
 *    "Past beter" via dezelfde engine en dezelfde veiligheidscontrole.
 * 3. "Bewaar dit menu": alles in één keer via wijzigMenu (lijst gaat mee), één "Ongedaan maken".
 *    Wat al gepland staat, wordt alleen vervangen na een uitdrukkelijke bevestiging.
 *
 * Gezinsleden waarvan je de gegevens niet mag lezen: de server beoordeelt elk gekozen gerecht
 * (alleen waar/onwaar); een afgekeurd gerecht valt weg en Foodlo kiest opnieuw.
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, Loader2, ShieldCheck, Wand2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { PageSkeleton } from "@/components/PageSkeleton";
import { EmptyState } from "@/components/EmptyState";
import {
  DagContextKaart,
  DagVoorstelKaart,
  LegeDagenSamenvatting,
  MenuSamenvatting,
  RestjesdagVoorstel,
  type DagInstelling,
} from "@/components/planner/SlimmePlanner";
import { datumTekst, labelVoor, maandagVan } from "@/components/planner/gedeeld";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useWeerFactor } from "@/hooks/useWeer";
import { useAanvulKandidaten, useKandidaten, usePlannerGegevens } from "@/hooks/usePlannerGegevens";
import { leesAanvullen, zetAanvullen } from "@/lib/planner/aanvullen";
import { telNieuw } from "@/lib/planner/bronnen";
import { bewaarInKookboek } from "@/lib/planner/bronnen-db";
import { Switch } from "@/components/ui/switch";
import { useMaaltijdEters } from "@/hooks/useMaaltijdEters";
import { usePlanProfiel } from "@/hooks/usePlanProfiel";
import { useVoorstelEters } from "@/hooks/useVoorstelEters";
import { useWeekbudget } from "@/hooks/useWeekbudget";
import { euro } from "@/lib/budget";
import { vatSamen } from "@/lib/intelligentie/geschiedenis";
import { nietTonenLijst } from "@/lib/intelligentie/niet-nu";
import { restjesOpDag, restjeVeilig } from "@/lib/intelligentie/restjes";
import { restjesdagVoorstel } from "@/lib/intelligentie/restjes-week";
import { useRestjes } from "@/hooks/useRestjes";
import { leesKennismaking, standaardPersonen } from "@/lib/kennismaking";
import {
  lijstUitleg,
  planErbij,
  zetGeplandOpLijst,
  planSamen,
  planVervang,
  wijzigMenu,
  type PlanUitvoering,
} from "@/lib/kringloop-db";
import { etersVoorMaaltijd, metEigenRegels } from "@/lib/maaltijd-eters";
import {
  alternatief,
  ALTERNATIEF_LABEL,
  filterVoorDag,
  GEEN_ALTERNATIEF,
  houdBinnenBudget,
  keuzeVoor,
  legeDagUitleg,
  maakGoedkoper,
  menuUit,
  sleutelVan,
  stelMenuSamen,
  vervangDag,
  type AlternatiefSoort,
  type DagKeuze,
  type Filter,
  type MenuVoorstel,
  type PlanContext,
  type PlanDag,
  type PlanKandidaat,
  VARIATIE_DAGEN,
} from "@/lib/planner/engine";
import { lokaleDatum } from "@/lib/tijd";
import { serverOordeel } from "@/lib/voeding-db";
import type { EtersContext } from "@/lib/voorstel-eters";
import { useVoorkeuren } from "@/lib/voorkeuren";
import { useVastePlekPast } from "@/hooks/useVastePlekPast";

type Zoek = { goedkoper?: 1; week?: string; eerste?: 1 };

export const Route = createFileRoute("/week-samenstellen")({
  validateSearch: (s: Record<string, unknown>): Zoek => ({
    ...(s["goedkoper"] === 1 || s["goedkoper"] === "1" ? { goedkoper: 1 as const } : {}),
    ...(typeof s["week"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["week"])
      ? { week: s["week"] }
      : {}),
    // M1: vanuit "Je eerste week": meteen het voorstel, 7 dagen vanaf vandaag, daarna Vandaag.
    ...(s["eerste"] === 1 || s["eerste"] === "1" ? { eerste: 1 as const } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Stel je week samen – Foodlo" },
      {
        name: "description",
        content: "Foodlo stelt je weekmenu samen voor wie meeëet, met je tijd en je budget.",
      },
    ],
  }),
  component: WeekSamenstellenPagina,
});

type Bestaand = {
  id: string;
  plan_date: string;
  meal_type: string;
  recipe_id: string | null;
  custom_title: string | null;
  personen: number | null;
};

const MOMENT_LABEL: Record<string, string> = {
  ontbijt: "Ontbijt",
  middageten: "Middageten",
  avondeten: "Avondeten",
  maaltijd: "Eten",
};

function plusDagen(datum: string, n: number) {
  const d = new Date(`${datum}T12:00:00`);
  d.setDate(d.getDate() + n);
  return datumTekst(d);
}

function WeekSamenstellenPagina() {
  const { goedkoper, week, eerste } = Route.useSearch();
  return (
    <AppShell
      terug={{ to: "/planner", label: "Terug naar Week" }}
      title={
        goedkoper ? "Maak je week goedkoper" : eerste ? "Je eerste week" : "Stel je week samen"
      }
      ondertitel={
        goedkoper
          ? "Foodlo zoekt goedkopere gerechten die voor iedereen passen."
          : "Foodlo stelt een menu voor; jij kijkt het na."
      }
    >
      {/* WCAG 2.4.11 (M5): wat focus of scroll krijgt, schuift niet onder de vaste knop onderaan. */}
      <div className="mx-auto max-w-3xl space-y-6 pb-8 [&_a]:scroll-mb-48 [&_button]:scroll-mb-48 [&_input]:scroll-mb-48">
        {goedkoper ? <Goedkoper week={week} /> : <Samenstellen week={week} eerste={!!eerste} />}
      </div>
    </AppShell>
  );
}

/**
 * Serveroordeel voor gezinsleden waarvan je de gegevens niet mag lezen: alleen voor de
 * gerechten die gekozen zijn. Geeft de oordelen en of er nog gecontroleerd wordt.
 */
function useServerControle(nietLeesbaar: readonly string[], gekozen: readonly string[]) {
  const [server, setServer] = useState<Record<string, Map<string, boolean>>>({});
  const open = nietLeesbaar.length ? gekozen.filter((id) => !server[id]) : [];
  const sleutel = open.join(",");
  useEffect(() => {
    if (!sleutel) return;
    let weg = false;
    void Promise.all(
      sleutel
        .split(",")
        .map(async (id) => [id, await serverOordeel(id, [...nietLeesbaar])] as const),
    ).then((paren) => {
      if (!weg) setServer((s) => ({ ...s, ...Object.fromEntries(paren) }));
    });
    return () => {
      weg = true;
    };
  }, [sleutel, nietLeesbaar]);
  return { server, bezig: open.length > 0 };
}

// ---------------------------------------------------------------- samenstellen

function Samenstellen({ week, eerste = false }: { week: string | undefined; eerste?: boolean }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { momenten, weekmenu } = useVoorkeuren();
  const plan = usePlanProfiel();
  // BUG-205: met grote tekst op een klein scherm staat de hoofdknop gewoon in de pagina.
  const vastePlek = useVastePlekPast();
  const [budget] = useWeekbudget();
  const g = usePlannerGegevens();
  const alleRestjes = useRestjes();
  const eigenKandidaten = useKandidaten(g);
  // A-001: je kookboek eerst; de Foodlo-keuken en makers die je volgt vullen aan.
  const [aanvullen, setAanvullenStaat] = useState(() => leesAanvullen(user?.id));
  const setAanvullen = (aan: boolean) => {
    setAanvullenStaat(aan);
    if (user) zetAanvullen(user.id, aan);
  };
  const extra = useAanvulKandidaten(
    useMemo(() => g.recepten.map((r) => r.title), [g.recepten]),
    aanvullen,
  );
  const kandidaten = useMemo(
    () => [...eigenKandidaten, ...extra.kandidaten],
    [eigenKandidaten, extra.kandidaten],
  );
  const huis = useVoorstelEters({});
  const mee = useMaaltijdEters([]);
  const vandaag = lokaleDatum();
  // Fase 7: weer (alleen de eerstvolgende dagen) en seizoen als zachte factor; uit te zetten.
  const weerF = useWeerFactor();
  const ditMaandag = datumTekst(maandagVan(new Date()));
  const [start, setStart] = useState<string>(() =>
    week && week >= ditMaandag ? week : ditMaandag,
  );
  const [weken, setWeken] = useState<1 | 2>(1);
  const hoofd = momenten.includes("avondeten") ? "avondeten" : (momenten.at(-1) ?? "avondeten");
  const extraMomenten = momenten.filter((m) => m !== hoofd && m !== "maaltijd");
  const [gekozenMomenten, setGekozenMomenten] = useState<string[]>([hoofd]);
  useEffect(() => setGekozenMomenten((m) => (m.length ? m : [hoofd])), [hoofd]);
  const dagen = useMemo(
    () =>
      Array.from({ length: 7 * weken }, (_, i) => plusDagen(start, i)).filter((d) => d >= vandaag),
    [start, weken, vandaag],
  );
  const eind = plusDagen(start, 7 * weken - 1);

  const { data: bestaand = [] } = useQuery({
    queryKey: ["planner-bestaand", user?.id, start, eind],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("meal_plan")
        .select("id, plan_date, meal_type, recipe_id, custom_title, personen")
        .eq("user_id", user!.id)
        .is("group_id", null)
        .gte("plan_date", start)
        .lte("plan_date", eind);
      if (error) throw error;
      return (data ?? []) as Bestaand[];
    },
  });
  const titelVan = (b: Bestaand) =>
    b.custom_title ?? g.recepten.find((r) => r.id === b.recipe_id)?.title ?? "een maaltijd";
  const bestaandOp = (datum: string, moment: string) =>
    bestaand.find((b) => b.plan_date === datum && b.meal_type === moment) ?? null;

  const [inst, setInst] = useState<Record<string, DagInstelling>>({});
  const instVoor = (datum: string): DagInstelling =>
    inst[datum] ?? { aan: !bestaandOp(datum, hoofd), eters: null, chips: [] };
  const zetDag = (datum: string, deel: Partial<DagInstelling>) =>
    setInst((o) => ({ ...o, [datum]: { ...instVoor(datum), ...deel } }));

  const [stap, setStap] = useState<"context" | "voorstel" | "bewaard">(
    eerste ? "voorstel" : "context",
  );
  const [seed, setSeed] = useState(1);
  const [eerder, setEerder] = useState<Record<string, string[]>>({});
  const [versoepel, setVersoepel] = useState<Filter[]>([]);
  const [wissels, setWissels] = useState<Record<string, DagKeuze>>({});
  const [getoond, setGetoond] = useState<Record<string, string[]>>({});
  const [meldingen, setMeldingen] = useState<Record<string, string>>({});
  /** M10-B: per dag wat er vóór de laatste wissel stond (null = Foodlo's eigen keuze), voor "Zet terug". */
  const [terug, setTerug] = useState<Record<string, DagKeuze | null>>({});
  /** M10-B: "Houd me binnen mijn budget" — uitkomst en de wissels van vóór die stap. */
  const [budgetStap, setBudgetStap] = useState<{
    tekst: string;
    binnen: boolean;
    vorige: Record<string, DagKeuze>;
  } | null>(null);
  const [bevestigVervang, setBevestigVervang] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [resultaat, setResultaat] = useState<string | null>(null);
  /** A-004: wat bewaard werd en verder dan 7 dagen vooruit ligt (de lijst volgt pas later). */
  const [later, setLater] = useState<{ plan_date: string; recipe_id: string }[]>([]);
  const [laterStand, setLaterStand] = useState<"vraag" | "bezig" | "klaar" | "nee">("vraag");

  const kennis = leesKennismaking(user?.id);
  const ik = huis.leden.find((l) => l.user_id === user?.id) ?? null;
  const voeding = useMemo(
    () => metEigenRegels(huis.voeding, ik, user?.id, kennis),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [huis.voeding, ik, user?.id, kennis.allergieen.join(","), kennis.dieet],
  );
  const nietLeesbaar = useMemo(
    () => huis.leden.filter((l) => !voeding.get(l.id) && l.user_id !== user?.id).map((l) => l.id),
    [huis.leden, voeding, user?.id],
  );

  const planDagen: (PlanDag & { etersIds: string[] })[] = useMemo(
    () =>
      dagen
        .filter((d) => instVoor(d).aan)
        .flatMap((datum) =>
          gekozenMomenten.map((moment) => {
            const i = instVoor(datum);
            const wd = String((new Date(`${datum}T12:00:00`).getDay() + 6) % 7);
            const pd = weekmenu.perDag?.[wd];
            const eters = huis.leden.length ? etersVoorMaaltijd(huis.leden, i.eters) : [];
            return {
              datum,
              moment,
              eters: null as EtersContext | null,
              etersIds: eters.map((e) => e.id),
              personen: (eters.length || standaardPersonen(kennis)) + (i.gasten ?? 0),
              maxMinuten: moment === hoofd ? pd?.maxMinuten || weekmenu.maxMinuten || 0 : 0,
              chips: i.chips,
              soort: moment === hoofd ? (pd?.soort ?? null) : null,
              weer: weerF.weer && datum <= plusDagen(vandaag, 2) ? weerF.weer : null,
            };
          }),
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      dagen,
      inst,
      gekozenMomenten,
      huis.leden,
      weekmenu,
      hoofd,
      bestaand,
      weerF.weer?.temp,
      weerF.weer?.regen,
    ],
  );

  // Wat al vastligt in deze periode en niet vervangen wordt: niet opnieuw voorstellen.
  const vervangen = new Set(planDagen.map((d) => sleutelVan(d)));
  const blijft = bestaand.filter(
    (b) => b.recipe_id && !vervangen.has(`${b.plan_date}|${b.meal_type}`),
  );

  const [gekozenIds, setGekozenIds] = useState<string[]>([]);
  const controle = useServerControle(nietLeesbaar, gekozenIds);

  const ctx: PlanContext | null = useMemo(() => {
    if (!g.klaar || !g.bronnen) return null;
    const v = plan.voorraadniveau === "basis" ? plan.profiel.basisvoorraad : g.bronnen.voorraad;
    return {
      dagen: planDagen.map((d) => ({
        ...d,
        eters: huis.leden.length
          ? {
              eters: huis.leden.filter((l) => d.etersIds.includes(l.id)),
              voeding,
              kijkerId: user?.id,
              server: controle.server,
            }
          : null,
      })),
      kandidaten,
      allergieen: kennis.allergieen,
      dieet: kennis.dieet,
      vermijd: weekmenu.vermijd ?? "",
      nietNu: nietTonenLijst(user?.id),
      apparatuur: plan.apparatuur,
      kookervaring: plan.kookervaring,
      voorraad: v,
      oudInHuis: plan.voorraadniveau === "basis" ? [] : g.bronnen.oudInHuis,
      onlangsGekocht: g.bronnen.onlangsGekocht,
      geschiedenis: vatSamen(
        g.bronnen.plan,
        Object.fromEntries(kandidaten.map((k) => [k.id, k.minuten])),
        vandaag,
      ),
      sterren: g.bronnen.sterren,
      favorieten: g.bronnen.favorieten,
      budget,
      alGepland: new Set(blijft.map((b) => b.recipe_id!)),
      vast: blijft.map((b) => ({ datum: b.plan_date, recipeId: b.recipe_id! })),
      // A-010: je vorige weken (tot 3 weken terug) tellen mee voor variatie.
      verleden: g.bronnen.plan
        .filter(
          (p) =>
            p.recipe_id && p.plan_date < start && p.plan_date >= plusDagen(start, -VARIATIE_DAGEN),
        )
        .map((p) => ({ datum: p.plan_date, recipeId: p.recipe_id! })),
      versoepel,
      seed,
      eerderGetoond: eerder,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    g.klaar,
    g.bronnen,
    planDagen,
    kandidaten,
    voeding,
    controle.server,
    plan.apparatuur,
    plan.kookervaring,
    plan.voorraadniveau,
    budget,
    versoepel,
    seed,
    eerder,
    bestaand,
    start,
  ]);

  const menu: MenuVoorstel | null = useMemo(() => {
    if (!ctx || stap === "context") return null;
    let m = stelMenuSamen(ctx);
    // Eigen wissels (Goedkoper / Sneller / Past beter) blijven staan zolang ze veilig zijn.
    m.dagen.forEach((d, i) => {
      const w = wissels[sleutelVan(d)];
      if (!w) return;
      const dag = ctx.dagen[i]!;
      if (
        filterVoorDag({ ...ctx, versoepel: ["herhaling", ...ctx.versoepel!] }, dag).over.some(
          (k) => k.id === w.id,
        )
      )
        m = vervangDag(m, i, w, ctx.budget);
    });
    return m;
  }, [ctx, stap, wissels]);

  // A-010: een restjesdag voorstellen als je restjes hebt die op een geplande dag nog goed zijn
  // (zelfde veiligheidsregel als op Vandaag: met allergieën of dieet alleen bekende, veilige).
  const restjesdag = useMemo(() => {
    const veilig = alleRestjes.filter((r) =>
      restjeVeilig(r, r.receptId ? g.bronnen?.ingredienten[r.receptId] : undefined, kennis),
    );
    return restjesdagVoorstel(
      veilig,
      dagen
        .filter((d) => instVoor(d).aan && !instVoor(d).chips.includes("niet-thuis"))
        .map((d) => ({ datum: d, restjesdag: instVoor(d).chips.includes("restjes") })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alleRestjes, g.bronnen, dagen, inst, bestaand, kennis.allergieen.join(","), kennis.dieet]);
  const kiesRestjesdag = () => {
    if (!restjesdag) return;
    const i = instVoor(restjesdag.datum);
    zetDag(restjesdag.datum, { aan: true, chips: [...i.chips, "restjes"] });
    toast.success(`${labelVoor(restjesdag.datum)} is een restjesdag.`, {
      action: {
        label: "Ongedaan maken",
        onClick: () => zetDag(restjesdag.datum, i),
      },
    });
  };
  const restjesdagKaart = restjesdag ? (
    <RestjesdagVoorstel
      datum={restjesdag.datum}
      restjes={restjesdag.restjes}
      onKies={kiesRestjesdag}
    />
  ) : null;

  const ids = menu?.dagen.map((d) => d.keuze?.id).filter((x): x is string => !!x) ?? [];
  const idSleutel = ids.join(",");
  useEffect(() => setGekozenIds(idSleutel ? idSleutel.split(",") : []), [idSleutel]);

  if (!g.klaar || plan.laden || !extra.klaar || !huis.klaar) return <PageSkeleton />;
  if (!kandidaten.length)
    return (
      <EmptyState
        icon={<CalendarRange className="size-8" aria-hidden />}
        title="Je kookboek is nog leeg"
        description="Foodlo stelt je week samen uit je eigen recepten, aangevuld met recepten uit de Foodlo-keuken. Dat aanvullen staat nu uit."
        action={
          <div className="grid gap-2" data-testid="leeg-kookboek-week">
            <Button className="h-14 text-base" onClick={() => setAanvullen(true)}>
              Vul aan uit de Foodlo-keuken
            </Button>
            <Button asChild variant="outline" className="h-14 text-base">
              <Link to="/inspiratie">Kies ideeën uit Ontdek</Link>
            </Button>
            <Button asChild variant="outline" className="h-14 text-base">
              <Link to="/recepten/nieuw">Recept toevoegen</Link>
            </Button>
          </div>
        }
      />
    );

  function kiesAlternatief(index: number, soort: AlternatiefSoort) {
    if (!ctx || !menu) return;
    const d = menu.dagen[index]!;
    const s = sleutelVan(d);
    const alt = alternatief(ctx, menu, index, soort, getoond[s] ?? []);
    if (!alt) {
      setMeldingen((m) => ({ ...m, [s]: GEEN_ALTERNATIEF[soort] }));
      return;
    }
    const vorige = d.keuze;
    setTerug((t) => ({ ...t, [s]: wissels[s] ?? null }));
    setWissels((w) => ({ ...w, [s]: alt }));
    setGetoond((o) => ({ ...o, [s]: [...(o[s] ?? []), ...(vorige ? [vorige.id] : [])] }));
    setMeldingen((m) => ({
      ...m,
      [s]: vorige
        ? `${ALTERNATIEF_LABEL[soort]}: ${alt.title} in plaats van ${vorige.title}.`
        : `${alt.title} gekozen.`,
    }));
  }

  /** M10-B: één wissel ongedaan maken (terug naar wat er vóór die wissel stond). */
  function zetTerug(index: number) {
    if (!menu) return;
    const d = menu.dagen[index]!;
    const s = sleutelVan(d);
    if (!(s in terug)) return;
    const vorige = terug[s];
    setWissels((w) => {
      const n = { ...w };
      if (vorige) n[s] = vorige;
      else delete n[s];
      return n;
    });
    setTerug((t) => {
      const n = { ...t };
      delete n[s];
      return n;
    });
    setMeldingen((m) => ({
      ...m,
      [s]: `Teruggezet${d.keuze ? `: ${d.keuze.title} is weg` : ""}.`,
    }));
  }

  /** M10-B: het budget als harde grens (allergie en dieet blijven altijd voorgaan). */
  function houdBinnen() {
    if (!ctx || !menu || !menu.budget) return;
    const r = houdBinnenBudget(ctx, menu);
    const vorige = wissels;
    const nieuw = { ...wissels };
    for (const w of r.wissels) nieuw[sleutelVan(menu.dagen[w.index]!)] = w.naar;
    const samen = r.wissels.reduce((t, w) => t + w.besparing, 0);
    const aantal = `${r.wissels.length} ${r.wissels.length === 1 ? "gerecht" : "gerechten"}`;
    const tekst = r.binnen
      ? r.wissels.length
        ? `Binnen je budget van ${euro(menu.budget.bedrag)}: ${aantal} gewisseld, samen ≈ ${euro(samen)} minder (richtprijzen, geen winkelprijzen).`
        : `Je menu zit al binnen je budget van ${euro(menu.budget.bedrag)}.`
      : `Binnen ${euro(menu.budget.bedrag)} lukt het niet met recepten die voor iedereen passen. Dit is het goedkoopste menu dat Foodlo vond: nog ≈ ${euro(r.teVeel)} te veel (richtprijzen). Allergieën en dieet versoepelt Foodlo nooit.`;
    setWissels(nieuw);
    setTerug({});
    setMeldingen({});
    setBudgetStap({ tekst, binnen: r.binnen, vorige });
  }

  function budgetStapTerug() {
    if (!budgetStap) return;
    setWissels(budgetStap.vorige);
    setBudgetStap(null);
    setMeldingen({});
    toast.success("Teruggezet: je menu staat weer zoals vóór de budgetgrens.");
  }

  const teVervangen =
    menu?.dagen.filter((d) => d.keuze && bestaandOp(d.datum, d.moment ?? hoofd)) ?? [];

  async function bewaar(vervangOk: boolean) {
    if (!user || !menu || !ctx) return;
    if (teVervangen.length && !vervangOk) {
      setBevestigVervang(true);
      return;
    }
    setBevestigVervang(false);
    setBezig(true);
    const rijen = menu.dagen
      .map((d, i) => ({ d, dag: ctx.dagen[i]! }))
      .filter((x) => x.d.keuze && (vervangOk || !bestaandOp(x.d.datum, x.d.moment ?? hoofd)));
    // A-001: recepten uit de Foodlo-keuken of van een maker eerst in je kookboek bewaren, zodat
    // lijst, kost, kookstand en feedback met je eigen kopie werken.
    let kopie: Awaited<ReturnType<typeof bewaarInKookboek>>;
    try {
      kopie = await bewaarInKookboek(
        user.id,
        rijen.map(({ d }) => d.keuze!.kandidaat),
      );
    } catch {
      setBezig(false);
      toast.error("Bewaren lukte niet. Er is niets veranderd. Probeer opnieuw.");
      return;
    }
    const receptVan = (id: string) => kopie.ids.get(id) ?? id;
    const acties: (() => Promise<PlanUitvoering>)[] = rijen.map(({ d }) => {
      const b = bestaandOp(d.datum, d.moment ?? hoofd);
      return b
        ? planVervang(b.id, receptVan(d.keuze!.id))
        : planErbij({
            userId: user.id,
            recipeId: receptVan(d.keuze!.id),
            datum: d.datum,
            moment: d.moment ?? hoofd,
            personen: d.keuze!.personen,
          });
    });
    try {
      const planIds: (string | undefined)[] = [];
      let r: Awaited<ReturnType<typeof wijzigMenu>>;
      try {
        r = await wijzigMenu(user.id, planSamen(acties, planIds));
      } catch (fout) {
        await kopie.herstel().catch(() => undefined);
        throw fout;
      }
      // Wie meeëet (alleen als het niet het hele huishouden is).
      await Promise.all(
        rijen.map(async ({ dag }, i) => {
          const id = planIds[i];
          const eters = dag.eters?.eters.map((e) => e.id) ?? [];
          if (id && huis.leden.length && eters.length && eters.length < huis.leden.length)
            await mee.bewaarStil(id, eters).catch(() => undefined);
        }),
      );
      void qc.invalidateQueries({ queryKey: ["planner-bestaand"] });
      void qc.invalidateQueries({ queryKey: ["shopping"] });
      void qc.invalidateQueries({ queryKey: ["meal_plan"] });
      if (kopie.nieuw) {
        void qc.invalidateQueries({ queryKey: ["planner-recepten"] });
        void qc.invalidateQueries({ queryKey: ["recipes"] });
      }
      const lijst = lijstUitleg(r.effect) || "lijst: niets nieuw";
      const nieuwTekst = kopie.nieuw
        ? ` · ${kopie.nieuw} ${kopie.nieuw === 1 ? "nieuw recept" : "nieuwe recepten"} in je kookboek`
        : "";
      const tekst = `Menu bewaard · ${lijst}${nieuwTekst} · ≈ ${euro(menu.kost.totaal)} (schatting)`;
      setResultaat(tekst);
      const grens = lokaleDatum(new Date(Date.now() + 6 * 86400000));
      setLater(
        rijen
          .filter(({ d }) => d.datum > grens)
          .map(({ d }) => ({ plan_date: d.datum, recipe_id: d.keuze!.id })),
      );
      setLaterStand("vraag");
      setStap("bewaard");
      // M1: de eerste week landt op Vandaag (de melding met "Ongedaan maken" blijft staan).
      if (eerste) navigate({ to: "/" });
      toast.success(tekst, {
        duration: 15_000,
        action: {
          label: "Ongedaan maken",
          onClick: () => {
            void r
              .herstel()
              .then(() => kopie.herstel())
              .then(() => {
                void qc.invalidateQueries();
                setResultaat("Menu teruggezet: je week en je lijst staan weer zoals ervoor.");
                toast.success("Menu teruggezet. Je lijst ook.");
              })
              .catch(() => toast.error("Terugzetten lukte niet helemaal. Kijk je week na."));
          },
        },
      });
    } catch {
      toast.error("Bewaren lukte niet. Er is niets veranderd. Probeer opnieuw.");
    } finally {
      setBezig(false);
    }
  }

  async function zetLaterOpLijst() {
    if (!user) return;
    setLaterStand("bezig");
    try {
      const r = await zetGeplandOpLijst(user.id, later);
      void qc.invalidateQueries({ queryKey: ["shopping"] });
      void qc.invalidateQueries({ queryKey: ["aanvulling"] });
      const tekst = lijstUitleg(r.effect) || "lijst: alles stond er al op";
      setResultaat((v) => `${v ?? ""} · Nu op je lijst: ${tekst}`);
      setLaterStand("klaar");
      toast.success(`Op je lijst gezet: ${tekst}`, {
        duration: 15_000,
        action: {
          label: "Ongedaan maken",
          onClick: () => {
            void r
              .herstel()
              .then(() => {
                void qc.invalidateQueries({ queryKey: ["shopping"] });
                toast.success("Je lijst staat weer zoals ervoor.");
              })
              .catch(() => toast.error("Terugzetten lukte niet helemaal. Kijk je lijst na."));
          },
        },
      });
    } catch {
      setLaterStand("vraag");
      toast.error("Op je lijst zetten lukte niet. Er is niets veranderd. Probeer opnieuw.");
    }
  }

  // C-07: na het bewaren de week erna samenstellen. Alles van de vorige ronde wordt gewist;
  // de bronnen worden opnieuw gelezen zodat de net bewaarde week meetelt voor variatie.
  function planVolgendeWeek() {
    setStart(plusDagen(start, 7 * weken));
    setWeken(1);
    setInst({});
    setWissels({});
    setTerug({});
    setBudgetStap(null);
    setGetoond({});
    setMeldingen({});
    setEerder({});
    setVersoepel([]);
    setBevestigVervang(false);
    setResultaat(null);
    setLater([]);
    setLaterStand("vraag");
    void qc.invalidateQueries({ queryKey: ["voorstel-bronnen"] });
    setStap("context");
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  if (stap === "bewaard")
    return (
      <section aria-labelledby="bewaard-titel" className="paneel space-y-4 p-5">
        <h2 id="bewaard-titel" className="text-sectietitel">
          Je menu staat in Week
        </h2>
        <p role="status" className="text-base">
          {resultaat}
        </p>
        {later.length && laterStand !== "klaar" ? (
          <div
            className="space-y-3 rounded-2xl border-2 border-honing bg-honing-zacht p-4"
            data-testid="nu-op-lijst"
          >
            <h3 className="text-lg font-bold">Nu al op je lijst zetten?</h3>
            <p className="text-base">
              {later.length === 1 ? "1 maaltijd ligt" : `${later.length} maaltijden liggen`} verder
              dan 7 dagen vooruit. Gewoonlijk zet Foodlo die pas later op je lijst. Ga je nu al
              winkelen, zet ze er dan nu op. Wat je in huis hebt, telt Foodlo af.
            </p>
            {laterStand === "nee" ? (
              <p className="text-base text-muted-foreground">
                Goed: Foodlo zet ze op je lijst als ze dichterbij komen (Slim aanvullen).
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  className="border-2 border-foreground/40"
                  disabled={laterStand === "bezig"}
                  onClick={() => void zetLaterOpLijst()}
                >
                  {laterStand === "bezig" ? "Bezig…" : "Ja, zet ze op mijn lijst"}
                </Button>
                <Button variant="ghost" onClick={() => setLaterStand("nee")}>
                  Later
                </Button>
              </div>
            )}
          </div>
        ) : !later.length ? (
          <p className="text-[0.95rem] text-muted-foreground">
            Wat verder dan 7 dagen vooruit ligt, zet Foodlo op je lijst als het dichterbij komt
            (Slim aanvullen).
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/planner">Naar je weekmenu</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/boodschappen">Naar je lijst</Link>
          </Button>
          {/* C-07: meteen de week erna plannen; wat je net bewaarde telt mee voor variatie. */}
          <Button variant="outline" onClick={planVolgendeWeek} data-testid="plan-volgende-week">
            Plan ook de week erna
          </Button>
        </div>
      </section>
    );

  if (stap === "voorstel" && menu)
    return (
      <div className="space-y-5">
        <LegeDagenSamenvatting
          menu={menu}
          onTweeKeer={() => setVersoepel((v) => [...new Set([...v, "herhaling" as const])])}
        />
        <MenuSamenvatting
          menu={menu}
          onBinnenBudget={menu.budget?.status === "over" && !budgetStap ? houdBinnen : undefined}
        />
        {budgetStap ? (
          <section
            aria-label="Budgetgrens"
            data-testid="budgetgrens"
            data-binnen={budgetStap.binnen ? "ja" : "nee"}
            className={
              "space-y-3 rounded-2xl border-2 p-4 " +
              (budgetStap.binnen
                ? "border-primary/60 bg-primary/5"
                : "border-[var(--honing)] bg-[var(--honing-zacht)] text-[var(--honing-foreground)]")
            }
          >
            <p role="status" className="text-base font-semibold">
              {budgetStap.tekst}
            </p>
            <Button variant="outline" onClick={budgetStapTerug}>
              Zet terug zoals het was
            </Button>
          </section>
        ) : null}
        {restjesdagKaart}
        {(() => {
          const n = telNieuw(menu.dagen.flatMap((d) => (d.keuze ? [d.keuze] : [])));
          return n ? (
            <p className="text-[0.95rem] text-muted-foreground" data-testid="nieuw-voor-jou">
              {n === 1 ? "1 gerecht is" : `${n} gerechten zijn`} nieuw voor jou. Als je het menu
              bewaart, komen ze in je kookboek, zodat je lijst, de kostprijs en de kookstand meteen
              werken.
            </p>
          ) : null;
        })()}
        {controle.bezig ? (
          <p role="status" className="flex items-center gap-2 text-base text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            Foodlo controleert de gerechten voor iedereen die meeëet…
          </p>
        ) : nietLeesbaar.length ? (
          <p className="flex items-start gap-2 text-[0.95rem] text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            Gecontroleerd voor iedereen die meeëet, ook wie zijn gegevens niet deelt.
          </p>
        ) : null}
        <ul aria-label="Voorgesteld menu" className="space-y-3">
          {menu.dagen.map((d, i) => (
            <DagVoorstelKaart
              key={sleutelVan(d)}
              uitkomst={d}
              momentLabel={
                gekozenMomenten.length > 1 ? (MOMENT_LABEL[d.moment ?? ""] ?? null) : null
              }
              bezig={bezig}
              melding={meldingen[sleutelVan(d)] ?? null}
              onAlternatief={(s) => kiesAlternatief(i, s)}
              onTerug={sleutelVan(d) in terug ? () => zetTerug(i) : undefined}
              onVersoepel={() => d.krapste && setVersoepel((v) => [...new Set([...v, d.krapste!])])}
              restjes={d.status === "restjes" ? restjesOpDag(alleRestjes, d.datum) : undefined}
              uitleg={
                ctx && d.status === "leeg" && ctx.dagen[i]
                  ? legeDagUitleg(ctx, ctx.dagen[i]!)
                  : null
              }
            />
          ))}
        </ul>
        {bevestigVervang ? (
          <section
            role="alertdialog"
            aria-labelledby="vervang-titel"
            className="space-y-3 rounded-2xl border-2 border-[var(--honing)] bg-[var(--honing-zacht)] p-4 text-[var(--honing-foreground)]"
          >
            <h2 id="vervang-titel" className="text-lg font-bold">
              {teVervangen.length === 1
                ? "1 maaltijd stond al gepland"
                : `${teVervangen.length} maaltijden stonden al gepland`}
            </h2>
            <ul className="list-disc pl-5 text-base">
              {teVervangen.map((d) => {
                const b = bestaandOp(d.datum, d.moment ?? hoofd)!;
                return (
                  <li key={sleutelVan(d)} className="first-letter:uppercase">
                    {labelVoor(d.datum)}: {titelVan(b)} → {d.keuze!.title}
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void bewaar(true)} disabled={bezig}>
                Ja, vervang ze
              </Button>
              <Button variant="outline" onClick={() => setBevestigVervang(false)}>
                Nee, terug
              </Button>
            </div>
          </section>
        ) : null}
        <div className="flex flex-col gap-2">
          <Button
            className="h-14 text-lg"
            disabled={bezig || controle.bezig || !menu.dagen.some((d) => d.keuze)}
            onClick={() => void bewaar(false)}
          >
            {bezig ? "Bezig met bewaren…" : "Bewaar dit menu"}
          </Button>
          <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
            <Button
              variant="outline"
              onClick={() => {
                // De gerechten van nu tellen lager mee: een echt ander voorstel.
                setEerder((o) => {
                  const n = { ...o };
                  for (const d of menu.dagen)
                    if (d.keuze) n[sleutelVan(d)] = [...(n[sleutelVan(d)] ?? []), d.keuze.id];
                  return n;
                });
                setSeed((s) => s + 1);
                setWissels({});
                setTerug({});
                setBudgetStap(null);
                setMeldingen({});
              }}
            >
              Ander voorstel
            </Button>
            <Button variant="ghost" onClick={() => setStap("context")}>
              Terug naar je keuzes
            </Button>
          </div>
        </div>
      </div>
    );

  // ---------------------------------------------------------------- stap 1: weekcontext
  const aantal = dagen.filter((d) => instVoor(d).aan).length;
  return (
    <div className="space-y-6">
      <section aria-labelledby="periode-titel" className="space-y-3">
        <h2 id="periode-titel" className="text-sectietitel">
          Welke week?
        </h2>
        <div role="group" aria-label="Week" className="flex flex-wrap gap-2">
          {[
            { w: ditMaandag, label: "Deze week" },
            { w: plusDagen(ditMaandag, 7), label: "Volgende week" },
            // C-07: een latere week (via "Plan ook de week erna") staat er ook als keuze bij.
            ...(start > plusDagen(ditMaandag, 7)
              ? [{ w: start, label: `Week van ${labelVoor(start).replace(/^\S+ /, "")}` }]
              : []),
          ].map((o) => (
            <Button
              key={o.w}
              variant={start === o.w ? "default" : "outline"}
              aria-pressed={start === o.w}
              onClick={() => {
                setStart(o.w);
                setInst({});
              }}
            >
              {o.label}
            </Button>
          ))}
          <Button
            variant={weken === 2 ? "default" : "outline"}
            aria-pressed={weken === 2}
            onClick={() => setWeken(weken === 2 ? 1 : 2)}
          >
            Twee weken
          </Button>
        </div>
        {extraMomenten.length ? (
          <div role="group" aria-label="Maaltijden" className="flex flex-wrap gap-2">
            <span className="inline-flex min-h-12 items-center rounded-full bg-secondary px-4 text-base font-semibold">
              {MOMENT_LABEL[hoofd] ?? hoofd} (altijd)
            </span>
            {extraMomenten.map((m) => {
              const aan = gekozenMomenten.includes(m);
              return (
                <Button
                  key={m}
                  variant={aan ? "default" : "outline"}
                  aria-pressed={aan}
                  onClick={() =>
                    setGekozenMomenten(
                      aan ? gekozenMomenten.filter((x) => x !== m) : [...gekozenMomenten, m],
                    )
                  }
                >
                  + {MOMENT_LABEL[m] ?? m}
                </Button>
              );
            })}
          </div>
        ) : null}
        <p className="text-[0.95rem] text-muted-foreground">
          {budget ? `Budget: ${euro(budget)} per week (schatting). ` : "Geen weekbudget. "}
          Prijzen: vaste richtprijzen, geen winkelprijzen.{" "}
          {plan.apparatuurAangenomen ? "Toestellen: oven en kookplaat aangenomen. " : ""}
          <Link
            to="/mijn-keuken"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            Mijn kookprofiel aanpassen
          </Link>
        </p>
        <div className="paneel flex items-start justify-between gap-3 px-4 py-3">
          <label htmlFor="aanvullen" className="min-w-0 flex-1 text-[0.95rem]">
            <span className="block text-base font-semibold">Vul aan met nieuwe recepten</span>
            Uit de Foodlo-keuken en van makers die je volgt, als je eigen recepten niet volstaan. Je
            eigen recepten gaan altijd voor. Met dezelfde controle op allergieën en dieet.
          </label>
          <Switch id="aanvullen" checked={aanvullen} onCheckedChange={(v) => setAanvullen(v)} />
        </div>
        <div
          className="paneel flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
          data-testid="weer-seizoen"
        >
          <p className="min-w-0 flex-1 basis-64 text-[0.95rem]">
            {weerF.tekst}
            {weerF.stand === "weer" ? " Geldt voor vandaag tot overmorgen." : ""}
            {/* M7: de testmelding als eigen zin, niet tussen twee zinnen in. */}
            {weerF.test ? " Testgegevens, geen echte weerdienst." : ""}
          </p>
          {weerF.heeftBron ? (
            <Button
              variant="ghost"
              size="sm"
              className="underline underline-offset-4"
              onClick={() => weerF.zet(weerF.stand === "uit")}
            >
              {weerF.stand === "uit" ? "Weer meetellen" : "Weer niet meetellen"}
            </Button>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="dagen-titel" className="space-y-3">
        <h2 id="dagen-titel" className="text-sectietitel">
          Hoe ziet je week eruit?
        </h2>
        {restjesdagKaart}
        {dagen.length ? (
          <ul className="space-y-3">
            {dagen.map((d) => {
              const b = bestaandOp(d, hoofd);
              return (
                <DagContextKaart
                  key={d}
                  datum={d}
                  instelling={instVoor(d)}
                  leden={huis.leden}
                  bestaand={b ? titelVan(b) : null}
                  zet={(deel) => zetDag(d, deel)}
                />
              );
            })}
          </ul>
        ) : (
          <p className="text-base">Deze week is voorbij. Kies "Volgende week".</p>
        )}
      </section>

      <div
        className={
          vastePlek
            ? "sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 -mx-4 bg-background/95 px-4 py-3 backdrop-blur md:bottom-0"
            : "py-3"
        }
      >
        <Button
          className="h-auto min-h-14 w-full py-2 text-lg"
          disabled={!aantal}
          onClick={() => {
            setWissels({});
            setTerug({});
            setBudgetStap(null);
            setMeldingen({});
            setGetoond({});
            setVersoepel([]);
            setEerder({});
            setStap("voorstel");
          }}
        >
          <Wand2 className="size-5" aria-hidden />
          {aantal
            ? `Stel mijn menu samen (${aantal} ${aantal === 1 ? "dag" : "dagen"})`
            : "Kies minstens één dag"}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- goedkoper

function Goedkoper({ week }: { week: string | undefined }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const plan = usePlanProfiel();
  const [budget] = useWeekbudget();
  const g = usePlannerGegevens();
  const kandidaten = useKandidaten(g);
  const huis = useVoorstelEters({});
  const vandaag = lokaleDatum();
  const start = week ?? datumTekst(maandagVan(new Date()));
  const eind = plusDagen(start, 6);
  const { data: rijen } = useQuery({
    queryKey: ["planner-bestaand", user?.id, start, eind],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("meal_plan")
        .select("id, plan_date, meal_type, recipe_id, custom_title, personen")
        .eq("user_id", user!.id)
        .is("group_id", null)
        .gte("plan_date", start)
        .lte("plan_date", eind);
      if (error) throw error;
      return (data ?? []) as Bestaand[];
    },
  });
  const geplandeRijen = useMemo(
    () =>
      (rijen ?? [])
        .filter((r) => r.recipe_id && r.plan_date >= vandaag)
        .sort((a, b) => a.plan_date.localeCompare(b.plan_date)),
    [rijen, vandaag],
  );
  const eters = useMaaltijdEters(geplandeRijen.map((r) => r.id));
  const kennis = leesKennismaking(user?.id);
  const ik = huis.leden.find((l) => l.user_id === user?.id) ?? null;
  const voeding = useMemo(
    () => metEigenRegels(huis.voeding, ik, user?.id, kennis),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [huis.voeding, ik, user?.id, kennis.allergieen.join(","), kennis.dieet],
  );
  const nietLeesbaar = useMemo(
    () => huis.leden.filter((l) => !voeding.get(l.id) && l.user_id !== user?.id).map((l) => l.id),
    [huis.leden, voeding, user?.id],
  );
  const [naarIds, setNaarIds] = useState<string[]>([]);
  const controle = useServerControle(nietLeesbaar, naarIds);
  const [uit, setUit] = useState<string[]>([]);
  const [bezig, setBezig] = useState(false);
  const [klaar, setKlaar] = useState<string | null>(null);

  const uitkomst = useMemo(() => {
    if (!g.klaar || !g.bronnen || !rijen) return null;
    const metKandidaat = geplandeRijen
      .map((r) => ({ r, k: kandidaten.find((k) => k.id === r.recipe_id) }))
      .filter((x): x is { r: Bestaand; k: PlanKandidaat } => !!x.k);
    const dagen: PlanDag[] = metKandidaat.map(({ r }) => {
      const wie = huis.leden.length ? eters.etersVan(r.id) : [];
      return {
        datum: r.plan_date,
        moment: r.meal_type,
        personen: r.personen ?? (wie.length || standaardPersonen(kennis)),
        eters: wie.length
          ? { eters: wie, voeding, kijkerId: user?.id, server: controle.server }
          : null,
      };
    });
    const ctx: PlanContext = {
      dagen,
      kandidaten,
      allergieen: kennis.allergieen,
      dieet: kennis.dieet,
      nietNu: nietTonenLijst(user?.id),
      apparatuur: plan.apparatuur,
      kookervaring: plan.kookervaring,
      budget,
      // Goedkoper hoeft niet sneller: de tijd van de dag blijft een zachte regel.
      versoepel: ["tijd"],
      alGepland: new Set(
        (rijen ?? []).filter((r) => r.plan_date < vandaag && r.recipe_id).map((r) => r.recipe_id!),
      ),
    };
    const huidig = menuUit(
      metKandidaat.map(({ k }, i) => ({ dag: dagen[i]!, keuze: keuzeVoor(ctx, k, dagen[i]!) })),
      budget,
    );
    const { wissels } = maakGoedkoper(ctx, huidig);
    return { huidig, wissels, rijen: metKandidaat.map((x) => x.r) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    g.klaar,
    g.bronnen,
    rijen,
    geplandeRijen,
    kandidaten,
    huis.leden,
    eters,
    voeding,
    controle.server,
    plan.apparatuur,
    plan.kookervaring,
    budget,
  ]);

  const naarSleutel = uitkomst?.wissels.map((w) => w.naar.id).join(",") ?? "";
  useEffect(() => setNaarIds(naarSleutel ? naarSleutel.split(",") : []), [naarSleutel]);

  if (!g.klaar || !uitkomst) return <PageSkeleton />;
  const { huidig, wissels } = uitkomst;
  const gekozen = wissels.filter((w) => !uit.includes(huidig.dagen[w.index]!.datum + w.index));
  const besparing = gekozen.reduce((s, w) => s + w.besparing, 0);

  async function bevestig() {
    if (!user || !uitkomst) return;
    setBezig(true);
    try {
      const r = await wijzigMenu(
        user.id,
        planSamen(gekozen.map((w) => planVervang(uitkomst.rijen[w.index]!.id, w.naar.id))),
      );
      void qc.invalidateQueries({ queryKey: ["planner-bestaand"] });
      void qc.invalidateQueries({ queryKey: ["meal_plan"] });
      const tekst = `Week ≈ ${euro(besparing)} goedkoper (schatting) · ${lijstUitleg(r.effect) || "lijst: niets veranderd"}`;
      setKlaar(tekst);
      toast.success(tekst, {
        duration: 15_000,
        action: {
          label: "Ongedaan maken",
          onClick: () =>
            void r
              .herstel()
              .then(() => {
                void qc.invalidateQueries();
                setKlaar("Teruggezet: je week en je lijst staan weer zoals ervoor.");
              })
              .catch(() => toast.error("Terugzetten lukte niet helemaal. Kijk je week na.")),
        },
      });
    } catch {
      toast.error("Wisselen lukte niet. Er is niets veranderd.");
    } finally {
      setBezig(false);
    }
  }

  if (klaar)
    return (
      <section className="paneel space-y-4 p-5" aria-labelledby="goedkoper-klaar">
        <h2 id="goedkoper-klaar" className="text-sectietitel">
          Gewisseld
        </h2>
        <p role="status" className="text-base">
          {klaar}
        </p>
        <Button asChild>
          <Link to="/planner">Naar je weekmenu</Link>
        </Button>
      </section>
    );

  return (
    <div className="space-y-5">
      <MenuSamenvatting menu={huidig} />
      {!huidig.dagen.length ? (
        <p className="text-base">Er staan deze week (vanaf vandaag) nog geen recepten gepland.</p>
      ) : !wissels.length ? (
        <p role="status" className="text-base">
          Je week is al zo goedkoop als het kan met je eigen recepten (voor iedereen die meeëet).
        </p>
      ) : (
        <>
          <h2 className="text-sectietitel">Zo wordt je week goedkoper</h2>
          <ul aria-label="Voorgestelde wissels" className="space-y-3">
            {wissels.map((w) => {
              const sleutel = huidig.dagen[w.index]!.datum + w.index;
              const aan = !uit.includes(sleutel);
              return (
                <li key={sleutel} className="paneel p-4">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-6 shrink-0 accent-[var(--primary)]"
                      checked={aan}
                      onChange={() =>
                        setUit((u) => (aan ? [...u, sleutel] : u.filter((x) => x !== sleutel)))
                      }
                    />
                    <span className="min-w-0 space-y-1 text-base">
                      <span className="block font-bold first-letter:uppercase">
                        {labelVoor(huidig.dagen[w.index]!.datum)}
                      </span>
                      <span className="block">
                        {w.van.title} → <strong>{w.naar.title}</strong>
                      </span>
                      <span className="block text-muted-foreground" data-besparing={w.besparing}>
                        ≈ {euro(w.besparing)} goedkoper ·{" "}
                        {w.naar.redenen[0]?.tekst ?? "Past voor iedereen die meeëet"}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {controle.bezig ? (
            <p role="status" className="flex items-center gap-2 text-base text-muted-foreground">
              <Loader2 className="size-5 animate-spin" aria-hidden />
              Foodlo controleert de gerechten voor iedereen die meeëet…
            </p>
          ) : null}
          <Button
            className="h-14 w-full text-lg"
            disabled={bezig || controle.bezig || !gekozen.length}
            onClick={() => void bevestig()}
          >
            {gekozen.length
              ? `Wissel ${gekozen.length} ${gekozen.length === 1 ? "gerecht" : "gerechten"} (≈ ${euro(besparing)} minder)`
              : "Kies minstens één wissel"}
          </Button>
        </>
      )}
    </div>
  );
}
