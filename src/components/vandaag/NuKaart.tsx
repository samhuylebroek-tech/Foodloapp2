/**
 * WP3 — de "Nu"-kaart bovenaan Vandaag: één ding dat nu telt, één knop.
 * Welke stap het is, beslist `hoofdStap` (lib/vandaag.ts); deze kaart toont hem alleen.
 */
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChefHat,
  Clock3,
  Loader2,
  Plus,
  ShoppingCart,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { RecipePhoto } from "@/components/RecipePhoto";
import { VanavondVoorstellen } from "@/components/kringloop/VanavondVoorstellen";
import { RestjesVoorstel } from "@/components/kringloop/RestjesVoorstel";
import type { Recipe } from "@/lib/types";
import { duurLabel } from "@/lib/kookstand";
import { opsomming, type ReceptVandaag, type Stap, type Tijdsplan } from "@/lib/vandaag";
import { useT } from "@/lib/voorkeuren";
import { useEtersOordelen, useMaaltijdEters } from "@/hooks/useMaaltijdEters";
import { MaaltijdVeiligheid } from "@/components/veiligheid/EtersOordeel";

const knopHoofd =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-inkt-foreground px-6 text-lg font-semibold text-inkt hover:bg-inkt-foreground/90 disabled:opacity-70";
const knopTweede =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-inkt-foreground/40 px-6 text-lg font-semibold text-inkt-foreground hover:bg-white/10";

function momentLabel(moment: string) {
  const m = moment.trim();
  return m ? m.charAt(0).toUpperCase() + m.slice(1) : "Vandaag";
}

/** Eén zin over de timing, in gewone taal (review 2026-11-12, punt 8). */
function tijdregel(plan: Tijdsplan | null | undefined, t: (s: string) => string): string | null {
  if (!plan) return null;
  const duur = duurLabel(plan.duurMin * 60);
  if (plan.soort === "later")
    return `${t("Begin om")} ${plan.beginOm} · ${duur} · ${t("aan tafel om")} ${plan.aanTafel}`;
  return plan.laat
    ? `${t("Begin nu")}: ${t("het duurt")} ${duur}, ${t("dan eet je rond")} ${plan.aanTafel}`
    : `${t("Begin nu, dan eet je om")} ${plan.aanTafel}`;
}

function kooktijd(r: ReceptVandaag) {
  const min = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0);
  return min > 0 ? duurLabel(min * 60) : null;
}

