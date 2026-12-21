/**
 * M10-C (DEEL 4D/4E/4G) — "Maak een menu binnen mijn budget".
 *
 * - Budget per week, dag, maaltijd of persoon; Foodlo rekent het om naar een weekbudget.
 * - Allergie en eetstijl zijn een harde regel (`magVoorstellen` in budgetmenu.ts).
 * - Past het niet, dan zegt Foodlo dat — met het goedkoopste menu dat het vond.
 * - Elk bedrag draagt zijn prijslabel (richtprijs, schatting, testprijs, jouw prijs).
 * - Per winkel: alleen een "goedkoopste" als elke winkel genoeg eigen prijzen heeft.
 */
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CalendarPlus, Check, Loader2, Minus, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PrijsLabelPil } from "@/components/prijzen/PrijsLabel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { useBudgetKandidaten } from "@/hooks/useBudgetKandidaten";
import { euro, leesBedrag, SCHATTING, type PrijsBron } from "@/lib/budget";
import { samengesteldeBron } from "@/lib/prijzen/bronnen";
import {
  BUDGET_PER,
  budgetUitsplitsing,
  goedkoopsteMenuPerWinkel,
  naarWeekbudget,
  stelBudgetmenuSamen,
  type BudgetPer,
  type WinkelBron,
} from "@/lib/prijzen/budgetmenu";
import { plusDag, zetBudgetmenuInWeek } from "@/lib/prijzen/budgetmenu-plannen";
import { besteEigenPrijs, eigenBron, type EigenPrijs } from "@/lib/prijzen/eigen";
import { lokaleDatum } from "@/lib/tijd";
import { winkelsMetPrijzen } from "@/lib/prijzen/vergelijk";

const DAGEN_KEUZE = [3, 5, 7] as const;

type Vraag = { weekEur: number; dagen: number; personen: number };

