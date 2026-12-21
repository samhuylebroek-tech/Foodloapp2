/**
 * M9-D (D-09, D-10) — Winkels vergelijken, eerlijk, met jouw eigen prijzen.
 *
 * Geen enkele winkel deelt haar prijzen met apps (docs/foodlo/SUPERMARKT-INTEGRATIES.md). Dus
 * vergelijkt Foodlo alleen wat jij (of je gezin) zelf invulde, met datum en winkel. Een
 * "goedkoopste" winkel noemt Foodlo pas als minstens 70 % van je lijst in elke winkel een prijs
 * heeft; anders zegt de app eerlijk dat er nog te weinig gegevens zijn.
 * Keuzes: alles in één winkel (voorkeurswinkel), verdelen (goedkoopste per product, op je lijst
 * gezet met ongedaan maken), of de goedkoopste.
 */
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronDown, Scale, Trash2, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { PageSkeleton } from "@/components/PageSkeleton";
import { PrijsLabel, PrijsLabelPil } from "@/components/prijzen/PrijsLabel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useEigenPrijzen } from "@/hooks/useEigenPrijzen";
import { useLijstVerdeling } from "@/hooks/useLijstVerdeling";
import { useMijnWinkels } from "@/hooks/useMijnWinkels";
import { useOnline } from "@/hooks/useOnline";
import { toonBelgischeMaat } from "@/lib/ingredienten";
import { euroCent } from "@/lib/supermarkt/mandje";
import { korteDatum, prijsLabel, waarneming } from "@/lib/prijzen/herkomst";
import { leesPrijsCent, nieuweEigenPrijs } from "@/lib/prijzen/eigen";
import {
  MIN_DEKKING,
  vergelijkWinkels,
  winkelsMetPrijzen,
  type VergelijkRegel,
} from "@/lib/prijzen/vergelijk";
import { kiesLijst, leesActieveLijst } from "@/lib/supermarkt/actieve-lijst";
import { WINKEL_KETENS } from "@/lib/supermarkt/winkels";
import { winkelStrategieen } from "@/lib/prijzen/winkel-strategie";
import { WinkelStrategieen } from "@/components/prijzen/WinkelStrategieen";
import { lokaleDatum } from "@/lib/tijd";

export const Route = createFileRoute("/vergelijken")({
  head: () => ({
    meta: [
      { title: "Winkels vergelijken – Foodlo" },
      {
        name: "description",
        content:
          "Vergelijk winkels met je eigen prijzen. Eerlijk: alleen als er genoeg prijzen zijn.",
      },
    ],
  }),
  component: VergelijkPagina,
});

const SUPERMARKTEN = WINKEL_KETENS.filter((w) => w.soort === "supermarkt").map((w) => w.naam);