export function NuKaart({
  stap,
  datum,
  groet,
  laden,
  recepten,
  bezig,
  onZetOpLijst,
}: {
  stap: Stap | null;
  datum: string;
  groet: string;
  laden: boolean;
  recepten: Recipe[];
  bezig: boolean;
  /** "Zet op mijn lijst" voor wat er vandaag ontbreekt. */
  onZetOpLijst: () => void;
}) {
  const t = useT();
  const recept =
    stap && "recept" in stap
      ? stap.recept
      : stap?.soort === "morgen" || stap?.soort === "gekookt"
        ? (stap.maaltijd?.recept ?? null)
        : null;

  let label: string | null = null;
  let titel: ReactNode = null;
  let uitleg: ReactNode = null;
  let acties: ReactNode = null;
  let extra: ReactNode = null;
  // Ronde 3, "Iets anders vanavond" (FR-V-10): alleen als er vandaag een recept gepland is.
  const [anders, setAnders] = useState(false);
  const gepland =
    stap?.soort === "aanvullen" || stap?.soort === "winkelen" || stap?.soort === "koken"
      ? {
          planId: stap.maaltijd.id,
          huidigReceptId: stap.recept.id,
          huidigeTitel: stap.recept.title,
        }
      : null;
  // Fase 1: wie eet mee en is het gerecht veilig voor iedereen? (zelfde oordeel als Week en recept)
  const navigate = useNavigate();
  const veiligPlan =
    gepland?.planId ??
    (stap?.soort === "morgen" && stap.maaltijd?.recept ? stap.maaltijd.id : null);
  const mee = useMaaltijdEters(veiligPlan ? [veiligPlan] : []);
  const oordelen = useEtersOordelen(
    veiligPlan && recept ? [{ sleutel: veiligPlan, recept, eters: mee.etersVan(veiligPlan) }] : [],
    mee,
  );
  const veiligheid =
    veiligPlan && recept ? (
      <MaaltijdVeiligheid
        className="mt-4 max-w-md"
        planId={veiligPlan}
        titel={recept.title}
        oordeel={oordelen[veiligPlan]}
        mee={mee}
        toon="inkt"
        onAnder={gepland ? () => setAnders(true) : undefined}
        onVervanger={(ingredient) =>
          void navigate({
            to: "/recepten/$id",
            params: { id: recept.id },
            search: { vervang: ingredient, plan: veiligPlan },
          })
        }
      />
    ) : null;
  // Timing: bij aanvullen en winkelen altijd; bij koken alleen als "begin om" er nog niet staat.
  const tijd =
    stap?.soort === "aanvullen" || stap?.soort === "winkelen"
      ? tijdregel(stap.plan, t)
      : stap?.soort === "koken" && !stap.beginOm
        ? tijdregel(stap.plan, t)
        : null;

  const naarRecept = (r: ReceptVandaag, tekst: string) => (
    <Link to="/recepten/$id" params={{ id: r.id }} className={knopTweede}>
      {t(tekst)}
    </Link>
  );
  const startKoken = (r: ReceptVandaag, hoofd: boolean) => (
    <Link
      to="/recepten/$id"
      params={{ id: r.id }}
      search={gepland ? { koken: true, plan: gepland.planId } : { koken: true }}
      className={hoofd ? knopHoofd : knopTweede}
    >
      <ChefHat className="size-6" aria-hidden />
      {t("Start koken")}
    </Link>
  );

  switch (stap?.soort) {
    case "hervatten":
      label = t("Je was aan het koken");
      titel = t(stap.recept.title);
      uitleg = `${t("Stap")} ${stap.stap + 1} ${t("van")} ${stap.recept.stappen}`;
      acties = (
        <>
          <Link to="/recepten/$id" params={{ id: stap.recept.id }} className={knopHoofd}>
            <ChefHat className="size-6" aria-hidden />
            {t("Ga verder met koken")}
          </Link>
        </>
      );
      break;
    case "aanvullen":
      label = `${t(momentLabel(stap.maaltijd.meal_type))} ${t("vandaag")}`;
      titel = t(stap.recept.title);
      uitleg = `${t("Nog nodig")}: ${opsomming(stap.ontbreekt)}.`;
      acties = (
        <>
          <button type="button" onClick={onZetOpLijst} disabled={bezig} className={knopHoofd}>
            {bezig ? (
              <Loader2 className="size-6 animate-spin" aria-hidden />
            ) : (
              <ShoppingCart className="size-6" aria-hidden />
            )}
            {t("Zet op mijn lijst")}
          </button>
          {startKoken(stap.recept, false)}
        </>
      );
      break;
    case "winkelen":
      label = `${t(momentLabel(stap.maaltijd.meal_type))} ${t("vandaag")}`;
      titel = t(stap.recept.title);
      uitleg = `${t("Op je lijst, nog te kopen")}: ${opsomming(stap.nogKopen)}.`;
      acties = (
        <>
          <Link to="/boodschappen" className={knopHoofd}>
            <ShoppingCart className="size-6" aria-hidden />
            {t("Naar mijn lijst")}
          </Link>
          {startKoken(stap.recept, false)}
        </>
      );
      break;
    case "koken": {
      label = `${t(momentLabel(stap.maaltijd.meal_type))} ${t("vandaag")}`;
      titel = t(stap.recept.title);
      const duur = kooktijd(stap.recept);
      uitleg = stap.beginOm
        ? `${t("Alles in huis.")} ${t("Begin om")} ${stap.beginOm}${duur ? ` (${duur})` : ""}.`
        : `${t("Alles in huis.")}${duur ? ` ${t("Klaar in")} ${duur}.` : ""}`;
      acties = (
        <>
          {startKoken(stap.recept, true)}
          {naarRecept(stap.recept, "Bekijk recept")}
        </>
      );
      break;
    }
    case "zonder-recept":
      label = `${t(momentLabel(stap.maaltijd.meal_type))} ${t("vandaag")}`;
      titel = t(stap.maaltijd.custom_title ?? "Maaltijd");
      uitleg = t("Nog zonder recept. Koppel er een, dan rekent Foodlo je boodschappen uit.");
      acties = (
        <Link to="/planner" className={knopHoofd}>
          {t("Naar het weekmenu")}
          <ArrowRight className="size-5" aria-hidden />
        </Link>
      );
      break;
    case "morgen":
      label = t("Morgen");
      if (!stap.maaltijd) {
        titel = t("Nog niets gepland");
        uitleg = t("Kies vast iets, dan staat je lijst morgen klaar.");
        acties = (
          <Link to="/planner" className={knopHoofd}>
            <CalendarDays className="size-6" aria-hidden />
            {t("Plan morgen")}
          </Link>
        );
      } else {
        titel = t(stap.maaltijd.recept?.title ?? stap.maaltijd.custom_title ?? "Maaltijd");
        uitleg = stap.ontbreekt.length
          ? `${t("Nog nodig voor morgen")}: ${opsomming(stap.ontbreekt)}.`
          : stap.maaltijd.recept
            ? t("Alles in huis of op je lijst.")
            : null;
        acties = stap.ontbreekt.length ? (
          <Link to="/aanvullen" className={knopHoofd}>
            <ShoppingCart className="size-6" aria-hidden />
            {t("Bekijk wat ontbreekt")}
          </Link>
        ) : stap.maaltijd.recept ? (
          <Link to="/recepten/$id" params={{ id: stap.maaltijd.recept.id }} className={knopHoofd}>
            {t("Bekijk recept")}
          </Link>
        ) : null;
      }
      break;
    case "gekookt":
      // P3: na "Klaar" (kookstand of "Gekookt"): rust, geen nieuwe taak.
      label = `${t(momentLabel(stap.maaltijd.meal_type))} ${t("vandaag")}`;
      titel = t(stap.maaltijd.recept?.title ?? stap.maaltijd.custom_title ?? "Maaltijd");
      uitleg = t("Gekookt. Smakelijk!");
      acties = (
        <Link to="/planner" className={knopTweede}>
          <CalendarDays className="size-6" aria-hidden />
          {t("Naar het weekmenu")}
        </Link>
      );
      break;
    case "kiezen":
      titel = t("Wat eten we vandaag?");
      uitleg = t("Er staat nog niets gepland. Kies een gerecht uit je recepten.");
      extra = (
        <>
          <RestjesVoorstel />
          <VanavondVoorstellen recepten={recepten} />
        </>
      );
      acties = (
        <Link to="/planner" className={knopTweede}>
          <Plus className="size-5" aria-hidden />
          {t("Gerecht kiezen")}
        </Link>
      );
      break;
    case "eerste-recept":
      titel = t("Wat eten we vandaag?");
      uitleg = t("Bewaar eerst een recept dat je lekker vindt. Daarna kan je het inplannen.");
      acties = (
        <Link to="/recepten/nieuw" className={knopHoofd}>
          <Plus className="size-5" aria-hidden />
          {t("Recept toevoegen")}
        </Link>
      );
      break;
  }

  return (
    <section
      aria-labelledby="vandaag-groet"
      className="relative mb-8 overflow-hidden rounded-[2rem] bg-inkt text-inkt-foreground shadow-kaart"
    >
      <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="flex flex-col p-6 sm:p-8 lg:p-10">
          <p className="flex items-center gap-2 text-base font-medium text-inkt-zacht">
            <CalendarDays className="size-5" aria-hidden />
            {datum}
          </p>
          <h1 id="vandaag-groet" className="mt-1 text-sectietitel text-inkt-foreground">
            {groet}
          </h1>

          <div className="mt-6 md:mt-auto md:pt-8" aria-live="polite">
            {laden || !stap ? (
              <p className="text-lg text-inkt-zacht">
                {t("Even kijken wat er op het menu staat…")}
              </p>
            ) : (
              <div data-nu={stap.soort}>
                {label ? (
                  <p className="text-base font-semibold uppercase tracking-[0.12em] hyphens-auto text-[var(--honing)]">
                    {label}
                  </p>
                ) : null}
                <h2 className="mt-2 text-heldentitel text-inkt-foreground">{titel}</h2>
                {uitleg ? <p className="mt-3 max-w-md text-lg text-inkt-zacht">{uitleg}</p> : null}
                {tijd ? (
                  <p
                    className="mt-3 flex max-w-md items-start gap-2 text-lg font-semibold text-inkt-foreground"
                    data-testid="tijdregel"
                  >
                    <Clock3 className="mt-1 size-5 shrink-0 text-[var(--honing)]" aria-hidden />
                    <span>{tijd}</span>
                  </p>
                ) : null}
                {extra}
                {acties ? (
                  <div className="mt-6 flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
                    {acties}
                  </div>
                ) : null}
              </div>
            )}
            {/* Fase 1: veiligheid voor wie meeëet, buiten de hoofdacties (één hoofdknop + één tweede). */}
            {!laden && stap ? veiligheid : null}
            {/* Buiten de hoofdkaart-acties: de kaart houdt één hoofdactie en hooguit één tweede. */}
            {!laden && gepland ? (
              <div className="mt-4 flex flex-wrap items-center gap-x-6">
                {/* P3: al gekookt (zonder kookstand)? Dan meteen "Klaar met koken". */}
                <Link
                  to="/recepten/$id"
                  params={{ id: gepland.huidigReceptId }}
                  search={{ klaar: true, plan: gepland.planId }}
                  className="inline-flex min-h-12 items-center gap-2 text-base font-semibold text-inkt-foreground underline underline-offset-4"
                >
                  <Check className="size-5" aria-hidden />
                  {t("Gekookt")}
                </Link>
                <button
                  type="button"
                  onClick={() => setAnders((a) => !a)}
                  aria-expanded={anders}
                  className="inline-flex min-h-12 items-center gap-2 text-base font-semibold text-inkt-foreground underline underline-offset-4"
                >
                  {anders ? t("Toch niet") : t("Iets anders vanavond?")}
                </button>
                {anders ? (
                  <div className="basis-full">
                    <VanavondVoorstellen recepten={recepten} vervang={gepland} />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {recept ? (
          <Link
            to="/recepten/$id"
            params={{ id: recept.id }}
            tabIndex={-1}
            aria-hidden
            className="relative order-first block aspect-[16/9] overflow-hidden md:order-none md:aspect-auto md:min-h-full"
          >
            <RecipePhoto
              path={recept.image_url ?? null}
              alt=""
              recept={recept}
              voorrang
              className="absolute inset-0 size-full"
              icoonClassName="size-28 max-h-28 max-w-28"
            />
          </Link>
        ) : (
          <div className="omslag omslag-groen hidden min-h-56 md:block" aria-hidden />
        )}
      </div>
    </section>
  );
}
