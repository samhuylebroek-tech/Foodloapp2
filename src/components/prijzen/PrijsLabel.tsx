/**
 * M9-D (D-02) — Het label bij een prijs, overal dezelfde woorden: "Winkelprijs van 3 dec.",
 * "Oudere prijs (2 okt.)", "Richtprijs", "Schatting", "Prijs onbekend", "Testprijs (verzonnen)".
 * Met de knop "Waar komt deze prijs vandaan?" klapt een korte uitleg open (geen popup: werkt
 * met toetsenbord, schermlezer en 200 % tekst zonder iets af te snijden).
 */
import { Info } from "lucide-react";
import { useId, useState } from "react";
import { prijsLabel, prijsUitleg, type PrijsHerkomst } from "@/lib/prijzen/herkomst";
import { cn } from "@/lib/utils";

const KLEUR: Record<PrijsHerkomst["soort"], string> = {
  geverifieerd: "border-primary/40 bg-secondary/70 text-foreground",
  ouder: "border-border bg-muted text-foreground",
  richtprijs: "border-border bg-muted text-foreground",
  geschat: "border-border bg-muted text-foreground",
  onbekend: "border-dashed border-border bg-transparent text-muted-foreground",
};

export function PrijsLabelPil({
  herkomst,
  className,
}: {
  herkomst: PrijsHerkomst;
  className?: string | undefined;
}) {
  return (
    <span
      data-prijslabel={herkomst.test ? "test" : herkomst.soort}
      className={cn(
        "inline-flex max-w-full items-center rounded-full border px-2.5 py-0.5 text-[0.95rem] font-medium leading-snug break-words",
        herkomst.test
          ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-100"
          : KLEUR[herkomst.soort],
        className,
      )}
    >
      {prijsLabel(herkomst)}
    </span>
  );
}

/** Pil + uitklapbare uitleg. `uitleg={false}` = alleen de pil (bv. per regel in een lange lijst). */
export function PrijsLabel({
  herkomst,
  uitleg = true,
  className,
}: {
  herkomst: PrijsHerkomst;
  uitleg?: boolean;
  className?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!uitleg) return <PrijsLabelPil herkomst={herkomst} className={className} />;
  return (
    <span
      className={cn("inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1", className)}
    >
      <PrijsLabelPil herkomst={herkomst} />
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-11 items-center gap-1 text-left text-[0.95rem] font-semibold text-primary underline underline-offset-4"
      >
        <Info className="size-4 shrink-0" aria-hidden />
        Waar komt deze prijs vandaan?
      </button>
      {open ? (
        <span id={id} role="note" className="block w-full text-[0.95rem] text-muted-foreground">
          {prijsUitleg(herkomst)}
        </span>
      ) : (
        <span id={id} hidden />
      )}
    </span>
  );
}
