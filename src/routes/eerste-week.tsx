/**
 * M1 — "Je eerste week" (A-039/A-040): de korte start na een nieuw account.
 *
 * Vijf schermen, grote knoppen, altijd "Terug" en "Overslaan":
 *   1. Wie eet mee?            (jij + gezinsleden, kind of volwassene)
 *   2. Allergieën en dieet      (per persoon; voor gezinsleden met toestemming)
 *   3. Jullie voorkeuren        (tijd per avond, budget, kookniveau, toestellen)
 *   4. Voorraad bijhouden?      (ja / nee)
 *   5. Klaar                    → "Maak mijn eerste week" → voorstel → bewaren → lijst → Vandaag
 *
 * Privacy: zie `src/lib/eerste-week.ts`. Niets hiervan gaat naar een AI.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Loader2, Lock, Plus, Trash2, Wand2 } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ApparatuurKeuze } from "@/components/planner/KeukenProfiel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { usePlanProfiel } from "@/hooks/usePlanProfiel";
import { ALLERGENEN } from "@/lib/allergenen";
import { zetWeekbudget } from "@/lib/budget";
import {
  BUDGETTEN,
  gezinsPlan,
  naarKennismaking,
  stapFout,
  startKeuzes,
  STAPPEN,
  type StartKeuzes,
  type StartPersoon,
  type Stap,
} from "@/lib/eerste-week";
import { bewaarGezin, gezinsprofielenBeschikbaar } from "@/lib/eerste-week-db";
import { markeerNieuweGebruiker } from "@/lib/eerste-stappen";
import { zetVoorraadBijhouden } from "@/lib/intelligentie/voorraad-modus";
import { bewaarKennismaking, leesToestelKennismaking, naarWeekmenu } from "@/lib/kennismaking";
import { DIEETEN } from "@/lib/persoonlijke-voeding";
import type { Apparaat } from "@/lib/planner/apparatuur";
import type { Kookervaring } from "@/lib/planner/profiel";
import { lokaleDatum } from "@/lib/tijd";
import { useVoorkeuren } from "@/lib/voorkeuren";

export const Route = createFileRoute("/eerste-week")({
  head: () => ({
    meta: [
      { title: "Je eerste week — Foodlo" },
      {
        name: "description",
        content:
          "Vijf korte vragen: wie eet mee, allergieën, tijd en budget. Daarna maakt Foodlo je eerste weekmenu en je lijst.",
      },
    ],
  }),
  component: EersteWeek,
});

const TITELS: Record<Stap, string> = {
  wie: "Wie eet er mee?",
  voeding: "Allergieën en wat jullie eten",
  voorkeuren: "Jullie voorkeuren",
  voorraad: "Hou je je voorraad bij?",
  klaar: "Klaar voor je eerste week",
};

const aanKlasse =
  "flex min-h-14 items-center justify-between gap-2 rounded-2xl border-2 border-primary bg-secondary px-4 text-left text-base font-semibold";
const uitKlasse =
  "flex min-h-14 items-center justify-between gap-2 rounded-2xl border-2 border-transparent bg-card px-4 text-left text-base font-semibold ring-1 ring-border hover:bg-muted";

function Keuzes<T>({
  titel,
  uitleg,
  opties,
  waarde,
  zet,
  kolommen = 2,
}: {
  titel: string;
  uitleg?: ReactNode;
  opties: { w: T; label: string }[];
  waarde: T;
  zet: (w: T) => void;
  kolommen?: 1 | 2;
}) {
  const id = useId();
  return (
    <fieldset className="space-y-3" aria-describedby={uitleg ? `${id}-u` : undefined}>
      <legend className="text-lg font-bold">{titel}</legend>
      {uitleg ? (
        <p id={`${id}-u`} className="text-[0.95rem] text-muted-foreground">
          {uitleg}
        </p>
      ) : null}
      <div
        className={kolommen === 2 ? "grid grid-cols-1 gap-2 min-[400px]:grid-cols-2" : "grid gap-2"}
      >
        {opties.map((o) => {
          const aan = waarde === o.w;
          return (
            <button
              key={String(o.w)}
              type="button"
              aria-pressed={aan}
              onClick={() => zet(o.w)}
              className={aan ? aanKlasse : uitKlasse}
            >
              <span className="min-w-0">{o.label}</span>
              {aan ? <Check className="size-5 shrink-0 text-primary" aria-hidden /> : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function PersoonVoeding({
  p,
  zet,
}: {
  p: StartPersoon;
  zet: (deel: Partial<StartPersoon>) => void;
}) {
  const wie = p.ik ? "jij" : p.naam;
  return (
    <section
      aria-label={p.ik ? "Jij" : p.naam}
      className="paneel space-y-4 p-4"
      data-persoon={p.ik ? "ik" : p.naam}
    >
      <h2 className="text-sectietitel">{p.ik ? `${p.naam} (jij)` : p.naam}</h2>
      <fieldset className="space-y-2">
        <legend className="text-base font-semibold">Wat eet {wie}?</legend>
        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
          {DIEETEN.map((d) => {
            const aan = (p.dieet ?? "alles") === d.id;
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={aan}
                onClick={() => zet({ dieet: d.id })}
                className={aan ? aanKlasse : uitKlasse}
              >
                <span className="min-w-0">{d.naam}</span>
                {aan ? <Check className="size-5 shrink-0 text-primary" aria-hidden /> : null}
              </button>
            );
          })}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-base font-semibold">
          {p.ik ? "Jouw allergieën" : `Allergieën van ${p.naam}`}
        </legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENEN.map((a) => {
            const aan = p.allergieen.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={aan}
                onClick={() =>
                  zet({
                    allergieen: aan
                      ? p.allergieen.filter((x) => x !== a.id)
                      : [...p.allergieen, a.id],
                  })
                }
                className={
                  aan
                    ? "inline-flex min-h-12 items-center gap-1.5 rounded-full bg-primary px-4 text-base font-semibold text-primary-foreground"
                    : "inline-flex min-h-12 items-center rounded-full bg-card px-4 text-base font-semibold ring-1 ring-border hover:bg-muted"
                }
              >
                {aan ? <Check className="size-4" aria-hidden /> : null}
                {a.naam}
              </button>
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}

function EersteWeek() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, loading } = useAuth();
  const { weekmenu, zetWeekmenu } = useVoorkeuren();
  const plan = usePlanProfiel();
  const mijnNaam = String(user?.user_metadata?.["display_name"] ?? "");
  const [k, setK] = useState<StartKeuzes>(() => startKeuzes(mijnNaam));
  const [apparatuur, setApparatuur] = useState<Apparaat[] | null>(null);
  const [index, setIndex] = useState(0);
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);
  const [gezinsprofielen, setGezinsprofielen] = useState<boolean | null>(null);
  const stap = STAPPEN[index]!;

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/aanmelden" });
  }, [loading, user, navigate]);
  useEffect(() => {
    void gezinsprofielenBeschikbaar().then(setGezinsprofielen);
  }, []);
  // De naam komt soms pas na het laden van de sessie.
  useEffect(() => {
    if (!mijnNaam) return;
    setK((o) => ({
      ...o,
      personen: o.personen.map((p) =>
        p.ik && p.naam === "Ik" ? { ...p, naam: mijnNaam.split(" ")[0] || "Ik" } : p,
      ),
    }));
  }, [mijnNaam]);

  const zetPersoon = (sleutel: string, deel: Partial<StartPersoon>) =>
    setK((o) => ({
      ...o,
      personen: o.personen.map((p) => (p.sleutel === sleutel ? { ...p, ...deel } : p)),
    }));

  function volgende() {
    const f = stapFout(stap, k);
    setFout(f);
    if (f) return;
    setIndex((i) => Math.min(STAPPEN.length - 1, i + 1));
    window.scrollTo?.({ top: 0 });
  }
  function terug() {
    setFout(null);
    if (index > 0) return setIndex((i) => i - 1);
    // Eerste scherm: later beginnen. Vandaag toont dan de kaart "Wegwijs in Foodlo".
    markeerNieuweGebruiker();
    navigate({ to: "/" });
  }
  /** Overslaan: deze stap leeg laten (anderen zonder voorkeuren tellen dan niet mee). */
  function overslaan() {
    setFout(null);
    if (stap === "wie") setK((o) => ({ ...o, personen: o.personen.filter((p) => p.ik) }));
    if (stap === "voeding")
      setK((o) => ({
        ...o,
        toestemming: false,
        personen: o.personen.map((p) => ({ ...p, dieet: null, allergieen: [] })),
      }));
    if (stap === "voorraad") setK((o) => ({ ...o, voorraadBijhouden: null }));
    setIndex((i) => Math.min(STAPPEN.length - 1, i + 1));
  }

  async function maakEersteWeek() {
    if (!user) return;
    setBezig(true);
    try {
      const samenvoegen = gezinsprofielen === false;
      const kennis = naarKennismaking(k, {
        samenvoegen,
        bestaand: leesToestelKennismaking(user.id),
      });
      bewaarKennismaking(user.id, kennis);
      const w = naarWeekmenu(kennis);
      if (Object.keys(w).length) zetWeekmenu({ ...weekmenu, ...w });
      zetWeekbudget(user.id, k.budget);
      if (k.voorraadBijhouden !== null) zetVoorraadBijhouden(user.id, k.voorraadBijhouden);
      await plan
        .bewaar({
          kookervaring: k.kookervaring,
          weekbudget: k.budget,
          ...(apparatuur ? { apparatuur } : {}),
          ...(k.voorraadBijhouden !== null
            ? { voorraadniveau: k.voorraadBijhouden ? ("volledig" as const) : ("geen" as const) }
            : {}),
        })
        .catch(() => undefined);
      const gp = gezinsPlan(k);
      if (!samenvoegen && gp.leden.length) {
        await bewaarGezin(user.id, mijnNaam || k.personen[0]!.naam, gp);
        // Weg uit de cache (niet alleen "verouderd"): het voorstel wacht zo op het nieuwe gezin.
        qc.removeQueries({ queryKey: ["assistent-gezin"] });
        qc.removeQueries({ queryKey: ["huishouden"] });
      }
      markeerNieuweGebruiker();
      navigate({ to: "/week-samenstellen", search: { week: lokaleDatum(), eerste: 1 } });
    } catch {
      toast.error("Bewaren lukte niet. Er is niets verloren; probeer opnieuw.");
    } finally {
      setBezig(false);
    }
  }

  const anderen = k.personen.filter((p) => !p.ik);
  const metRegels = k.personen.filter(
    (p) => p.allergieen.length || (p.dieet && p.dieet !== "alles"),
  );

  return (
    <div className="min-h-screen bg-background px-4 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6">
      <main id="inhoud" className="mx-auto w-full max-w-xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Button variant="ghost" onClick={terug} className="-ml-2 min-h-12 text-base">
            <ArrowLeft className="size-5" aria-hidden />
            {index === 0 ? "Later" : "Terug"}
          </Button>
          {stap !== "klaar" ? (
            <Button variant="ghost" onClick={overslaan} className="min-h-12 text-base">
              Overslaan
            </Button>
          ) : null}
        </div>
        <div className="space-y-2">
          <p className="text-base font-semibold text-muted-foreground" data-testid="stap">
            Stap {index + 1} van {STAPPEN.length}
          </p>
          <div
            role="progressbar"
            aria-label="Voortgang"
            aria-valuemin={1}
            aria-valuemax={STAPPEN.length}
            aria-valuenow={index + 1}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${((index + 1) / STAPPEN.length) * 100}%` }}
            />
          </div>
          <h1 className="text-paginatitel">{TITELS[stap]}</h1>
        </div>

        {stap === "wie" ? (
          <div className="space-y-4">
            <p className="text-base text-muted-foreground">
              Foodlo kookt voor iedereen die meeëet, met de juiste porties. Kinderen hebben geen
              account nodig.
            </p>
            <ul className="space-y-3" aria-label="Wie eet mee">
              {k.personen.map((p) => (
                <li key={p.sleutel} className="paneel space-y-3 p-4">
                  {p.ik ? (
                    <p className="text-lg font-bold">{p.naam} (jij)</p>
                  ) : (
                    <>
                      <div className="flex items-end gap-2">
                        <label className="min-w-0 flex-1 space-y-1">
                          <span className="block text-base font-semibold">Naam</span>
                          <Input
                            value={p.naam}
                            maxLength={40}
                            onChange={(e) => zetPersoon(p.sleutel, { naam: e.target.value })}
                            className="h-12 text-base"
                          />
                        </label>
                        <Button
                          variant="outline"
                          size="icon"
                          className="size-12 shrink-0"
                          aria-label={`${p.naam || "Deze persoon"} weghalen`}
                          onClick={() =>
                            setK((o) => ({
                              ...o,
                              personen: o.personen.filter((x) => x.sleutel !== p.sleutel),
                            }))
                          }
                        >
                          <Trash2 className="size-5" aria-hidden />
                        </Button>
                      </div>
                      <div
                        role="group"
                        aria-label={`${p.naam || "Deze persoon"} is`}
                        className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2"
                      >
                        {(["volwassene", "kind"] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            aria-pressed={p.rol === r}
                            onClick={() => zetPersoon(p.sleutel, { rol: r })}
                            className={p.rol === r ? aanKlasse : uitKlasse}
                          >
                            {r === "kind" ? "Kind" : "Volwassene"}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              className="h-14 w-full text-base"
              disabled={k.personen.length >= 10}
              onClick={() =>
                setK((o) => ({
                  ...o,
                  personen: [
                    ...o.personen,
                    {
                      sleutel: `p${Date.now()}`,
                      naam: "",
                      rol: "volwassene",
                      ik: false,
                      dieet: null,
                      allergieen: [],
                    },
                  ],
                }))
              }
            >
              <Plus className="size-5" aria-hidden />
              Iemand toevoegen
            </Button>
          </div>
        ) : null}

        {stap === "voeding" ? (
          <div className="space-y-4">
            <p className="flex items-start gap-2 text-base text-muted-foreground">
              <Lock className="mt-1 size-4 shrink-0" aria-hidden />
              <span>
                Foodlo stelt nooit iets voor dat niet past bij een allergie of dieet. Dit is hulp,
                geen garantie: lees altijd het etiket. Jouw eigen keuzes blijven op dit toestel.
              </span>
            </p>
            {k.personen.map((p) => (
              <PersoonVoeding key={p.sleutel} p={p} zet={(d) => zetPersoon(p.sleutel, d)} />
            ))}
            {anderen.length ? (
              <div className="paneel space-y-2 p-4">
                <label className="flex min-h-12 items-start gap-3 text-base">
                  <input
                    type="checkbox"
                    className="mt-1 size-6 shrink-0"
                    checked={k.toestemming}
                    onChange={(e) => setK((o) => ({ ...o, toestemming: e.target.checked }))}
                  />
                  <span>
                    Ik geef toestemming om de allergieën en het dieet van{" "}
                    {anderen.map((p) => p.naam).join(", ")} te bewaren voor het plannen in ons
                    gezin. Ik mag dat voor hen beslissen (bv. als ouder).
                  </span>
                </label>
                <p className="text-[0.95rem] text-muted-foreground">
                  {gezinsprofielen === false
                    ? "Gezinsprofielen zijn nog niet actief. Tot dan gelden de allergieën en het strengste dieet van iedereen voor alle maaltijden, alleen op dit toestel."
                    : "Bewaard bij je gezin, niet zichtbaar voor anderen. Je kan het altijd wissen bij Gezin."}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {stap === "voorkeuren" ? (
          <div className="space-y-7">
            <Keuzes
              titel="Hoeveel tijd heb je op een gewone avond?"
              opties={[
                { w: 20 as const, label: "Tot 20 minuten" },
                { w: 30 as const, label: "Tot 30 minuten" },
                { w: 45 as const, label: "Tot 45 minuten" },
                { w: 0 as const, label: "Maakt niet uit" },
              ]}
              waarde={k.kooktijd}
              zet={(w) => setK((o) => ({ ...o, kooktijd: w }))}
            />
            <Keuzes
              titel="Budget per week (schatting)"
              uitleg="Foodlo rekent met vaste richtprijzen, geen winkelprijzen."
              opties={BUDGETTEN}
              waarde={k.budget}
              zet={(w) => setK((o) => ({ ...o, budget: w }))}
            />
            <Keuzes<Kookervaring>
              titel="Hoe goed kook je?"
              opties={[
                { w: "beginner", label: "Ik begin pas" },
                { w: "gemiddeld", label: "Gewone gerechten" },
                { w: "ervaren", label: "Ik kook graag en veel" },
              ]}
              waarde={k.kookervaring}
              zet={(w) => setK((o) => ({ ...o, kookervaring: w }))}
              kolommen={1}
            />
            <ApparatuurKeuze
              waarde={apparatuur ?? plan.apparatuur}
              aangenomen={!apparatuur && plan.apparatuurAangenomen}
              zet={setApparatuur}
            />
          </div>
        ) : null}

        {stap === "voorraad" ? (
          <Keuzes<boolean | null>
            titel="Wil je bijhouden wat je in huis hebt?"
            uitleg="Dan trekt Foodlo wat je hebt af van je lijst. Zonder voorraad telt niets als 'in huis'. Je kan dit later altijd veranderen."
            opties={[
              { w: true, label: "Ja, ik hou mijn voorraad bij" },
              { w: false, label: "Nee, liever niet" },
            ]}
            waarde={k.voorraadBijhouden}
            zet={(w) => setK((o) => ({ ...o, voorraadBijhouden: w }))}
            kolommen={1}
          />
        ) : null}

        {stap === "klaar" ? (
          <div className="space-y-4">
            <ul className="paneel space-y-2 p-4 text-base" aria-label="Samenvatting">
              <li>
                <strong>Wie eet mee:</strong> {k.personen.map((p) => p.naam).join(", ")} (
                {k.personen.length} {k.personen.length === 1 ? "persoon" : "personen"})
              </li>
              <li>
                <strong>Allergieën of dieet:</strong>{" "}
                {metRegels.length ? metRegels.map((p) => p.naam).join(", ") : "geen"}
              </li>
              <li>
                <strong>Tijd:</strong>{" "}
                {k.kooktijd ? `tot ${k.kooktijd} minuten per avond` : "maakt niet uit"}
              </li>
              <li>
                <strong>Budget:</strong> {k.budget ? `€ ${k.budget} per week` : "geen"}
              </li>
            </ul>
            <p className="text-base text-muted-foreground">
              Foodlo stelt nu een week voor met recepten uit de Foodlo-keuken. Jij kijkt het na en
              bewaart. Je boodschappenlijst vult zich vanzelf.
            </p>
          </div>
        ) : null}

        {fout ? (
          <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-base text-destructive">
            {fout}
          </p>
        ) : null}

        <div className="space-y-2 pt-2">
          {stap === "klaar" ? (
            <Button
              className="h-16 w-full text-lg"
              disabled={bezig || gezinsprofielen === null}
              onClick={() => void maakEersteWeek()}
            >
              {bezig ? (
                <Loader2 className="size-5 animate-spin" aria-hidden />
              ) : (
                <Wand2 className="size-5" aria-hidden />
              )}
              Maak mijn eerste week
            </Button>
          ) : (
            <Button className="h-16 w-full text-lg" onClick={volgende}>
              Volgende
            </Button>
          )}
          {stap === "klaar" ? (
            <Button
              variant="ghost"
              className="h-12 w-full text-base"
              onClick={() => {
                markeerNieuweGebruiker();
                navigate({ to: "/" });
              }}
            >
              Later, eerst rondkijken
            </Button>
          ) : null}
        </div>
      </main>
    </div>
  );
}
