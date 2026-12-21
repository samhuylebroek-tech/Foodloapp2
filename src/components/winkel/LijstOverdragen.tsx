/**
 * M9-D (D-07) — "Neem je lijst mee naar de winkel": kopiëren, delen, afdrukken en de webwinkel
 * openen. Werkt zonder netwerk (kopiëren, afdrukken). Foodlo bestelt nooit zelf: de tekst zegt
 * dat altijd, en "besteld" verschijnt nergens.
 */
import { veiligeExterneLink } from "@/lib/beveiliging/veilige-link";
import { ChevronDown, Copy, ExternalLink, Printer, Share2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/hooks/useOnline";
import type { CategorieId } from "@/lib/categorie";
import {
  lijstAlsTekst,
  perAfdeling,
  regelTekst,
  zoekLinks,
  type OverdrachtRegel,
} from "@/lib/supermarkt/overdracht";
import { winkelOpId, winkelsMetWebwinkel } from "@/lib/supermarkt/winkels";

export function LijstOverdragen({
  titel,
  regels,
  volgorde,
  correcties,
  standaardWinkel,
  onOvergedragen,
}: {
  titel: string;
  regels: readonly OverdrachtRegel[];
  volgorde?: readonly CategorieId[] | undefined;
  correcties?: Record<string, CategorieId> | undefined;
  /** Id uit winkels.ts (bv. de voorkeurswinkel). */
  standaardWinkel?: string | null | undefined;
  /** Na "Open de webwinkel": het mandje telt als meegenomen (nooit als besteld). */
  onOvergedragen?: ((winkel: string) => void) | undefined;
}) {
  const online = useOnline();
  const kopId = useId();
  const winkels = winkelsMetWebwinkel();
  const [winkelId, setWinkelId] = useState<string>(
    winkelOpId(standaardWinkel)?.webwinkel ? standaardWinkel! : (winkels[0]?.id ?? ""),
  );
  const [afdrukken, setAfdrukken] = useState(false);
  const winkel = winkelOpId(winkelId);
  const tekst = lijstAlsTekst(titel, regels, { volgorde, correcties });
  const links = winkel ? zoekLinks(winkel, regels) : [];

  async function kopieer() {
    try {
      await navigator.clipboard.writeText(tekst);
      toast.success("Je lijst staat op het klembord. Plak hem waar je wil.");
    } catch {
      toast.error("Kopiëren lukte niet. Duid de tekst hieronder aan en kopieer hem zelf.");
      setAfdrukken(true);
    }
  }

  async function deel() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: titel, text: tekst });
        return;
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return;
      }
    }
    await kopieer();
  }

  function druk() {
    setAfdrukken(true);
    // Eerst tonen, dan het afdrukvenster (de afdrukweergave toont alleen dit blok).
    window.setTimeout(() => {
      try {
        window.print();
      } catch {
        // geen afdrukvenster (bv. in een ingebouwde browser): de tekst staat op het scherm
      }
    }, 50);
  }

  return (
    <section aria-labelledby={kopId} className="paneel space-y-4 p-4" data-testid="overdragen">
      <h2 id={kopId} className="text-sectietitel">
        Neem je lijst mee naar de winkel
      </h2>
      <p className="text-base">
        Foodlo bestelt niet zelf. Je neemt je lijst mee en bestelt en betaalt zelf bij de winkel.
      </p>
      {!online ? (
        <p role="status" className="text-base text-muted-foreground">
          Je bent offline. Kopiëren en afdrukken werken gewoon; de webwinkel opent pas met internet.
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <Button variant="outline" className="h-14 text-base" onClick={() => void kopieer()}>
          <Copy className="size-5" aria-hidden />
          Kopieer mijn lijst
        </Button>
        <Button variant="outline" className="h-14 text-base" onClick={() => void deel()}>
          <Share2 className="size-5" aria-hidden />
          Deel
        </Button>
        <Button variant="outline" className="h-14 text-base" onClick={druk}>
          <Printer className="size-5" aria-hidden />
          Druk af
        </Button>
      </div>

      {winkels.length ? (
        <div className="space-y-3 border-t border-border/70 pt-4">
          <label htmlFor={`${kopId}-winkel`} className="block text-base font-semibold">
            Bij welke winkel bestel je?
          </label>
          <select
            id={`${kopId}-winkel`}
            value={winkelId}
            onChange={(e) => setWinkelId(e.target.value)}
            className="h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-base"
          >
            {winkels.map((w) => (
              <option key={w.id} value={w.id}>
                {w.naam}
              </option>
            ))}
          </select>
          {winkel?.webwinkel ? (
            <>
              {winkel.waarschuwing ? (
                <p
                  role="note"
                  data-testid="webwinkel-waarschuwing"
                  className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-base text-amber-950 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  {winkel.waarschuwing}
                </p>
              ) : null}
              <Button asChild className="h-14 w-full text-lg">
                <a
                  href={veiligeExterneLink(winkel.webwinkel)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onOvergedragen?.(winkel.naam)}
                >
                  <ExternalLink className="size-5" aria-hidden />
                  Open de webwinkel van {winkel.naam}
                </a>
              </Button>
              <p className="text-[0.95rem] text-muted-foreground">
                Opent de website van {winkel.naam} in een nieuw tabblad. Je meldt je daar zelf aan;
                Foodlo ziet niets van wat je daar doet.
              </p>
            </>
          ) : null}
          {links.some((l) => l.link) ? (
            <details className="group rounded-xl border border-border/70 p-3">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-base font-semibold text-primary">
                <ChevronDown
                  className="size-5 shrink-0 transition-transform group-open:rotate-180"
                  aria-hidden
                />
                Zoek per product bij {winkel?.naam}
              </summary>
              <ul className="mt-2 space-y-1">
                {links.map((l) => (
                  <li key={l.tekst} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 break-words text-base">{l.tekst}</span>
                    {l.link ? (
                      <a
                        href={veiligeExterneLink(l.link)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary underline underline-offset-4"
                        onClick={() => onOvergedragen?.(winkel!.naam)}
                      >
                        Zoek
                        <span className="sr-only">
                          {" "}
                          {l.tekst} bij {winkel?.naam}
                        </span>
                        <ExternalLink className="size-4" aria-hidden />
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
              {winkel && !winkel.zoekNagekeken ? (
                <p className="mt-2 text-[0.95rem] text-muted-foreground">
                  Werkt een zoeklink niet? Zoek dan zelf in de webwinkel; de winkel kan haar website
                  veranderd hebben.
                </p>
              ) : null}
            </details>
          ) : null}
        </div>
      ) : null}

      {afdrukken ? (
        <div
          className="foodlo-afdruk space-y-3 rounded-xl border border-border/70 p-3"
          data-testid="afdrukversie"
        >
          <p className="text-lg font-bold">{titel}</p>
          {perAfdeling(regels, volgorde, correcties).map((a) => (
            <div key={a.id}>
              <p className="font-semibold">{a.label}</p>
              <ul className="list-disc pl-6">
                {a.regels.map((r) => (
                  <li key={regelTekst(r)}>{regelTekst(r)}</li>
                ))}
              </ul>
            </div>
          ))}
          <label className="block text-[0.95rem] text-muted-foreground">
            Als tekst (om zelf te kopiëren)
            <textarea
              readOnly
              value={tekst}
              rows={6}
              className="mt-1 w-full rounded-lg border border-input bg-card p-2 text-base text-foreground"
            />
          </label>
        </div>
      ) : null}
    </section>
  );
}