function VergelijkPagina() {
  const { user } = useAuth();
  const online = useOnline();
  const eigen = useEigenPrijzen();
  const mijn = useMijnWinkels();

  const lijstQ = useQuery({
    queryKey: ["vergelijk-lijst", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shopping_lists")
        .select("id, name, group_id")
        .order("created_at");
      if (error) throw error;
      const lijsten = (data ?? []) as { id: string; name: string; group_id: string | null }[];
      const id = kiesLijst(lijsten, { actief: leesActieveLijst(user?.id) });
      const lijst = lijsten.find((l) => l.id === id) ?? null;
      if (!lijst) return { lijst: null, items: [] as VergelijkRegel[] };
      const { data: items, error: f2 } = await supabase
        .from("shopping_items")
        .select("id, name, quantity, unit, checked")
        .eq("list_id", lijst.id)
        .eq("checked", false)
        .order("name");
      if (f2) throw f2;
      return {
        lijst,
        items: (items ?? []).map((i) => ({
          id: i.id,
          name: i.name,
          quantity: i.quantity,
          unit: i.unit ?? "",
        })) as VergelijkRegel[],
      };
    },
  });
  const lijst = lijstQ.data?.lijst ?? null;
  const items = useMemo(() => lijstQ.data?.items ?? [], [lijstQ.data]);
  const verdeling = useLijstVerdeling(lijst ?? undefined);

  const bekend = winkelsMetPrijzen(eigen.prijzen);
  const [gekozen, setGekozen] = useState<string[] | null>(null);
  const winkels = gekozen ?? bekend.slice(0, 2);
  const kosten = Object.fromEntries(
    mijn.winkels.map((w) => [w.naam, { leveringCent: w.leveringCent, minimumCent: w.minimumCent }]),
  );
  const uitkomst = useMemo(
    () => vergelijkWinkels(items, eigen.prijzen, winkels, { kosten }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, eigen.prijzen, winkels.join("|"), JSON.stringify(kosten)],
  );

  const strategieen = useMemo(
    () => winkelStrategieen(uitkomst, { kosten, voorkeur: mijn.voorkeur?.naam ?? null }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uitkomst, JSON.stringify(kosten), mijn.voorkeur?.naam],
  );

  if (lijstQ.isLoading || eigen.laden) return <PageSkeleton />;

  const keuzes = [...new Set([...bekend, ...SUPERMARKTEN])];
  const oudste = uitkomst.winkels
    .map((w) => w.oudste)
    .filter((x): x is string => !!x)
    .sort()[0];

  async function verdeel() {
    if (!uitkomst.verdeling.length) return;
    const vorige = uitkomst.verdeling.map((v) => {
      const t = verdeling.toewijzingen.find((x) => x.item_id === v.regel.id);
      return { v, aan: t?.toegewezen_aan ?? null, winkel: t?.winkel ?? null };
    });
    let ok = 0;
    for (const { v, aan } of vorige) {
      const item = {
        id: v.regel.id,
        name: v.regel.name,
        quantity: v.regel.quantity,
        unit: v.regel.unit ?? "",
      };
      if (await verdeling.wijs(item, { aan, winkel: v.winkel })) ok += 1;
    }
    if (!ok) {
      toast.error("Verdelen lukte niet. Er is niets veranderd.");
      return;
    }
    toast.success(
      `Bij ${ok} ${ok === 1 ? "product" : "producten"} staat nu de goedkoopste winkel.`,
      {
        action: {
          label: "Ongedaan maken",
          onClick: () => {
            for (const { v, aan, winkel } of vorige)
              void verdeling.wijs(
                {
                  id: v.regel.id,
                  name: v.regel.name,
                  quantity: v.regel.quantity,
                  unit: v.regel.unit ?? "",
                },
                { aan, winkel },
              );
          },
        },
      },
    );
  }

  return (
    <AppShell title="Winkels vergelijken" ondertitel="Met jouw eigen prijzen, eerlijk vergeleken.">
      <div className="mx-auto max-w-2xl space-y-6 pb-8">
        <Link
          to="/boodschappen"
          className="inline-flex min-h-12 items-center gap-2 text-base font-semibold text-primary"
        >
          <ArrowLeft className="size-5" aria-hidden />
          Terug naar je lijst
        </Link>
        <p role="note" className="paneel p-4 text-base">
          Geen enkele winkel deelt haar prijzen met apps. Foodlo vergelijkt daarom alleen de prijzen
          die jij (of je gezin) zelf invulde, met datum en winkel.{" "}
          {eigen.opslag === "toestel"
            ? "Je prijzen staan op dit toestel (op je account zodra die functie actief is)."
            : "Je prijzen staan op je account; alleen jij en je gezin zien ze."}
        </p>
        {!online ? (
          <p role="status" className="paneel flex items-start gap-3 p-4 text-base">
            <WifiOff className="mt-0.5 size-5 shrink-0" aria-hidden />
            Je bent offline. Dit zijn je laatst bekende prijzen
            {oudste ? `, de oudste van ${korteDatum(oudste)}` : ""}.
          </p>
        ) : null}
        {lijstQ.isError || eigen.fout ? (
          <div role="alert" className="paneel space-y-3 p-4">
            <p className="text-lg">Je lijst of je prijzen konden niet geladen worden.</p>
            <Button variant="outline" onClick={() => void lijstQ.refetch()}>
              Opnieuw proberen
            </Button>
          </div>
        ) : null}

        {!items.length ? (
          <p className="paneel p-4 text-lg">
            Er staat niets open op je lijst. Zet eerst iets op je lijst om te vergelijken.
          </p>
        ) : (
          <>
            <fieldset className="paneel min-w-0 space-y-2 p-4">
              <legend className="float-left mb-2 w-full text-base font-semibold">
                Welke winkels vergelijk je?
              </legend>
              <div className="clear-left flex flex-wrap gap-2">
                {keuzes.map((w) => {
                  const aan = winkels.includes(w);
                  return (
                    <Button
                      key={w}
                      variant={aan ? "default" : "outline"}
                      aria-pressed={aan}
                      className="h-12 px-4 text-base"
                      onClick={() =>
                        setGekozen(
                          aan ? winkels.filter((x) => x !== w) : [...winkels, w].slice(0, 4),
                        )
                      }
                    >
                      {aan ? <Check className="size-5" aria-hidden /> : null}
                      {w}
                    </Button>
                  );
                })}
              </div>
              <p className="text-[0.95rem] text-muted-foreground">Hooguit 4 winkels tegelijk.</p>
            </fieldset>

            <section
              aria-labelledby="uitkomst"
              className="space-y-3"
              data-testid="vergelijk-uitkomst"
            >
              <h2 id="uitkomst" className="flex items-center gap-2 text-sectietitel">
                <Scale className="size-6 text-primary" aria-hidden />
                Wat zegt de vergelijking?
              </h2>
              {winkels.length < 2 ? (
                <p className="paneel p-4 text-base">
                  Kies minstens twee winkels. Vul hieronder prijzen in van wat je kocht; zo leert
                  Foodlo je winkels kennen.
                </p>
              ) : uitkomst.beste ? (
                <p role="status" className="paneel p-4 text-base">
                  <strong>{uitkomst.beste}</strong> is het goedkoopst voor de{" "}
                  {uitkomst.gemeenschappelijk} producten waarvan je overal de prijs kent: ongeveer{" "}
                  <strong>{euroCent(uitkomst.besparingCent ?? 0)}</strong> minder dan de duurste
                  {Object.values(kosten).some((k) => k.leveringCent) ? " (levering meegeteld)" : ""}
                  .
                </p>
              ) : uitkomst.voldoende ? (
                <p role="status" className="paneel p-4 text-base">
                  Voor de producten die je overal kent, kosten deze winkels evenveel.
                </p>
              ) : (
                <p role="status" className="paneel p-4 text-base" data-testid="te-weinig">
                  Nog niet genoeg prijzen om eerlijk te vergelijken. Van je {items.length} producten
                  ken je er {uitkomst.gemeenschappelijk} in elke gekozen winkel; Foodlo vergelijkt
                  pas vanaf {Math.round(MIN_DEKKING * 100)} %. Er is dus geen winnaar.
                </p>
              )}

              {winkels.length ? (
                <ul className="space-y-3">
                  {uitkomst.winkels.map((w) => (
                    <li
                      key={w.winkel}
                      className="paneel space-y-2 p-4"
                      data-testid={`winkel-${w.winkel}`}
                    >
                      <h3 className="text-lg font-bold">{w.winkel}</h3>
                      <p className="text-base">
                        Totaal van gekende prijzen: <strong>{euroCent(w.totaalCent)}</strong>
                      </p>
                      <p className="text-base">
                        {w.metPrijs} van {w.aantal} producten met prijs
                        {w.oudste ? ` · oudste prijs van ${korteDatum(w.oudste)}` : ""}
                      </p>
                      <PrijsLabelPil herkomst={w.herkomst} />
                      {w.ontbrekend.length ? (
                        <p className="text-[0.95rem] text-muted-foreground">
                          Geen prijs voor: {w.ontbrekend.join(", ")}
                        </p>
                      ) : null}
                      {w.leveringCent !== null ? (
                        <p className="text-[0.95rem]">
                          Levering (jij vulde in): {euroCent(w.leveringCent)}
                        </p>
                      ) : null}
                      {w.onderMinimum ? (
                        <p className="text-[0.95rem]">
                          Onder het minimumbedrag dat je invulde ({euroCent(w.minimumCent ?? 0)}).
                        </p>
                      ) : null}
                      <details className="group">
                        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-base font-semibold text-primary">
                          <ChevronDown
                            className="size-5 shrink-0 transition-transform group-open:rotate-180"
                            aria-hidden
                          />
                          Per product
                        </summary>
                        <ul className="space-y-1 text-base">
                          {w.perProduct.map((p) => (
                            <li key={p.regel.id} className="flex flex-wrap justify-between gap-x-3">
                              <span>
                                {[
                                  toonBelgischeMaat(p.regel.quantity, p.regel.unit ?? ""),
                                  p.regel.name,
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              </span>
                              <span className="tabular-nums">
                                {p.cent === null
                                  ? "Prijs onbekend"
                                  : `${euroCent(p.cent)} · ${prijsLabel(p.herkomst)}`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                      <KostenInvullen
                        winkel={w.winkel}
                        leveringCent={w.leveringCent}
                        minimumCent={w.minimumCent}
                        bewaar={(k) => mijn.zetKosten(w.winkel, k)}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>

            {winkels.length >= 2 ? (
              <section aria-labelledby="hoe-winkelen" className="paneel space-y-3 p-4">
                <h2 id="hoe-winkelen" className="text-sectietitel">
                  Hoe wil je winkelen?
                </h2>
                <WinkelStrategieen strategieen={strategieen} />
                {uitkomst.beste ? (
                  <Button
                    className="h-14 w-full text-base"
                    onClick={() =>
                      void mijn
                        .zetVoorkeur(uitkomst.beste!)
                        .then(() => toast.success(`${uitkomst.beste} is nu je voorkeurswinkel.`))
                        .catch(() => toast.error("Bewaren lukte niet. Probeer het opnieuw."))
                    }
                  >
                    Kies {uitkomst.beste} (goedkoopste)
                  </Button>
                ) : null}
                {uitkomst.verdeling.length && verdeling.rechten.verdelen ? (
                  <Button
                    variant="outline"
                    className="h-14 w-full text-base"
                    onClick={() => void verdeel()}
                  >
                    Verdeel: per product de goedkoopste winkel op je lijst
                  </Button>
                ) : null}
                <VoorkeurKiezen
                  huidig={mijn.voorkeur?.naam ?? null}
                  opties={keuzes}
                  opslag={mijn.opslag}
                  bewaar={(n) => mijn.zetVoorkeur(n)}
                />
              </section>
            ) : null}
          </>
        )}

        <PrijsInvullen
          items={items}
          winkels={keuzes}
          standaardWinkel={mijn.voorkeur?.naam ?? winkels[0] ?? keuzes[0] ?? ""}
          bewaar={async (p) => eigen.bewaar(p)}
          verwijder={eigen.verwijder}
        />

        {eigen.prijzen.length ? (
          <section aria-labelledby="mijn-prijzen" className="space-y-2">
            <h2 id="mijn-prijzen" className="text-sectietitel">
              Jouw prijzen ({eigen.prijzen.length})
            </h2>
            <ul className="paneel divide-y divide-border/70">
              {eigen.prijzen.slice(0, 12).map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                  <span className="min-w-0 flex-1 text-base">
                    <strong>{p.product}</strong>
                    {p.hoeveelheid
                      ? ` (${toonBelgischeMaat(p.hoeveelheid, p.eenheid)})`
                      : ""} · {euroCent(p.prijs_cent)}
                    {p.winkel ? ` · ${p.winkel}` : ""}
                    <span className="block">
                      <PrijsLabelPil
                        herkomst={waarneming({
                          bron: "eigen",
                          tijdstip: p.waargenomen_op,
                          winkel: p.winkel,
                        })}
                      />
                    </span>
                  </span>
                  {p.user_id && p.user_id !== user?.id ? (
                    <span className="text-[0.95rem] text-muted-foreground">van je gezin</span>
                  ) : (
                    <Button
                      variant="ghost"
                      className="min-h-12"
                      onClick={() =>
                        void eigen
                          .verwijder(p.id)
                          .then(() =>
                            toast("Prijs gewist", {
                              action: {
                                label: "Ongedaan maken",
                                onClick: () => void eigen.bewaar(p),
                              },
                            }),
                          )
                          .catch(() => toast.error("Wissen lukte niet."))
                      }
                    >
                      <Trash2 className="size-5" aria-hidden />
                      Wis<span className="sr-only"> prijs van {p.product}</span>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}

function KostenInvullen({
  winkel,
  leveringCent,
  minimumCent,
  bewaar,
}: {
  winkel: string;
  leveringCent: number | null;
  minimumCent: number | null;
  bewaar: (k: { leveringCent: number | null; minimumCent: number | null }) => Promise<void>;
}) {
  const [levering, setLevering] = useState(
    leveringCent !== null ? (leveringCent / 100).toFixed(2).replace(".", ",") : "",
  );
  const [minimum, setMinimum] = useState(
    minimumCent !== null ? (minimumCent / 100).toFixed(2).replace(".", ",") : "",
  );
  const [fout, setFout] = useState<string | null>(null);
  const id = `kosten-${winkel.replace(/\W+/g, "-")}`;
  return (
    <details className="group">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-base font-semibold text-primary">
        <ChevronDown
          className="size-5 shrink-0 transition-transform group-open:rotate-180"
          aria-hidden
        />
        Levering of minimumbedrag invullen
      </summary>
      <form
        className="space-y-2 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          const l = levering.trim() ? leesPrijsCent(levering) : null;
          const m = minimum.trim() ? leesPrijsCent(minimum) : null;
          if ((levering.trim() && l === null) || (minimum.trim() && m === null)) {
            setFout("Typ een bedrag in euro, bijvoorbeeld 5,95. Laat leeg als je het niet weet.");
            return;
          }
          setFout(null);
          void bewaar({ leveringCent: l, minimumCent: m })
            .then(() => toast.success(`Bewaard voor ${winkel}.`))
            .catch(() => toast.error("Bewaren lukte niet."));
        }}
      >
        <p className="text-[0.95rem] text-muted-foreground">
          Wat de winkel jou vraagt voor levering of afhalen. Foodlo kent dit niet zelf.
        </p>
        <label htmlFor={`${id}-l`} className="block text-base font-semibold">
          Leveringskost bij {winkel} (in euro)
        </label>
        <Input
          id={`${id}-l`}
          inputMode="decimal"
          value={levering}
          onChange={(e) => setLevering(e.target.value)}
        />
        <label htmlFor={`${id}-m`} className="block text-base font-semibold">
          Minimumbedrag bij {winkel} (in euro)
        </label>
        <Input
          id={`${id}-m`}
          inputMode="decimal"
          value={minimum}
          onChange={(e) => setMinimum(e.target.value)}
        />
        {fout ? (
          <p role="alert" className="text-base text-destructive">
            {fout}
          </p>
        ) : null}
        <Button type="submit" variant="outline">
          Bewaar voor {winkel}
        </Button>
      </form>
    </details>
  );
}

function VoorkeurKiezen({
  huidig,
  opties,
  opslag,
  bewaar,
}: {
  huidig: string | null;
  opties: string[];
  opslag: "account" | "toestel";
  bewaar: (naam: string) => Promise<void>;
}) {
  const [keuze, setKeuze] = useState(huidig ?? opties[0] ?? "");
  return (
    <form
      className="space-y-2 border-t border-border/70 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!keuze) return;
        void bewaar(keuze)
          .then(() => toast.success(`${keuze} is nu je voorkeurswinkel.`))
          .catch(() => toast.error("Bewaren lukte niet. Probeer het opnieuw."));
      }}
    >
      <label htmlFor="voorkeurswinkel" className="block text-base font-semibold">
        Alles in één winkel: je voorkeurswinkel
      </label>
      <select
        id="voorkeurswinkel"
        value={keuze}
        onChange={(e) => setKeuze(e.target.value)}
        className="h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-base"
      >
        {opties.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <p className="text-[0.95rem] text-muted-foreground">
        {huidig ? `Nu: ${huidig}. ` : ""}
        {opslag === "toestel"
          ? "Bewaard op dit toestel (op je account zodra die functie actief is)."
          : "Bewaard op je account."}
      </p>
      <Button type="submit" variant="outline">
        Bewaar als voorkeurswinkel
      </Button>
    </form>
  );
}

function PrijsInvullen({
  items,
  winkels,
  standaardWinkel,
  bewaar,
  verwijder,
}: {
  items: readonly VergelijkRegel[];
  winkels: string[];
  standaardWinkel: string;
  bewaar: (p: NonNullable<ReturnType<typeof nieuweEigenPrijs>>) => Promise<"account" | "toestel">;
  verwijder: (id: string) => Promise<void>;
}) {
  const [product, setProduct] = useState("");
  const [winkel, setWinkel] = useState(standaardWinkel);
  const [prijs, setPrijs] = useState("");
  const [hoeveel, setHoeveel] = useState("");
  const [eenheid, setEenheid] = useState("");
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);
  const lijstNamen = [...new Set(items.map((i) => i.name))];
  return (
    <section aria-labelledby="prijs-invullen" className="paneel space-y-3 p-4">
      <h2 id="prijs-invullen" className="text-sectietitel">
        Wat kostte dit?
      </h2>
      <p className="text-base text-muted-foreground">
        Vul een prijs in die je in de winkel of op je kassabon zag. Foodlo bewaart de datum van
        vandaag; na 60 dagen heet hij "oudere prijs".
      </p>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const cent = leesPrijsCent(prijs);
          const q = hoeveel.trim() ? Number(hoeveel.replace(",", ".")) : null;
          const p = nieuweEigenPrijs({
            product,
            winkel,
            prijs_cent: cent ?? 0,
            hoeveelheid: q,
            eenheid,
            waargenomen_op: lokaleDatum(),
          });
          if (!product.trim()) return setFout("Welk product? Kies of typ een naam.");
          if (cent === null) return setFout("Typ de prijs in euro, bijvoorbeeld 2,49.");
          if (!p) return setFout("Die hoeveelheid klopt niet. Laat leeg of typ bv. 500.");
          setFout(null);
          setBezig(true);
          void bewaar(p)
            .then((waar) => {
              setPrijs("");
              setHoeveel("");
              toast.success(
                `Bewaard: ${p.product} ${euroCent(p.prijs_cent)}${p.winkel ? ` bij ${p.winkel}` : ""}${waar === "toestel" ? " (op dit toestel)" : ""}`,
                { action: { label: "Ongedaan maken", onClick: () => void verwijder(p.id) } },
              );
            })
            .catch(() => setFout("Bewaren lukte niet. Probeer het opnieuw."))
            .finally(() => setBezig(false));
        }}
      >
        <label htmlFor="prijs-product" className="block text-base font-semibold">
          Product
        </label>
        <Input
          id="prijs-product"
          list="prijs-producten"
          value={product}
          onChange={(e) => {
            setProduct(e.target.value);
            const item = items.find((i) => i.name === e.target.value);
            if (item && item.quantity && item.unit && /^(g|kg|ml|cl|l)$/i.test(item.unit)) {
              setHoeveel(String(item.quantity).replace(".", ","));
              setEenheid(item.unit);
            }
          }}
          autoComplete="off"
        />
        <datalist id="prijs-producten">
          {lijstNamen.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <label htmlFor="prijs-winkel" className="block text-base font-semibold">
          Winkel
        </label>
        <select
          id="prijs-winkel"
          value={winkel}
          onChange={(e) => setWinkel(e.target.value)}
          className="h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-base"
        >
          {winkels.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
        <label htmlFor="prijs-bedrag" className="block text-base font-semibold">
          Prijs (in euro)
        </label>
        <Input
          id="prijs-bedrag"
          inputMode="decimal"
          value={prijs}
          onChange={(e) => setPrijs(e.target.value)}
          placeholder="Bv. 2,49"
          aria-invalid={!!fout}
          aria-describedby={fout ? "prijs-fout" : undefined}
        />
        <fieldset className="grid min-w-0 grid-cols-2 gap-2">
          <legend className="col-span-2 text-base font-semibold">Voor hoeveel? (mag leeg)</legend>
          <label className="text-[0.95rem]">
            Hoeveelheid
            <Input
              inputMode="decimal"
              value={hoeveel}
              onChange={(e) => setHoeveel(e.target.value)}
              placeholder="Bv. 500"
            />
          </label>
          <label className="text-[0.95rem]">
            Eenheid
            <select
              value={eenheid}
              onChange={(e) => setEenheid(e.target.value)}
              className="h-12 w-full rounded-xl border-2 border-input bg-card px-2 text-base"
            >
              <option value="">stuk</option>
              <option value="g">gram</option>
              <option value="kg">kilo</option>
              <option value="ml">ml</option>
              <option value="cl">cl</option>
              <option value="l">liter</option>
            </select>
          </label>
        </fieldset>
        {fout ? (
          <p id="prijs-fout" role="alert" className="text-base text-destructive">
            {fout}
          </p>
        ) : null}
        <Button type="submit" variant="outline" className="h-14 w-full text-base" disabled={bezig}>
          Bewaar deze prijs
        </Button>
        <PrijsLabel herkomst={waarneming({ bron: "eigen", tijdstip: lokaleDatum(), winkel })} />
      </form>
    </section>
  );
}
