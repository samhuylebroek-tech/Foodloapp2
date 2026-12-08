/**
 * M9-D — Budgetoverzicht: gepland, geschat, bevestigde prijzen, werkelijk uitgegeven (alleen als
 * jij het invult), resterend, besparing en geschiedenis; daaronder goedkope recepten per
 * prijsbron en filter. Elk bedrag met zijn label (richtprijs, schatting, testprijs, jouw prijs).
 */
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, PiggyBank, Wallet } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { BudgetKeuze } from "@/components/budget/BudgetKeuze";
import { PrijsLabel, PrijsLabelPil } from "@/components/prijzen/PrijsLabel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useBudgetGeschiedenis } from "@/hooks/useBudgetGeschiedenis";
import { usePlannerGegevens } from "@/hooks/usePlannerGegevens";
import { useWeekbudgetStand } from "@/hooks/useWeekbudget";
import { useEigenPrijzen } from "@/hooks/useEigenPrijzen";
import { euro, leesBedrag, SCHATTING, type PrijsBron } from "@/lib/budget";
import { budgetVerdeling } from "@/lib/budget-bron";
import { vorigeWeken, weekLabel } from "@/lib/budget-geschiedenis";
import { leesKennismaking } from "@/lib/kennismaking";
import { samengesteldeBron } from "@/lib/prijzen/bronnen";
import {
  goedkopeRecepten,
  RECEPT_FILTERS,
  resterend,
  weekOverzicht,
  type PlanMaaltijd,
  type ReceptFilter,
} from "@/lib/prijzen/budget-overzicht";
import {
  dagenVanWeek,
  leesWerkelijk,
  maandagVan,
  WERKELIJK_GEWIJZIGD,
  zetWerkelijk,
} from "@/lib/prijzen/werkelijk";
import { STARTCATALOGUS } from "@/lib/startcatalogus";
import { TestSupermarktProvider } from "@/lib/supermarkt/provider";
import { useVoorraadBijhouden } from "@/lib/intelligentie/voorraad-modus";

export const Route = createFileRoute("/budget")({
  head: () => ({
    meta: [
      { title: "Budget – Foodlo" },
      {
        name: "description",
        content:
          "Je weekbudget, wat je menu ongeveer kost en goedkope recepten, met eerlijke prijslabels.",
      },
    ],
  }),
  component: BudgetPagina,
});

type BronKeuze = "richt" | "test" | "eigen";
const TESTWINKEL = new TestSupermarktProvider();
type Regel = { name: string; quantity: number | null; unit: string };

function abonneerWerkelijk(m: () => void) {
  window.addEventListener(WERKELIJK_GEWIJZIGD, m);
  window.addEventListener("storage", m);
  return () => {
    window.removeEventListener(WERKELIJK_GEWIJZIGD, m);
    window.removeEventListener("storage", m);
  };
}

