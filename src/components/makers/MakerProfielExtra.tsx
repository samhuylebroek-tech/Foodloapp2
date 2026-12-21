/**
 * M9 E-01 — de rest van het makerprofiel: profielfoto, omslag en sociale links (voorstel 0031).
 * - Foto's: verkleind op het toestel, in je eigen map van `maker-fotos`; altijd te verwijderen.
 * - Links: alleen https, gecontroleerd (makers-links.ts), getoond met rel="noopener nofollow".
 * Zonder 0031 tonen de schermen deze onderdelen niet (het profiel werkt zoals voorheen).
 */
import { veiligeExterneLink } from "@/lib/beveiliging/veilige-link";
import { ExternalLink, ImagePlus, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMakerFotoUrl } from "@/lib/maker-foto";
import { LINK_REL, MAX_LINKS, toonLink, valideerLink, type SocialeLink } from "@/lib/makers-links";
import { cn } from "@/lib/utils";

/** Profielfoto of omslag kiezen, met voorbeeld en "Verwijderen". */
export function MakerFotoVeld({
  id,
  label,
  uitleg,
  pad,
  bezig,
  omslag = false,
  onBestand,
  onWeg,
}: {
  id: string;
  label: string;
  uitleg: string;
  pad: string | null;
  bezig: boolean;
  omslag?: boolean;
  onBestand: (f: File) => void;
  onWeg: () => void;
}) {
  const url = useMakerFotoUrl(pad);
  return (
    <div className="space-y-2">
      <p id={`${id}-label`} className="text-base font-medium">
        {label}
      </p>
      <p id={`${id}-uitleg`} className="text-[0.95rem] text-muted-foreground">
        {uitleg}
      </p>
      {pad ? (
        url ? (
          <img
            src={url}
            alt={omslag ? "Je omslagfoto" : "Je profielfoto"}
            className={cn(
              "border border-border object-cover",
              omslag ? "aspect-[3/1] w-full rounded-2xl" : "size-24 rounded-full",
            )}
          />
        ) : (
          <div
            aria-label="Foto laden"
            className={cn(
              "animate-pulse bg-muted",
              omslag ? "aspect-[3/1] w-full rounded-2xl" : "size-24 rounded-full",
            )}
          />
        )
      ) : null}
      <div className="flex flex-wrap gap-2">
        <label
          htmlFor={id}
          className="inline-flex min-h-14 cursor-pointer items-center gap-2 rounded-xl border border-border bg-secondary px-4 text-base font-semibold focus-within:outline focus-within:outline-3 focus-within:outline-ring hover:bg-muted"
        >
          {bezig ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : (
            <ImagePlus className="size-5" aria-hidden />
          )}
          {pad ? "Andere foto kiezen" : "Foto kiezen"}
          <input
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-describedby={`${id}-label ${id}-uitleg`}
            disabled={bezig}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onBestand(f);
            }}
          />
        </label>
        {pad ? (
          <Button
            type="button"
            variant="outline"
            onClick={onWeg}
            disabled={bezig}
            className="h-14 px-4 text-base"
          >
            <Trash2 aria-hidden />
            {omslag ? "Omslag verwijderen" : "Foto verwijderen"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Sociale links invullen: één veld per link, hoogstens 5, met uitleg per fout. */
export function SocialeLinksVeld({
  waarden,
  onWijzig,
  fouten,
}: {
  waarden: string[];
  onWijzig: (w: string[]) => void;
  fouten: (string | null)[];
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-base font-medium">Je links (Instagram, YouTube, website …)</legend>
      <p className="text-[0.95rem] text-muted-foreground">
        Hoogstens {MAX_LINKS}. Alleen beveiligde links (https). Bezoekers openen ze in een nieuw
        venster.
      </p>
      {waarden.map((w, i) => (
        <div key={i} className="space-y-1">
          <Label htmlFor={`maker-link-${i}`} className="sr-only">
            Link {i + 1}
          </Label>
          <div className="flex gap-2">
            <Input
              id={`maker-link-${i}`}
              value={w}
              inputMode="url"
              autoCapitalize="none"
              maxLength={220}
              placeholder="instagram.com/jouwnaam"
              aria-invalid={!!fouten[i]}
              aria-describedby={fouten[i] ? `maker-link-${i}-fout` : undefined}
              onChange={(e) => onWijzig(waarden.map((x, j) => (j === i ? e.target.value : x)))}
              className="h-14 min-w-0 flex-1 text-base"
            />
            <Button
              type="button"
              variant="outline"
              aria-label={`Link ${i + 1} weghalen`}
              onClick={() => onWijzig(waarden.filter((_, j) => j !== i))}
              className="size-14 shrink-0"
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
          {fouten[i] ? (
            <p
              id={`maker-link-${i}-fout`}
              className="text-[0.95rem] font-semibold text-destructive"
            >
              {fouten[i]}
            </p>
          ) : null}
        </div>
      ))}
      {waarden.length < MAX_LINKS ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => onWijzig([...waarden, ""])}
          className="h-14 px-4 text-base"
        >
          <Plus aria-hidden />
          Link toevoegen
        </Button>
      ) : null}
    </fieldset>
  );
}

/** Op de makerpagina: de links, veilig geopend. */
export function SocialeLinksLijst({ links }: { links: SocialeLink[] }) {
  if (!links.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Links van deze maker">
      {links.map((l) => (
        <li key={l.url} className="min-w-0 max-w-full">
          <a
            href={veiligeExterneLink(l.url)}
            target="_blank"
            rel={LINK_REL}
            className="inline-flex min-h-12 max-w-full items-center gap-2 rounded-full border border-border px-3.5 text-base font-medium underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-3 focus-visible:outline-ring"
          >
            <ExternalLink className="size-4 shrink-0" aria-hidden />
            <span className="font-semibold">{l.platform}</span>
            <span className="min-w-0 truncate text-muted-foreground">{toonLink(l.url)}</span>
            <span className="sr-only">(opent in een nieuw venster)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Omslag van de makerpagina uit maker-fotos (of niets). */
export function MakerOmslag({ pad }: { pad: string | null | undefined }) {
  const url = useMakerFotoUrl(pad);
  if (!url) return null;
  return <img src={url} alt="" className="aspect-[3/1] min-h-28 w-full object-cover" />;
}
