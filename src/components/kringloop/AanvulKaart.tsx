/**
 * Eén kaart, één knop: "Er ontbreken 12 dingen voor je komende maaltijden".
 * Foodlo heeft al afgetrokken wat je in huis hebt en wat al op je lijst staat.
 * Verschijnt op Vandaag en bovenaan je lijst; verdwijnt als alles klaarstaat.
 */
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Check, ChevronRight, Loader2, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAanvulling } from "@/hooks/useAanvulling";
import { useAuth } from "@/hooks/useAuth";
import { useLijstSync } from "@/lib/lijst-sync";

export function AanvulKaart({ toonKlaar = false }: { toonKlaar?: boolean }) {
  const { data, zetOpLijst, haalWeg } = useAanvulling();
  const [bezig, setBezig] = useState(false);
  if (!data) return null;
  const a = data.aanvulling;
  const aantal = a.kopen.length;
  const weg = a.nietMeerNodig;

  if (!aantal && !weg.length) {
    if (!toonKlaar || !a.aantalGerechten) return null;
    return (
      <div className="flex items-center gap-3 rounded-[1.25rem] bg-secondary px-4 py-3 text-secondary-foreground">
        <Check className="size-6 shrink-0" aria-hidden />
        <p className="text-base font-semibold">Alles voor je komende maaltijden staat klaar</p>
      </div>
    );
  }

  return (
    <section
      aria-label="Boodschappen voor je komende maaltijden"
      className="rounded-[1.5rem] bg-inkt p-5 text-inkt-foreground shadow-kaart"
    >
      {aantal ? (
        <>
          <div className="flex items-center gap-4">
            <span className="text-5xl font-bold tabular-nums leading-none">{aantal}</span>
            <p className="text-lg font-semibold leading-snug">
              {aantal === 1 ? "ding ontbreekt" : "dingen ontbreken"} voor je komende maaltijden
            </p>
          </div>
          <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
            <Button
              variant="secondary"
              disabled={bezig}
              onClick={async () => {
                setBezig(true);
                await zetOpLijst("alles");
                setBezig(false);
              }}
              className="bg-honing text-op-honing hover:bg-honing/90"
            >
              {bezig ? <Loader2 className="animate-spin" /> : <ShoppingCart />}
              Zet op mijn lijst
            </Button>
            <Button
              asChild
              variant="ghost"
              className="text-inkt-foreground hover:bg-white/10 hover:text-inkt-foreground"
            >
              <Link to="/aanvullen">
                Bekijk <ChevronRight />
              </Link>
            </Button>
          </div>
        </>
      ) : null}
      {weg.length ? (
        <div className={aantal ? "mt-4 border-t border-white/15 pt-3" : ""}>
          <p className="text-base text-inkt-zacht">
            {weg.length} {weg.length === 1 ? "ding" : "dingen"} op je lijst{" "}
            {weg.length === 1 ? "is" : "zijn"} voor een gerecht dat niet meer gepland is.
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void haalWeg(weg.map((w) => w.id))}
            className="mt-1 -ml-3 text-inkt-foreground underline underline-offset-4 hover:bg-white/10 hover:text-inkt-foreground"
          >
            Haal van mijn lijst
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/**
 * B1/A-027 — compacte versie bovenaan je lijst (telefoon en tablet): je lijst volgt je weekmenu
 * niet vanzelf, dus zegt Foodlo hier meteen hoeveel er nog ontbreekt, met één knop.
 */
export function AanvulRegel() {
  const { data, zetOpLijst } = useAanvulling();
  const [bezig, setBezig] = useState(false);
  const { user } = useAuth();
  const sync = useLijstSync(user?.id);
  const aantal = data?.aanvulling.kopen.length ?? 0;
  // Beslissing 5: zeg kort hoe de lijst zich gedraagt, met de weg naar de instelling.
  const stand = (
    // M7: de link (44 px hoog) staat naast of onder de zin, niet midden in een tekstregel: anders
    // kreeg de hele alinea grote gaten tussen de regels.
    <p
      className="flex flex-wrap items-center gap-x-2 text-[0.95rem] text-muted-foreground"
      data-testid="lijst-sync-stand"
    >
      <span>
        {sync === "automatisch"
          ? "Je lijst volgt je weekmenu vanzelf (de komende 7 dagen)."
          : "Je lijst volgt je weekmenu niet vanzelf: Foodlo vraagt het eerst."}
      </span>
      <Link
        to="/instellingen"
        hash="maaltijden"
        className="inline-flex min-h-11 items-center underline underline-offset-4"
      >
        Wijzigen
      </Link>
    </p>
  );
  if (!aantal) return stand;
  return (
    <>
      {stand}
      <section
        aria-label="Boodschappen voor je komende maaltijden"
        data-testid="aanvul-regel"
        className="space-y-2 rounded-[1.25rem] border-2 border-honing bg-honing-zacht px-4 py-3"
      >
        <p className="text-base">
          <strong className="font-semibold">
            Je weekmenu vraagt nog {aantal} {aantal === 1 ? "ding" : "dingen"}
          </strong>{" "}
          die niet op je lijst {aantal === 1 ? "staat" : "staan"} (wat je in huis hebt, is al
          afgetrokken).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="h-12 border-2 border-foreground/40 bg-card text-base font-semibold"
            disabled={bezig}
            onClick={async () => {
              setBezig(true);
              await zetOpLijst("alles");
              setBezig(false);
            }}
          >
            {bezig ? <Loader2 className="animate-spin" /> : <ShoppingCart />}
            Zet ze op mijn lijst
          </Button>
          <Button asChild variant="ghost" className="h-12 text-base">
            <Link to="/aanvullen">Eerst bekijken</Link>
          </Button>
        </div>
      </section>
    </>
  );
}