function BudgetPagina() {
  const { user } = useAuth();
  const stand = useWeekbudgetStand();
  const budget = stand.budget;
  const maandag = maandagVan();
  const dagen = dagenVanWeek(maandag);
  const eigen = useEigenPrijzen();
  const [bronKeuze, setBronKeuze] = useState<BronKeuze>("richt");

  const bron: PrijsBron = useMemo(() => {
    if (bronKeuze === "test")
      return samengesteldeBron([TESTWINKEL.prijsBron, SCHATTING], "Testwinkel + richtprijzen");
    if (bronKeuze === "eigen")
      return samengesteldeBron([eigen.bron, SCHATTING], "Jouw prijzen + richtprijzen");
    return SCHATTING;
  }, [bronKeuze, eigen.bron]);

  const planQ = useQuery({
    queryKey: ["budget-plan", user?.id, maandag],
    enabled: !!user,
    queryFn: async (): Promise<PlanMaaltijd[]> => {
      const { data, error } = await supabase
        .from("meal_plan")
        .select(
          "id, plan_date, meal_type, recipe_id, custom_title, personen, recipes(title, servings)",
        )
        .gte("plan_date", dagen[0]!)
        .lte("plan_date", dagen[6]!)
        .is("group_id", null)
        .order("plan_date");
      if (error) throw error;
      return (data ?? []).map((r) => {
        const rec = (r as { recipes?: { title?: string; servings?: number | null } | null })
          .recipes;
        return {
          id: r.id as string,
          recipe_id: (r.recipe_id as string | null) ?? null,
          titel: rec?.title ?? (r.custom_title as string | null) ?? "Maaltijd",
          meal_type: (r.meal_type as string | null) ?? null,
          plan_date: r.plan_date as string,
          personen: (r.personen as number | null) ?? null,
          servings: rec?.servings ?? null,
        };
      });
    },
  });
  const plan = useMemo(() => planQ.data ?? [], [planQ.data]);
  const ids = [...new Set(plan.map((p) => p.recipe_id).filter((x): x is string => !!x))].sort();
  const regelsQ = useQuery({
    queryKey: ["budget-ingredienten", ids.join(",")],
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recipe_ingredients")
        .select("recipe_id, name, quantity, unit")
        .in("recipe_id", ids);
      if (error) throw error;
      const uit: Record<string, Regel[]> = {};
      for (const r of data ?? []) (uit[r.recipe_id as string] ??= []).push(r as Regel);
      return uit;
    },
  });
  const overzicht = useMemo(
    () => weekOverzicht(plan, regelsQ.data ?? {}, bron),
    [plan, regelsQ.data, bron],
  );
  const werkelijkAlle = useSyncExternalStore(
    abonneerWerkelijk,
    () => JSON.stringify(leesWerkelijk(user?.id)),
    () => "{}",
  );
  const werkelijk = (JSON.parse(werkelijkAlle) as Record<string, number>)[maandag] ?? null;
  const rest = resterend(budget, overzicht.geschat, werkelijk);
  const personen = Math.max(1, ...plan.map((p) => p.personen ?? 0));
  const verdeling = budgetVerdeling(budget, { maaltijden: plan.length, personen });
  const geschiedenis = useBudgetGeschiedenis();
  const vorige = vorigeWeken(geschiedenis.weken, maandag, 4);
  const vorigeWeek = vorige[0];
  // Vorige weken zijn schattingen met richtprijzen: alleen met dezelfde prijsbron vergelijken.
  const besparing =
    vorigeWeek && overzicht.maaltijden && bronKeuze === "richt"
      ? Math.round((vorigeWeek.geschat - overzicht.geschat) * 100) / 100
      : null;

  const laden = planQ.isLoading || (ids.length > 0 && regelsQ.isLoading);

  return (
    <AppShell title="Budget" ondertitel="Wat je eten ongeveer kost, met eerlijke prijslabels.">
      <div className="mx-auto max-w-2xl space-y-6 pb-8">
        <BudgetKeuze />

        <div className="paneel space-y-2 p-4">
          <label htmlFor="prijsbron" className="block text-base font-semibold">
            Met welke prijzen rekent Foodlo?
          </label>
          <select
            id="prijsbron"
            value={bronKeuze}
            onChange={(e) => setBronKeuze(e.target.value as BronKeuze)}
            className="h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-base"
          >
            <option value="richt">Foodlo-richtprijzen (gemiddelden)</option>
            <option value="eigen">
              Jouw eigen prijzen ({eigen.prijzen.length}), aangevuld met richtprijzen
            </option>
            <option value="test">Testwinkel (verzonnen), aangevuld met richtprijzen</option>
          </select>
          <p className="text-[0.95rem] text-muted-foreground">
            Foodlo kent geen echte winkelprijzen: geen enkele winkel deelt ze met apps. Wat je zelf
            invult, telt als "jouw prijs".
          </p>
        </div>

        <section aria-labelledby="deze-week" className="paneel space-y-3 p-4" aria-busy={laden}>
          <h2 id="deze-week" className="flex items-center gap-2 text-sectietitel">
            <PiggyBank className="size-6 text-primary" aria-hidden />
            Deze week ({weekLabel(maandag)})
          </h2>
          {planQ.isError ? (
            <div role="alert" className="space-y-2">
              <p className="text-base">Je weekmenu kon niet geladen worden.</p>
              <Button variant="outline" onClick={() => void planQ.refetch()}>
                Opnieuw proberen
              </Button>
            </div>
          ) : laden ? (
            <p className="text-base text-muted-foreground">Even rekenen…</p>
          ) : (
            <dl
              className="grid gap-x-4 gap-y-2 text-base sm:grid-cols-2"
              data-testid="budget-cijfers"
            >
              <Cijfer label="Weekbudget (gepland)" waarde={budget ? euro(budget) : "Geen budget"} />
              <Cijfer
                label="Geschatte kost van je menu"
                waarde={euro(overzicht.geschat)}
                extra={<PrijsLabelPil herkomst={overzicht.herkomst} />}
              />
              <Cijfer
                label="Waarvan met jouw of winkelprijzen"
                waarde={euro(overzicht.bevestigd)}
              />
              <Cijfer
                label="Werkelijk uitgegeven"
                waarde={werkelijk !== null ? euro(werkelijk) : "Nog niet ingevuld"}
              />
              <Cijfer
                label={rest.op === "werkelijk" ? "Over (volgens je kassabon)" : "Over (geschat)"}
                waarde={rest.bedrag === null ? "—" : euro(rest.bedrag)}
              />
              {besparing !== null ? (
                <Cijfer
                  label="Tegenover vorige week"
                  waarde={
                    besparing >= 0 ? `${euro(besparing)} goedkoper` : `${euro(-besparing)} duurder`
                  }
                />
              ) : null}
            </dl>
          )}
          {overzicht.nietGeschat ? (
            <p className="text-[0.95rem] text-muted-foreground">
              {overzicht.nietGeschat} {overzicht.nietGeschat === 1 ? "maaltijd" : "maaltijden"}{" "}
              zonder genoeg gekende prijzen: die tellen niet mee.
            </p>
          ) : null}
          <PrijsLabel herkomst={overzicht.herkomst} />
          {verdeling.perDag !== null ? (
            <div>
              <h3 className="text-base font-semibold">Je budget verdeeld</h3>
              <ul className="text-base">
                <li>Per dag: {euro(verdeling.perDag)}</li>
                {verdeling.perMaaltijd !== null ? (
                  <li>Per geplande maaltijd: {euro(verdeling.perMaaltijd)}</li>
                ) : null}
                {verdeling.perPersoon !== null && personen > 1 ? (
                  <li>
                    Per persoon ({personen}): {euro(verdeling.perPersoon)} per week
                  </li>
                ) : null}
              </ul>
            </div>
          ) : (
            <p className="text-base">
              <Link
                to="/instellingen"
                hash="maaltijden"
                className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
              >
                Stel een weekbudget in
              </Link>
            </p>
          )}
          {overzicht.perMoment.length > 1 ? (
            <div>
              <h3 className="text-base font-semibold">Per moment van de dag</h3>
              <ul className="text-base">
                {overzicht.perMoment.map((m) => (
                  <li key={m.moment}>
                    {m.moment}: {euro(m.eur)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {overzicht.posten.length ? (
            <div>
              <h3 className="text-base font-semibold">Grootste kostenposten</h3>
              <ol className="list-decimal space-y-1 pl-6 text-base">
                {overzicht.posten.map((p) => (
                  <li key={p.id}>
                    {p.titel}: {euro(p.eur)}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          {ids.length ? (
            <Button asChild variant="outline" className="h-14 w-full text-base">
              <Link to="/week-samenstellen" search={{ goedkoper: 1, week: maandag }}>
                <Wallet className="size-5" aria-hidden />
                Maak dit menu goedkoper
              </Link>
            </Button>
          ) : (
            <p className="text-base text-muted-foreground">
              Nog niets gepland deze week.{" "}
              <Link to="/planner" className="font-semibold underline underline-offset-4">
                Naar je week
              </Link>
            </p>
          )}
        </section>

        <WerkelijkInvullen week={maandag} huidig={werkelijk} />

        {vorige.length ? (
          <section aria-labelledby="budget-geschiedenis" className="paneel space-y-2 p-4">
            <h2 id="budget-geschiedenis" className="text-sectietitel">
              Vorige weken
            </h2>
            <ul className="space-y-1 text-base">
              {vorige.map((w) => {
                const echt = (JSON.parse(werkelijkAlle) as Record<string, number>)[w.week];
                return (
                  <li key={w.week} className="flex flex-wrap justify-between gap-x-3">
                    <span>{weekLabel(w.week)}</span>
                    <span className="tabular-nums">
                      geschat {euro(w.geschat)}
                      {echt !== undefined ? ` · uitgegeven ${euro(echt)}` : ""}
                      {w.budget ? ` · budget ${euro(w.budget)}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="text-[0.95rem] text-muted-foreground">
              Schattingen met richtprijzen; "uitgegeven" alleen als je het zelf invulde.
            </p>
          </section>
        ) : null}

        <GoedkopeRecepten bron={bron} />
      </div>
    </AppShell>
  );
}

function Cijfer({ label, waarde, extra }: { label: string; waarde: string; extra?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.95rem] text-muted-foreground">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2 text-lg font-semibold tabular-nums">
        {waarde}
        {extra}
      </dd>
    </div>
  );
}

function WerkelijkInvullen({ week, huidig }: { week: string; huidig: number | null }) {
  const { user } = useAuth();
  const [tekst, setTekst] = useState("");
  const [fout, setFout] = useState<string | null>(null);
  return (
    <section aria-labelledby="werkelijk" className="paneel space-y-3 p-4">
      <h2 id="werkelijk" className="text-sectietitel">
        Wat gaf je echt uit?
      </h2>
      <p className="text-base text-muted-foreground">
        Vul het bedrag van je kassabon(nen) in. Foodlo vult dit nooit zelf in. Bewaard op dit
        toestel.
      </p>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!user) return;
          const b = leesBedrag(tekst);
          if (b === null) {
            setFout("Typ een bedrag in euro, bijvoorbeeld 54,20.");
            return;
          }
          setFout(null);
          zetWerkelijk(user.id, week, b);
          setTekst("");
          toast.success(`Bewaard: ${euro(b)} uitgegeven deze week`, {
            action: { label: "Ongedaan maken", onClick: () => zetWerkelijk(user.id, week, huidig) },
          });
        }}
      >
        <label htmlFor="werkelijk-bedrag" className="block text-base font-semibold">
          Uitgegeven deze week (in euro)
        </label>
        <Input
          id="werkelijk-bedrag"
          inputMode="decimal"
          autoComplete="off"
          placeholder={huidig !== null ? String(huidig).replace(".", ",") : "Bv. 54,20"}
          value={tekst}
          onChange={(e) => setTekst(e.target.value)}
          aria-invalid={!!fout}
          aria-describedby={fout ? "werkelijk-fout" : undefined}
        />
        {fout ? (
          <p id="werkelijk-fout" role="alert" className="text-base text-destructive">
            {fout}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="outline">
            Bewaar wat ik uitgaf
          </Button>
          {huidig !== null && user ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                zetWerkelijk(user.id, week, null);
                toast("Uitgave gewist", {
                  action: {
                    label: "Ongedaan maken",
                    onClick: () => zetWerkelijk(user.id, week, huidig),
                  },
                });
              }}
            >
              Wis
            </Button>
          ) : null}
        </div>
      </form>
    </section>
  );
}

function GoedkopeRecepten({ bron }: { bron: PrijsBron }) {
  const { user } = useAuth();
  const [filter, setFilter] = useState<ReceptFilter>("alles");
  const g = usePlannerGegevens();
  const [voorraadBijgehouden] = useVoorraadBijhouden();
  const { data: voorraad = [] } = useQuery({
    queryKey: ["pantry-namen", user?.id],
    enabled: !!user && voorraadBijgehouden,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pantry_items")
        .select("naam")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []).map((r) => (r.naam as string).trim().toLowerCase()).filter(Boolean);
    },
  });
  const kennis = leesKennismaking(user?.id);
  const lijst = useMemo(() => {
    const eigen = g.recepten.map((r) => ({
      id: r.id,
      title: r.title,
      tags: r.tags ?? [],
      servings: r.servings ?? null,
      regels: g.regels[r.id] ?? [],
      bron: "eigen" as const,
    }));
    const titels = new Set(eigen.map((r) => r.title.toLowerCase()));
    const catalogus = STARTCATALOGUS.filter((r) => !titels.has(r.title.toLowerCase())).map((r) => ({
      id: r.id,
      title: r.title,
      tags: r.tags,
      servings: r.servings,
      regels: r.ingredienten.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })),
      bron: "catalogus" as const,
    }));
    return goedkopeRecepten([...eigen, ...catalogus], {
      bron,
      filter,
      allergieen: kennis.allergieen,
      dieet: kennis.dieet ?? null,
      voorraad,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.recepten, g.regels, bron, filter, voorraad, user?.id]);

  return (
    <section aria-labelledby="goedkope-recepten" className="space-y-3">
      <h2 id="goedkope-recepten" className="text-sectietitel">
        Goedkope recepten
      </h2>
      <p className="text-base text-muted-foreground">
        Prijs per persoon met de prijzen hierboven. Alleen recepten die passen bij je allergieën en
        eetstijl.
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
        {RECEPT_FILTERS.map((f) => (
          <Button
            key={f.id}
            variant={filter === f.id ? "default" : "outline"}
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className="h-12 px-4 text-base"
          >
            {filter === f.id ? <Check className="size-5" aria-hidden /> : null}
            {f.label}
          </Button>
        ))}
      </div>
      {!g.klaar ? (
        <p className="text-base text-muted-foreground">Recepten laden…</p>
      ) : lijst.length === 0 ? (
        <p className="paneel p-4 text-base">
          {filter === "in-huis" && !voorraadBijgehouden
            ? "Je houdt je voorraad niet bij, dus Foodlo weet niet wat in huis is."
            : "Geen recepten gevonden met dit filter."}
        </p>
      ) : (
        <ul className="paneel divide-y divide-border/70" data-testid="goedkope-recepten">
          {lijst.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <span className="min-w-0 flex-1 break-words">
                {r.bron === "eigen" ? (
                  <Link
                    to="/recepten/$id"
                    params={{ id: r.id }}
                    className="text-lg font-semibold underline-offset-4 hover:underline"
                  >
                    {r.title}
                  </Link>
                ) : (
                  <Link
                    to="/inspiratie/$id"
                    params={{ id: r.id }}
                    className="text-lg font-semibold underline-offset-4 hover:underline"
                  >
                    {r.title}
                  </Link>
                )}
                <span className="block text-[0.95rem] text-muted-foreground">
                  {r.bron === "eigen" ? "Uit je kookboek" : "Foodlo-catalogus"} · {r.personen}{" "}
                  personen, samen {euro(r.totaal)}
                </span>
              </span>
              <span className="flex flex-col items-end gap-1">
                <span className="text-lg font-semibold tabular-nums">
                  {euro(r.perPersoon)} p.p.
                </span>
                <PrijsLabelPil herkomst={r.herkomst} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