export function BudgetMenuGenerator({
  bron,
  bronNaam,
  eigenPrijzen,
  weekbudget,
}: {
  bron: PrijsBron;
  bronNaam: "richt" | "test" | "eigen";
  eigenPrijzen: readonly EigenPrijs[];
  weekbudget: number | null;
}) {
  const k = useBudgetKandidaten();
  const [bedragTekst, setBedragTekst] = useState(
    weekbudget ? String(weekbudget).replace(".", ",") : "",
  );
  const [per, setPer] = useState<BudgetPer>("week");
  const [dagen, setDagen] = useState<number>(7);
  const [personen, setPersonen] = useState(2);
  const [fout, setFout] = useState<string | null>(null);
  const [vraag, setVraag] = useState<Vraag | null>(null);
  const { user } = useAuth();
  const qc = useQueryClient();
  /** M10-B: "Zet dit menu in mijn weekmenu" — bezig, en de uitkomst (met terugzetten). */
  const [plannen, setPlannen] = useState<"vraag" | "bezig" | { tekst: string } | null>(null);

  function maak(e: React.FormEvent) {
    e.preventDefault();
    const bedrag = leesBedrag(bedragTekst);
    if (bedrag === null || bedrag <= 0) {
      setFout("Vul een bedrag in, bijvoorbeeld 60 of 59,50.");
      return;
    }
    setFout(null);
    setPlannen(null);
    setVraag({ weekEur: naarWeekbudget(bedrag, per, { dagen, personen }), dagen, personen });
  }

  const opties = vraag
    ? {
        budgetEur: vraag.weekEur,
        dagen: vraag.dagen,
        personen: vraag.personen,
        allergieen: k.allergieen,
        dieet: k.dieet,
        voorraad: k.voorraad,
      }
    : null;

  const menu = useMemo(
    () => (opties ? stelBudgetmenuSamen(k.kandidaten, { ...opties, bron }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k.kandidaten, bron, JSON.stringify(opties)],
  );

  // Meerdere winkels (4G): alleen met je eigen prijzen per winkel, nooit met de testwinkel.
  const winkels = useMemo(() => winkelsMetPrijzen(eigenPrijzen).slice(0, 4), [eigenPrijzen]);
  const perWinkel = useMemo(() => {
    if (!opties || bronNaam !== "eigen" || winkels.length < 1) return null;
    const bronnen: WinkelBron[] = winkels.map((w) => ({
      winkel: w,
      bron: samengesteldeBron(
        [eigenBron(eigenPrijzen, { winkel: w, winkelNaam: w }), SCHATTING],
        `Jouw prijzen bij ${w} + richtprijzen`,
      ),
      heeftEigenPrijs: (naam) => !!besteEigenPrijs(eigenPrijzen, naam, w),
    }));
    return goedkoopsteMenuPerWinkel(k.kandidaten, bronnen, opties);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k.kandidaten, eigenPrijzen, winkels.join("|"), bronNaam, JSON.stringify(opties)]);

  const uitsplitsing = vraag ? budgetUitsplitsing(vraag.weekEur, vraag) : null;

  async function zetInWeek() {
    if (!user || !menu || !vraag) return;
    setPlannen("bezig");
    try {
      const r = await zetBudgetmenuInWeek({
        userId: user.id,
        recepten: menu.keuzes.map((c) => ({
          id: c.recept.id,
          title: c.recept.title,
          bron: c.recept.bron === "catalogus" ? "catalogus" : "eigen",
        })),
        vanaf: plusDag(lokaleDatum(), 1),
        personen: vraag.personen,
      });
      void qc.invalidateQueries({ queryKey: ["meal_plan"] });
      void qc.invalidateQueries({ queryKey: ["shopping"] });
      if (r.nieuw) {
        void qc.invalidateQueries({ queryKey: ["planner-recepten"] });
        void qc.invalidateQueries({ queryKey: ["recipes"] });
      }
      setPlannen({ tekst: r.tekst });
      if (!r.gepland.length) return;
      toast.success(r.tekst, {
        duration: 15_000,
        action: {
          label: "Ongedaan maken",
          onClick: () =>
            void r
              .herstel()
              .then(() => {
                void qc.invalidateQueries();
                setPlannen({
                  tekst: "Teruggezet: je weekmenu en je lijst staan weer zoals ervoor.",
                });
              })
              .catch(() => toast.error("Terugzetten lukte niet helemaal. Kijk je weekmenu na.")),
        },
      });
    } catch {
      setPlannen(null);
      toast.error("Inplannen lukte niet. Er is niets veranderd. Probeer opnieuw.");
    }
  }

  return (
    <section aria-labelledby="budgetmenu" className="paneel space-y-4 p-4">
      <div className="space-y-1">
        <h2 id="budgetmenu" className="text-sectietitel">
          Menu binnen mijn budget
        </h2>
        <p className="text-base text-muted-foreground">
          Foodlo kiest de goedkoopste gerechten die passen bij je allergieën en eetstijl. Lukt het
          niet binnen je budget, dan zegt Foodlo dat eerlijk.
        </p>
      </div>

      <form onSubmit={maak} className="space-y-4" noValidate data-testid="budgetmenu-formulier">
        <div className="space-y-2">
          <label htmlFor="budgetmenu-bedrag" className="block text-base font-semibold">
            Hoeveel wil je uitgeven?
          </label>
          <div className="flex items-center gap-2">
            <span aria-hidden className="text-lg font-semibold">
              €
            </span>
            <Input
              id="budgetmenu-bedrag"
              inputMode="decimal"
              autoComplete="off"
              value={bedragTekst}
              onChange={(e) => setBedragTekst(e.target.value)}
              aria-invalid={!!fout}
              aria-describedby={fout ? "budgetmenu-fout" : undefined}
              className="h-14 max-w-[10rem] text-lg"
              placeholder="60"
            />
          </div>
          {fout ? (
            <p
              id="budgetmenu-fout"
              role="alert"
              className="text-base font-semibold text-destructive"
            >
              {fout}
            </p>
          ) : null}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-base font-semibold">Dat bedrag is…</legend>
          <div className="flex flex-wrap gap-2">
            {BUDGET_PER.map((b) => (
              <Button
                key={b.id}
                type="button"
                variant={per === b.id ? "default" : "outline"}
                aria-pressed={per === b.id}
                onClick={() => setPer(b.id)}
                className="h-12 px-4 text-base"
              >
                {per === b.id ? <Check className="size-5" aria-hidden /> : null}
                {b.label}
              </Button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-base font-semibold">Voor hoeveel avonden?</legend>
          <div className="flex flex-wrap gap-2">
            {DAGEN_KEUZE.map((d) => (
              <Button
                key={d}
                type="button"
                variant={dagen === d ? "default" : "outline"}
                aria-pressed={dagen === d}
                onClick={() => setDagen(d)}
                className="h-12 min-w-[6rem] px-4 text-base"
              >
                {dagen === d ? <Check className="size-5" aria-hidden /> : null}
                {d} avonden
              </Button>
            ))}
          </div>
        </fieldset>

        <div className="space-y-2">
          <span id="budgetmenu-personen-label" className="block text-base font-semibold">
            Voor hoeveel personen?
          </span>
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-labelledby="budgetmenu-personen-label"
          >
            <Button
              type="button"
              variant="outline"
              className="size-12"
              onClick={() => setPersonen((p) => Math.max(1, p - 1))}
              disabled={personen <= 1}
              aria-label="Eén persoon minder"
            >
              <Minus className="size-5" aria-hidden />
            </Button>
            <output
              aria-live="polite"
              className="min-w-[4.5rem] text-center text-lg font-semibold"
              data-testid="budgetmenu-personen"
            >
              {personen} {personen === 1 ? "persoon" : "personen"}
            </output>
            <Button
              type="button"
              variant="outline"
              className="size-12"
              onClick={() => setPersonen((p) => Math.min(12, p + 1))}
              disabled={personen >= 12}
              aria-label="Eén persoon meer"
            >
              <Plus className="size-5" aria-hidden />
            </Button>
          </div>
        </div>

        <Button type="submit" className="h-14 w-full text-lg sm:w-auto" disabled={!k.klaar}>
          <Sparkles className="size-5" aria-hidden />
          {k.klaar ? "Maak mijn menu" : "Recepten laden…"}
        </Button>
        <p className="text-[0.95rem] text-muted-foreground">Prijzen: {bron.naam}.</p>
      </form>

      {menu && vraag && uitsplitsing ? (
        <div className="space-y-4" data-testid="budgetmenu-resultaat">
          <div
            role="status"
            className={
              "rounded-xl border-2 p-3 text-base " +
              (menu.haalbaar ? "border-primary/60 bg-primary/5" : "border-destructive/60")
            }
            data-haalbaar={menu.haalbaar ? "ja" : "nee"}
            data-testid="budgetmenu-uitleg"
          >
            <p className="font-semibold">{menu.uitleg}</p>
          </div>

          <dl className="grid grid-cols-2 gap-2 text-base" data-testid="budgetmenu-uitsplitsing">
            <div className="rounded-xl bg-muted/50 p-3">
              <dt className="text-muted-foreground">Budget per week</dt>
              <dd className="text-lg font-semibold tabular-nums">{euro(uitsplitsing.week)}</dd>
            </div>
            <div className="rounded-xl bg-muted/50 p-3">
              <dt className="text-muted-foreground">Per avond</dt>
              <dd className="text-lg font-semibold tabular-nums">{euro(uitsplitsing.maaltijd)}</dd>
            </div>
            <div className="rounded-xl bg-muted/50 p-3">
              <dt className="text-muted-foreground">Per persoon per week</dt>
              <dd className="text-lg font-semibold tabular-nums">
                {euro(uitsplitsing.persoonPerWeek)}
              </dd>
            </div>
            <div className="rounded-xl bg-muted/50 p-3">
              <dt className="text-muted-foreground">Per persoon per avond</dt>
              <dd className="text-lg font-semibold tabular-nums">
                {euro(uitsplitsing.persoonPerMaaltijd)}
              </dd>
            </div>
          </dl>

          {menu.keuzes.length ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-lg">
                  Samen <strong className="tabular-nums">{euro(menu.totaalEur)}</strong> voor{" "}
                  {menu.personen} {menu.personen === 1 ? "persoon" : "personen"}
                </p>
                <PrijsLabelPil herkomst={menu.herkomst} />
              </div>
              <ol
                className="divide-y divide-border/70 rounded-xl border"
                data-testid="budgetmenu-lijst"
              >
                {menu.keuzes.map((c) => (
                  <li
                    key={c.recept.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3"
                  >
                    <span className="min-w-0 flex-1 break-words">
                      <span className="block text-[0.95rem] text-muted-foreground">
                        Avond {c.dag + 1}
                      </span>
                      {c.recept.bron === "eigen" ? (
                        <Link
                          to="/recepten/$id"
                          params={{ id: c.recept.id }}
                          className="text-lg font-semibold underline-offset-4 hover:underline"
                        >
                          {c.recept.title}
                        </Link>
                      ) : (
                        <Link
                          to="/inspiratie/$id"
                          params={{ id: c.recept.id }}
                          className="text-lg font-semibold underline-offset-4 hover:underline"
                        >
                          {c.recept.title}
                        </Link>
                      )}
                      {c.hergebruik.length || c.inHuis.length ? (
                        <span className="block text-[0.95rem] text-muted-foreground">
                          {c.hergebruik.length
                            ? `Deelt ${c.hergebruik.join(", ")} met een ander gerecht`
                            : ""}
                          {c.hergebruik.length && c.inHuis.length ? " · " : ""}
                          {c.inHuis.length ? `Al in huis: ${c.inHuis.join(", ")}` : ""}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <span className="text-lg font-semibold tabular-nums">{euro(c.kostEur)}</span>
                      <PrijsLabelPil herkomst={c.herkomst} />
                    </span>
                  </li>
                ))}
              </ol>
              {menu.hergebruik.length ? (
                <p className="text-base">
                  Minder overschot: {menu.hergebruik.join(", ")} gebruik je in meer dan één gerecht.
                </p>
              ) : null}
              <section
                aria-labelledby="budgetmenu-plannen"
                className="paneel space-y-2 p-4"
                data-testid="budgetmenu-plannen"
              >
                <h3 id="budgetmenu-plannen" className="text-lg font-semibold">
                  Zet dit menu in je weekmenu
                </h3>
                {plannen && typeof plannen === "object" ? (
                  <p role="status" className="text-base" data-testid="budgetmenu-gepland">
                    {plannen.tekst}
                  </p>
                ) : (
                  <>
                    <p className="text-base">
                      Vanaf morgen, elke avond één gerecht. Staat er op een avond al iets, dan slaat
                      Foodlo die avond over. Recepten uit de Foodlo-keuken komen eerst in je
                      kookboek (bron: Foodlo-keuken).
                    </p>
                    <Button
                      type="button"
                      className="h-auto min-h-12 w-full whitespace-normal py-2 text-base sm:w-auto"
                      disabled={!user || plannen === "bezig"}
                      onClick={() => void zetInWeek()}
                    >
                      {plannen === "bezig" ? (
                        <Loader2 className="size-5 animate-spin" aria-hidden />
                      ) : (
                        <CalendarPlus className="size-5" aria-hidden />
                      )}
                      {plannen === "bezig"
                        ? "Bezig met inplannen…"
                        : "Zet dit menu in mijn weekmenu"}
                    </Button>
                  </>
                )}
              </section>
            </>
          ) : null}

          {menu.overgeslagen.onveilig || menu.overgeslagen.zonderPrijs ? (
            <p
              className="text-[0.95rem] text-muted-foreground"
              data-testid="budgetmenu-overgeslagen"
            >
              {menu.overgeslagen.onveilig
                ? `${menu.overgeslagen.onveilig} gerecht${menu.overgeslagen.onveilig === 1 ? "" : "en"} overgeslagen omdat ze niet passen bij je allergieën of eetstijl. `
                : ""}
              {menu.overgeslagen.zonderPrijs
                ? `${menu.overgeslagen.zonderPrijs} gerecht${menu.overgeslagen.zonderPrijs === 1 ? "" : "en"} overgeslagen omdat Foodlo te weinig prijzen kent.`
                : ""}
            </p>
          ) : null}

          {bronNaam === "eigen" ? (
            <section
              aria-labelledby="budgetmenu-winkels"
              className="space-y-2"
              data-testid="budgetmenu-winkels"
            >
              <h3 id="budgetmenu-winkels" className="text-lg font-semibold">
                Hetzelfde budget, per winkel
              </h3>
              {!perWinkel ? (
                <p className="text-base text-muted-foreground">
                  Vul eerst prijzen in van wat je kocht, met de winkel erbij.{" "}
                  <Link to="/vergelijken" className="font-semibold underline underline-offset-4">
                    Prijzen invullen
                  </Link>
                </p>
              ) : (
                <>
                  <ul className="divide-y divide-border/70 rounded-xl border">
                    {perWinkel.winkels.map((w) => (
                      <li
                        key={w.winkel}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3"
                      >
                        <span className="min-w-0 flex-1 break-words">
                          <span className="text-lg font-semibold">
                            {w.winkel}
                            {perWinkel.beste === w.winkel ? " — goedkoopst" : ""}
                          </span>
                          <span className="block text-[0.95rem] text-muted-foreground">
                            {Math.round(w.winkeldekking * 100)} % met jouw prijzen van deze winkel,
                            de rest richtprijzen
                          </span>
                        </span>
                        <span className="flex flex-col items-end gap-1">
                          <span className="text-lg font-semibold tabular-nums">
                            {euro(w.menu.totaalEur)}
                          </span>
                          <PrijsLabelPil herkomst={w.menu.herkomst} />
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-base" data-testid="budgetmenu-winkel-reden">
                    {perWinkel.reden}
                    {perWinkel.besparingEur
                      ? ` Verschil met de duurste: ${euro(perWinkel.besparingEur)}.`
                      : ""}
                  </p>
                </>
              )}
            </section>
          ) : (
            <p className="text-[0.95rem] text-muted-foreground">
              Kies hierboven "Jouw eigen prijzen" om dit menu per winkel te vergelijken.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
