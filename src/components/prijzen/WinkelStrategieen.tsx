/**
 * M10-C (DEEL 4G) — Dezelfde lijst, verschillende manieren van winkelen, naast elkaar:
 * goedkoopste winkel, voorkeurswinkel, alles bij één winkel, per product verdelen, per afdeling.
 * Bedragen zijn JOUW prijzen; levering en minimum alleen zoals jij ze invulde.
 */
import { euro as euroBedrag } from "@/lib/budget";
import type { Strategie } from "@/lib/prijzen/winkel-strategie";

const euro = (cent: number) => euroBedrag(cent / 100);

export function WinkelStrategieen({ strategieen }: { strategieen: readonly Strategie[] }) {
  if (!strategieen.length) return null;
  return (
    <div className="space-y-2" data-testid="winkel-strategieen">
      <p className="text-base text-muted-foreground">
        Met jouw prijzen. Levering en minimumbedrag alleen zoals jij ze invulde bij je winkels.
      </p>
      <ul className="divide-y divide-border/70 rounded-xl border">
        {strategieen.map((s) => (
          <li
            key={`${s.id}-${s.winkels.join("+")}`}
            className="space-y-1 px-3 py-3"
            data-strategie={s.id}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="min-w-0 flex-1 break-words text-lg font-semibold">{s.titel}</span>
              <span className="text-lg font-semibold tabular-nums">{euro(s.totaalCent)}</span>
            </div>
            <p className="text-[0.95rem] text-muted-foreground">
              Producten {euro(s.productenCent)}
              {s.leveringCent === null
                ? " · levering onbekend"
                : s.leveringCent > 0
                  ? ` · levering ${euro(s.leveringCent)}`
                  : " · geen leveringskosten (volgens jouw winkelinfo)"}
              {s.zonderPrijs ? ` · ${s.zonderPrijs} zonder prijs (niet meegeteld)` : ""}
              {s.verschilCent ? ` · ${euro(s.verschilCent)} duurder dan de goedkoopste aanpak` : ""}
            </p>
            {s.perWinkel.length > 1 ? (
              <details className="text-base">
                <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline-offset-4 hover:underline">
                  Wat koop je waar?
                </summary>
                <ul className="mt-1 space-y-1 pl-4">
                  {s.perWinkel.map((w) => (
                    <li key={w.winkel}>
                      <strong>{w.winkel}</strong> ({euro(w.cent)}): {w.producten.join(", ")}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {s.waarschuwingen.length ? (
              <ul className="space-y-0.5 text-[0.95rem]">
                {s.waarschuwingen.map((w) => (
                  <li key={w}>⚠ {w}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
