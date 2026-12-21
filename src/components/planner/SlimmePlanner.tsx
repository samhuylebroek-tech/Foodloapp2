/**
 * Bouwstenen voor "Stel mijn week samen" (P1): de weekcontext per dag en het voorstel per dag.
 * De logica zit in src/lib/planner/engine.ts; hier alleen weergave en knoppen.
 */
import { GesponsordBadge, useGesponsordeRecepten } from "@/components/ontdek/GesponsordPlek";
import { Link } from "@tanstack/react-router";
import {
  Check,
  Clock3,
  Coins,
  Compass,
  Info,
  Minus,
  PartyPopper,
  Plus,
  Repeat2,
  Soup,
  Sparkles,
  Undo2,
  Users,
  UtensilsCrossed,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { euro } from "@/lib/budget";
import type { HuishoudenLid } from "@/lib/gezin-veiligheid";
import {
  ALTERNATIEF_LABEL,
  bekendeKost,
  bronLabel,
  CHIPS,
  FILTER_TEKST,
  VERSOEPELBAAR,
  type AlternatiefSoort,
  type DagChip,
  type DagUitkomst,
  type LegeDagUitleg,
  type MenuVoorstel,
} from "@/lib/planner/engine";
import { cn } from "@/lib/utils";
import { labelVoor } from "./gedeeld";

const CHIP_ICOON: Record<DagChip, typeof Zap> = {
  "weinig-tijd": Zap,
  "niet-thuis": UtensilsCrossed,
  feestelijk: PartyPopper,
  restjes: Soup,
};

const pil = (aan: boolean) =>
  cn(
    "inline-flex min-h-12 items-center gap-1.5 rounded-full px-4 text-base font-semibold",
    aan ? "bg-primary text-primary-foreground" : "bg-card ring-1 ring-border hover:bg-muted",
  );

export type DagInstelling = {
  aan: boolean;
  /** null = het hele huishouden. */
  eters: string[] | null;
  chips: DagChip[];
  /** M1: extra gasten bovenop wie meeëet (porties). Weggelaten = 0. */
  gasten?: number;
};

export function DagContextKaart({
  datum,
  instelling,
  leden,
  bestaand,
  zet,
}: {
  datum: string;
  instelling: DagInstelling;
  leden: readonly HuishoudenLid[];
  /** Wat al gepland staat op het hoofdmoment ("Spaghetti bolognese"). */
  bestaand: string | null;
  zet: (deel: Partial<DagInstelling>) => void;
}) {
  const titelId = `dag-${datum}`;
  const eters = instelling.eters ?? leden.map((l) => l.id);
  const nietThuis = instelling.chips.includes("niet-thuis");
  return (
    <li
      aria-labelledby={titelId}
      data-dag={datum}
      className={cn("paneel space-y-3 p-4", !instelling.aan && "opacity-90")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={titelId} className="text-kaarttitel first-letter:uppercase">
          {labelVoor(datum)}
        </h3>
        <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 text-base font-semibold">
          <input
            type="checkbox"
            className="size-6 accent-[var(--primary)]"
            checked={instelling.aan}
            onChange={(e) => zet({ aan: e.target.checked })}
          />
          Plannen
        </label>
      </div>
      {bestaand ? (
        <p className="flex items-start gap-2 text-[0.95rem] text-muted-foreground">
          <Info className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>
            Staat al: <strong className="text-foreground">{bestaand}</strong>.
            {instelling.aan ? " Foodlo vraagt eerst of je dat wil vervangen." : ""}
          </span>
        </p>
      ) : null}
      {instelling.aan ? (
        <>
          <div
            role="group"
            aria-label={`Zo is ${labelVoor(datum)}`}
            className="flex flex-wrap gap-2"
          >
            {CHIPS.map((c) => {
              const aan = instelling.chips.includes(c.id);
              const I = CHIP_ICOON[c.id];
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={aan}
                  onClick={() =>
                    zet({
                      chips: aan
                        ? instelling.chips.filter((x) => x !== c.id)
                        : [...instelling.chips, c.id],
                    })
                  }
                  className={pil(aan)}
                >
                  {aan ? (
                    <Check className="size-4" aria-hidden />
                  ) : (
                    <I className="size-4" aria-hidden />
                  )}
                  {c.label}
                </button>
              );
            })}
          </div>
          {!nietThuis ? (
            <div
              role="group"
              aria-label={`Gasten op ${labelVoor(datum)}`}
              className="flex flex-wrap items-center gap-2"
              data-gasten={instelling.gasten ?? 0}
            >
              <span className="text-base font-medium" aria-hidden>
                Gasten
              </span>
              <Button
                variant="outline"
                size="icon"
                className="size-12"
                aria-label={`Een gast minder op ${labelVoor(datum)}`}
                disabled={!instelling.gasten}
                onClick={() => zet({ gasten: Math.max(0, (instelling.gasten ?? 0) - 1) })}
              >
                <Minus className="size-5" aria-hidden />
              </Button>
              <span
                className="min-w-8 text-center text-lg font-bold tabular-nums"
                aria-live="polite"
              >
                {instelling.gasten ?? 0}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="size-12"
                aria-label={`Een gast extra op ${labelVoor(datum)}`}
                disabled={(instelling.gasten ?? 0) >= 20}
                onClick={() => zet({ gasten: Math.min(20, (instelling.gasten ?? 0) + 1) })}
              >
                <Plus className="size-5" aria-hidden />
              </Button>
            </div>
          ) : null}
          {leden.length && !nietThuis ? (
            <div>
              <p
                id={`${titelId}-wie`}
                className="mb-2 flex items-center gap-2 text-base font-medium"
              >
                <Users className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                Wie eet mee?{" "}
                <span className="font-normal text-muted-foreground">
                  {eters.length === 1 ? "1 persoon" : `${eters.length} personen`}
                </span>
              </p>
              <div role="group" aria-labelledby={`${titelId}-wie`} className="flex flex-wrap gap-2">
                {leden.map((l) => {
                  const aan = eters.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      aria-pressed={aan}
                      aria-label={`${l.naam} eet mee op ${labelVoor(datum)}`}
                      onClick={() => {
                        const volgende = aan ? eters.filter((x) => x !== l.id) : [...eters, l.id];
                        // Nooit niemand: dan blijft de laatste staan.
                        if (!volgende.length) return;
                        zet({ eters: volgende.length === leden.length ? null : volgende });
                      }}
                      className={pil(aan)}
                    >
                      {aan ? <Check className="size-4" aria-hidden /> : null}
                      {l.naam}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </li>
  );
}

/** Gevulde en lege plaatsen (dagen of maaltijden) in een voorstel; niet thuis/restjes tellen niet. */
function plaatsen(menu: MenuVoorstel) {
  const gevuld = menu.dagen.filter((d) => d.status === "gekozen").length;
  const leeg = menu.dagen.filter((d) => d.status === "leeg").length;
  const datums = new Set(menu.dagen.map((d) => d.datum));
  const woord = datums.size === menu.dagen.length ? "dagen" : "maaltijden";
  return { gevuld, leeg, woord, enkel: woord === "dagen" ? "dag" : "maaltijd" };
}

export function MenuSamenvatting({
  menu,
  onBinnenBudget,
}: {
  menu: MenuVoorstel;
  /** M10-B: boven budget → knop "Houd me binnen mijn budget" (harde grens in de planner). */
  onBinnenBudget?: (() => void) | undefined;
}) {
  const over = menu.budget?.status === "over";
  const { gevuld, leeg, woord } = plaatsen(menu);
  return (
    <section
      aria-label="Kost van dit menu"
      className={cn(
        "flex items-start gap-3 rounded-2xl border p-4",
        over
          ? "border-[var(--honing)] bg-[var(--honing-zacht)] text-[var(--honing-foreground)]"
          : "border-border bg-card",
      )}
    >
      <Coins className="mt-0.5 size-6 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1 text-base">
        <p className="font-semibold" data-weekkost={menu.kost.totaal}>
          {menu.kost.geschat + menu.kost.nietGeschat === 0
            ? "Nog geen gerecht gekozen"
            : `Dit menu ≈ ${euro(menu.kost.totaal)} (schatting)`}
          {leeg > 0 && gevuld > 0 ? ` voor ${gevuld} van ${gevuld + leeg} ${woord}` : ""}
          {menu.budget ? ` · budget ${euro(menu.budget.bedrag)}` : ""}
        </p>
        {menu.budget ? (
          <p role="status">
            {over
              ? `${euro(-menu.budget.verschil)} boven je budget. Tik op "Goedkoper" bij een dag${onBinnenBudget ? " of laat Foodlo het hele menu binnen je budget houden" : ""}.`
              : `Binnen je budget: nog ongeveer ${euro(menu.budget.verschil)} over.`}
          </p>
        ) : (
          <p className="text-[0.95rem] text-muted-foreground">
            <Link to="/mijn-keuken" className="font-medium underline underline-offset-4">
              Stel een weekbudget in
            </Link>{" "}
            en Foodlo houdt er rekening mee.
          </p>
        )}
        {over && onBinnenBudget ? (
          <Button
            variant="outline"
            className="h-auto min-h-12 w-full whitespace-normal py-2 text-base sm:w-auto"
            onClick={onBinnenBudget}
            data-testid="binnen-budget"
          >
            Houd me binnen mijn budget
          </Button>
        ) : null}
        <p className="text-[0.95rem] text-muted-foreground">
          Vaste richtprijzen, geen winkelprijzen.
          {menu.kost.nietGeschat
            ? ` ${menu.kost.nietGeschat} ${menu.kost.nietGeschat === 1 ? "gerecht" : "gerechten"}: prijs onbekend (niet meegeteld).`
            : ""}
        </p>
      </div>
    </section>
  );
}

/**
 * A-002/A-003 — bovenaan het voorstel: hoeveel dagen leeg bleven en wat je kan doen. Allergie
 * en dieet versoepelt Foodlo nooit; "twee keer" en nieuwe recepten wel.
 */
export function LegeDagenSamenvatting({
  menu,
  onTweeKeer,
}: {
  menu: MenuVoorstel;
  /** Alleen als minstens één dag leeg bleef door "niet twee keer". */
  onTweeKeer?: (() => void) | undefined;
}) {
  const { leeg, woord, enkel } = plaatsen(menu);
  if (!leeg) return null;
  const herhaling = menu.dagen.some((d) => d.status === "leeg" && d.krapste === "herhaling");
  return (
    <section
      aria-labelledby="lege-dagen-titel"
      data-testid="lege-dagen"
      className="space-y-3 rounded-2xl border-2 border-dashed border-[var(--honing)] bg-[var(--honing-zacht)] p-4 text-[var(--honing-foreground)]"
    >
      <h2 id="lege-dagen-titel" className="text-lg font-bold leading-snug">
        {leeg === 1
          ? `Voor 1 ${enkel} vond Foodlo niets`
          : `Voor ${leeg} ${woord} vond Foodlo niets`}
      </h2>
      <p className="text-base">
        Foodlo kiest alleen uit je eigen recepten, en alleen wat past voor wie meeëet. Zo vul je de
        lege {leeg === 1 ? enkel : woord}:
      </p>
      <div className="flex flex-col gap-2 min-[480px]:flex-row min-[480px]:flex-wrap">
        {herhaling && onTweeKeer ? (
          <Button variant="outline" onClick={onTweeKeer}>
            <Repeat2 className="size-5" aria-hidden />
            Mag een gerecht twee keer
          </Button>
        ) : null}
        <Button asChild variant="outline">
          <Link to="/inspiratie">
            <Compass className="size-5" aria-hidden />
            Ideeën uit Ontdek
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/recepten/nieuw">
            <Plus className="size-5" aria-hidden />
            Recept toevoegen
          </Link>
        </Button>
      </div>
      <p className="text-[0.95rem]">
        Bewaar je een idee uit Ontdek in je kookboek, dan kan Foodlo het daarna voorstellen.
        Allergieën en dieet versoepelt Foodlo nooit.
      </p>
    </section>
  );
}

export function DagVoorstelKaart({
  uitkomst,
  momentLabel,
  bezig,
  melding,
  onAlternatief,
  onVersoepel,
  onTerug,
  restjes,
  uitleg,
}: {
  uitkomst: DagUitkomst;
  /** A-003: bij een lege dag, hoeveel recepten passen en voor wie het krapst is. */
  uitleg?: LegeDagUitleg | null | undefined;
  momentLabel: string | null;
  /** P3: geregistreerde restjes die op deze restjesdag nog goed zijn (richtwaarde). */
  restjes?: readonly { id: string; titel: string; porties: number }[] | undefined;
  bezig: boolean;
  /** Korte uitleg na een wissel of als er geen alternatief is. */
  melding: string | null;
  onAlternatief: (soort: AlternatiefSoort) => void;
  onVersoepel: () => void;
  /** M10-B: na een wissel — "Zet terug" (ongedaan maken van die ene wissel). */
  onTerug?: (() => void) | undefined;
}) {
  const k = uitkomst.keuze;
  const gesponsord = useGesponsordeRecepten();
  const titelId = `voorstel-${uitkomst.datum}-${uitkomst.moment ?? ""}`;
  const kost = bekendeKost(k?.kost);
  return (
    <li
      aria-labelledby={titelId}
      data-voorstel={uitkomst.datum}
      data-status={uitkomst.status}
      className="paneel space-y-3 p-4"
    >
      <p id={titelId} className="text-base font-bold text-muted-foreground first-letter:uppercase">
        {labelVoor(uitkomst.datum)}
        {momentLabel ? ` · ${momentLabel}` : ""}
      </p>
      {uitkomst.status === "niet-thuis" ? (
        <p className="text-base">Niemand thuis: niets gepland.</p>
      ) : uitkomst.status === "restjes" ? (
        restjes?.length ? (
          <div className="space-y-1" data-restjes-dag>
            <p className="text-base">Restjesdag. Op te eten (niets op je lijst):</p>
            <ul className="list-disc pl-6 text-base">
              {restjes.map((r) => (
                <li key={r.id} className="font-semibold">
                  {r.titel}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({r.porties} {r.porties === 1 ? "portie" : "porties"})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-base">Restjesdag: je eet op wat er nog is. Niets op je lijst.</p>
        )
      ) : uitkomst.status === "leeg" ? (
        <div className="space-y-2" role="status">
          <p className="text-base">{FILTER_TEKST[uitkomst.krapste ?? "herhaling"].waarom}</p>
          {uitleg ? (
            <p className="text-[0.95rem] text-muted-foreground" data-testid="lege-dag-uitleg">
              {uitleg.krapsteEter
                ? `Voor ${uitleg.krapsteEter.naam} ${uitleg.krapsteEter.passend === 1 ? "past" : "passen"} ${uitleg.krapsteEter.passend} van je ${uitleg.totaal} recepten.`
                : `Op deze dag ${uitleg.passend === 1 ? "past" : "passen"} ${uitleg.passend} van je ${uitleg.totaal} recepten.`}
            </p>
          ) : null}
          {uitkomst.krapste && VERSOEPELBAAR.includes(uitkomst.krapste) ? (
            <Button variant="outline" onClick={onVersoepel}>
              {FILTER_TEKST[uitkomst.krapste].versoepel}
            </Button>
          ) : (
            <p className="text-[0.95rem] text-muted-foreground">
              Allergieën en dieet versoepelt Foodlo nooit. Voeg een recept toe of kies een idee uit
              Ontdek (zie bovenaan).
            </p>
          )}
        </div>
      ) : k ? (
        <>
          <h3 className="text-kaarttitel" data-titel>
            {k.title}
          </h3>
          {/* M9 E-03: een gesponsord recept draagt zijn label ook hier. */}
          {gesponsord.get(k.id) ? <GesponsordBadge {...gesponsord.get(k.id)!} /> : null}
          {bronLabel(k.kandidaat.bron) ? (
            <p
              className="inline-flex min-h-8 items-center rounded-full bg-honing-zacht px-3 text-[0.95rem] font-semibold text-[var(--honing-foreground)]"
              data-bron={k.kandidaat.bron?.soort}
            >
              {bronLabel(k.kandidaat.bron)}
              {k.kandidaat.bron?.soort === "catalogus" ? " · Foodlo-keuken" : ""}
            </p>
          ) : null}
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-base text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-4" aria-hidden />
              {k.personen === 1 ? "1 persoon" : `${k.personen} personen`}
            </span>
            {k.minuten > 0 ? (
              <span className="inline-flex items-center gap-1.5" data-minuten={k.minuten}>
                <Clock3 className="size-4" aria-hidden />
                {k.minuten} min
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5" data-kost={kost ?? ""}>
              <Coins className="size-4" aria-hidden />
              {kost === null ? "prijs onbekend" : `≈ ${euro(kost)}`}
            </span>
          </p>
          <ul aria-label="Waarom" className="space-y-1">
            {k.redenen.map((r) => (
              <li key={r.tekst} className="flex items-start gap-2 text-base">
                <Sparkles className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                <span>{r.tekst}</span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-3">
            {(Object.keys(ALTERNATIEF_LABEL) as AlternatiefSoort[]).map((s) => (
              <Button
                key={s}
                variant="outline"
                disabled={bezig}
                onClick={() => onAlternatief(s)}
                aria-label={`${ALTERNATIEF_LABEL[s]} gerecht voor ${labelVoor(uitkomst.datum)}`}
              >
                {ALTERNATIEF_LABEL[s]}
              </Button>
            ))}
          </div>
        </>
      ) : null}
      {melding || onTerug ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {melding ? (
            <p role="status" className="min-w-0 flex-1 text-[0.95rem] text-muted-foreground">
              {melding}
            </p>
          ) : null}
          {onTerug ? (
            <Button
              variant="ghost"
              className="min-h-11 underline underline-offset-4"
              onClick={onTerug}
              aria-label={`Zet de wissel terug voor ${labelVoor(uitkomst.datum)}${momentLabel ? ` ${momentLabel}` : ""}`}
            >
              <Undo2 className="size-5" aria-hidden />
              Zet terug
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * A-010 — Foodlo stelt zelf een restjesdag voor als je geregistreerde restjes hebt die op een
 * dag van deze periode nog goed zijn. Eén tik zet die dag op "Restjesdag" (terug te draaien met
 * de knop van die dag). Alleen namen en porties, geen gezondheidsgegevens.
 */
export function RestjesdagVoorstel({
  datum,
  restjes,
  onKies,
}: {
  datum: string;
  restjes: readonly { id: string; titel: string; porties: number }[];
  onKies: () => void;
}) {
  const dag = labelVoor(datum).split(" ")[0] ?? labelVoor(datum);
  return (
    <section
      aria-labelledby="restjesdag-voorstel-titel"
      className="paneel space-y-3 p-4"
      data-testid="restjesdag-voorstel"
      data-datum={datum}
    >
      <h3 id="restjesdag-voorstel-titel" className="flex items-start gap-2 text-lg font-bold">
        <Soup className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0">Nog restjes? Maak {dag} een restjesdag</span>
      </h3>
      <p className="text-base">
        Je hebt nog{" "}
        {restjes
          .map((r) => `${r.titel} (${r.porties} ${r.porties === 1 ? "portie" : "porties"})`)
          .join(", ")}
        . Op {labelVoor(datum)} is dat meestal nog goed. Dan kook je die dag niet en komt er niets
        op je lijst.
      </p>
      <Button variant="outline" className="h-auto min-h-14 py-2 text-base" onClick={onKies}>
        Ja, {dag} wordt een restjesdag
      </Button>
    </section>
  );
}
