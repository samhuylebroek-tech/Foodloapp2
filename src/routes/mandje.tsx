/**
 * Fase 7 + M9-D — "Stuur naar winkel (testmodus)": lijst → productkoppeling → mandje → meenemen
 * naar een echte winkel (overdracht) → terug naar de lijst.
 *
 * Alleen de TestSupermarktProvider (verzonnen producten en prijzen, geen netwerk, geen echte
 * winkel). Het scherm zegt dat overal. Een echte winkel komt later achter dezelfde interface
 * (src/lib/supermarkt/provider.ts). Het mandje wordt bewaard in `winkel_mandjes` (voorstel 0024)
 * als die tabel bestaat; anders op dit toestel (en de app zegt dat).
 *
 * M9-D:
 * - zonder `?lijst=` de ACTIEVE lijst (dezelfde als op Lijst), niet de eerste (BUG-243);
 * - productmatching: aantal verpakkingen, overschot, prijs per kilo/liter, alternatieven;
 * - voorraad telt mee (wat je in huis hebt, staat standaard op "niet meenemen");
 * - herberekent als je lijst verandert (porties, weekmenu) terwijl het scherm open is;
 * - geschiedenis met status "testmandje" of "meegenomen" — nooit "besteld";
 * - eerlijke overdracht: kopiëren, delen, afdrukken, webwinkel openen (je bestelt zelf).
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  History,
  Minus,
  PackageSearch,
  Plus,
  ShoppingBasket,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { PageSkeleton } from "@/components/PageSkeleton";
import { TestmodusBand } from "@/components/TestmodusBand";
import { PrijsLabel, PrijsLabelPil } from "@/components/prijzen/PrijsLabel";
import { LijstOverdragen } from "@/components/winkel/LijstOverdragen";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useOnline } from "@/hooks/useOnline";
import { meet } from "@/lib/meten";
import { db, useModuleBeschikbaar } from "@/lib/module-beschikbaar";
import { toonBelgischeMaat } from "@/lib/ingredienten";
import { useVoorraadBijhouden } from "@/lib/intelligentie/voorraad-modus";
import { zitInVoorraad } from "@/lib/voorraad-match";
import { leesCorrecties } from "@/lib/categorie";
import { leesVolgorde } from "@/lib/winkelvolgorde";
import type { PrijsHerkomst } from "@/lib/prijzen/herkomst";
import { kiesLijst, leesActieveLijst } from "@/lib/supermarkt/actieve-lijst";
import {
  aantalVoor,
  euroCent,
  koppelLijst,
  mandjeTotaal,
  type KoppelUitkomst,
} from "@/lib/supermarkt/mandje";
import {
  bewaarToestelMandje,
  leesMandje,
  leesOverdrachten,
  leesToestelMandjes,
  statusVan,
  zetOverdracht,
  type BewaardMandje,
} from "@/lib/supermarkt/mandje-geschiedenis";
import {
  eenheidsprijsTekst,
  matchProduct,
  overschotTekst,
  sorteerVoorstellen,
  VOORKEUREN,
  type Voorkeur,
} from "@/lib/supermarkt/matching";
import { statusTekst, type OverdrachtRegel } from "@/lib/supermarkt/overdracht";
import {
  TestSupermarktProvider,
  type MandjeBevestiging,
  type MandjeRegel,
} from "@/lib/supermarkt/provider";
import { cn } from "@/lib/utils";

/** Zie BUG-262: stabiele standaard voor de voorraad-namen. */
const GEEN_VOORRAAD: string[] = [];

export const MANDJE_TABEL = "winkel_mandjes";

export const Route = createFileRoute("/mandje")({
  head: () => ({
    meta: [
      { title: "Stuur naar winkel (testmodus) – Foodlo" },
      {
        name: "description",
        content: "Probeer hoe je lijst als mandje naar een winkel zou gaan. Testgegevens.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { lijst?: string } =>
    typeof s["lijst"] === "string" && /^[0-9a-f-]{36}$/i.test(s["lijst"])
      ? { lijst: s["lijst"] }
      : {},
  component: MandjePagina,
});

const provider = new TestSupermarktProvider();
const TESTPRIJS: PrijsHerkomst = { soort: "geverifieerd", bron: "test", test: true };

type Keuze = { product: number; aantal: number; mee: boolean; handmatig?: boolean };

function regelTekst(r: { name: string; quantity: number | null; unit: string }) {
  return [toonBelgischeMaat(r.quantity, r.unit), r.name].filter(Boolean).join(" ");
}

function MandjePagina() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const online = useOnline();
  const { lijst } = Route.useSearch();
  const opslag = useModuleBeschikbaar(MANDJE_TABEL);
  const [voorraadBijgehouden] = useVoorraadBijhouden();

  const { data: lijstInfo, isLoading: lijstLaden } = useQuery({
    queryKey: ["mandje-lijst", user?.id, lijst],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase
        .from("shopping_lists")
        .select("id, name, group_id")
        .order("created_at");
      const lijsten = (data ?? []) as { id: string; name: string; group_id: string | null }[];
      const id = kiesLijst(lijsten, { gevraagd: lijst, actief: leesActieveLijst(user?.id) });
      return { id, naam: lijsten.find((l) => l.id === id)?.name ?? "Boodschappen" };
    },
  });
  const lijstId = lijstInfo?.id ?? null;

  // Vaste lege lijst als standaard: een nieuwe `[]` bij elke render maakte `inHuis` telkens nieuw,
  // waarna het keuze-effect opnieuw liep en de pagina eindeloos herrenderde (BUG-262).
  const { data: voorraad = GEEN_VOORRAAD } = useQuery({
    queryKey: ["pantry-namen", user?.id],
    enabled: !!user && voorraadBijgehouden,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pantry_items")
        .select("naam")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []).map((r) => (r.naam as string).trim().toLowerCase()).filter(Boolean);
    },
  });

  const {
    data: koppeling,
    isLoading: koppelLaden,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["mandje-koppeling", lijstId],
    enabled: !!lijstId,
    queryFn: async (): Promise<KoppelUitkomst> => {
      const { data, error } = await supabase
        .from("shopping_items")
        .select("id, name, quantity, unit, checked")
        .eq("list_id", lijstId!)
        .eq("checked", false)
        .order("name");
      if (error) throw error;
      return koppelLijst(
        (data ?? []).map((r) => ({
          id: r.id,
          name: r.name,
          quantity: r.quantity,
          unit: r.unit ?? "",
        })),
        provider,
      );
    },
  });

  // Lijst veranderd (porties, weekmenu, gezinslid)? Dan rekent het mandje opnieuw.
  useEffect(() => {
    if (!user || !lijstId) return;
    const kanaal = supabase
      .channel("mandje-items")
      .on("postgres_changes", { event: "*", schema: "public", table: "shopping_items" }, () => {
        void qc.invalidateQueries({ queryKey: ["mandje-koppeling", lijstId] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(kanaal);
    };
  }, [user, lijstId, qc]);

  const [keuzes, setKeuzes] = useState<Record<string, Keuze>>({});
  const [voorkeur, setVoorkeur] = useState<Voorkeur>("winkel");
  const inHuis = useMemo(
    () =>
      new Set(
        (koppeling?.gevonden ?? [])
          .filter((k) => voorraadBijgehouden && zitInVoorraad(k.regel.name, voorraad))
          .map((k) => k.regel.id),
      ),
    [koppeling, voorraad, voorraadBijgehouden],
  );
  // Nieuwe koppeling (ook na een wijziging van je lijst): eerdere keuzes blijven, aantallen
  // rekenen opnieuw tenzij je ze zelf aanpaste.
  useEffect(() => {
    if (!koppeling) return;
    setKeuzes((oud) =>
      Object.fromEntries(
        koppeling.gevonden.map((k) => {
          const vorig = oud[k.regel.id];
          const product =
            vorig && vorig.product < k.voorstellen.length
              ? vorig.product
              : (sorteerVoorstellen(k.regel, k.voorstellen, voorkeur)[0] ?? 0);
          const aantal =
            vorig?.handmatig && vorig.product === product
              ? vorig.aantal
              : aantalVoor(k.regel, k.voorstellen[product]!);
          return [
            k.regel.id,
            {
              product,
              aantal,
              mee: vorig ? vorig.mee : !inHuis.has(k.regel.id),
              ...(vorig?.handmatig && vorig.product === product ? { handmatig: true } : {}),
            },
          ];
        }),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [koppeling, inHuis]);

  function kiesVoorkeur(v: Voorkeur) {
    setVoorkeur(v);
    if (!koppeling) return;
    setKeuzes((oud) => {
      const nieuw = { ...oud };
      for (const k of koppeling.gevonden) {
        const c = oud[k.regel.id];
        if (!c) continue;
        const product = sorteerVoorstellen(k.regel, k.voorstellen, v)[0] ?? 0;
        nieuw[k.regel.id] = {
          ...c,
          product,
          aantal: aantalVoor(k.regel, k.voorstellen[product]!),
          handmatig: false,
        };
      }
      return nieuw;
    });
  }

  const regels: MandjeRegel[] = useMemo(
    () =>
      (koppeling?.gevonden ?? []).flatMap((k) => {
        const c = keuzes[k.regel.id];
        if (!c?.mee) return [];
        const product = k.voorstellen[c.product] ?? k.voorstellen[0]!;
        return [{ lijstNaam: k.regel.name, product, aantal: c.aantal }];
      }),
    [koppeling, keuzes],
  );
  const totaal = mandjeTotaal(regels);
  // Aankoop tegenover wat je gebruikt (alleen waar dat te rekenen valt).
  const gebruik = useMemo(() => {
    let gebruikt = 0;
    let aankoop = 0;
    for (const k of koppeling?.gevonden ?? []) {
      const c = keuzes[k.regel.id];
      if (!c?.mee) continue;
      const m = matchProduct(k.regel, k.voorstellen[c.product] ?? k.voorstellen[0]!, c.aantal);
      if (m.gebruiktCent === null || m.totaalCent === null) continue;
      gebruikt += m.gebruiktCent;
      aankoop += m.totaalCent;
    }
    return { gebruikt, aankoop };
  }, [koppeling, keuzes]);

  const [stap, setStap] = useState<"kiezen" | "klaar">("kiezen");
  const [bevestiging, setBevestiging] = useState<MandjeBevestiging | null>(null);
  const [bewaard, setBewaard] = useState<"account" | "toestel" | null>(null);
  const [mandjeId, setMandjeId] = useState<string | null>(null);
  const [mislukt, setMislukt] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [versie, setVersie] = useState(0);
  const klaarKop = useRef<HTMLParagraphElement>(null);

  async function zetInMandje() {
    if (!user || !regels.length || bezig) return;
    setBezig(true);
    setMislukt(false);
    try {
      const b = await provider.stuurMandje(regels);
      setBevestiging(b);
      const rij = {
        list_id: lijstId,
        referentie: b.referentie,
        regels: regels.map((r) => ({
          lijst: r.lijstNaam,
          product: r.product.naam,
          merk: r.product.merk ?? null,
          inhoud: r.product.inhoud,
          aantal: r.aantal,
          prijs_cent: r.product.prijsCent,
        })),
        totaal_cent: totaal.totaalCent,
        zonder_prijs: totaal.zonderPrijs,
        niet_gevonden: (koppeling?.nietGevonden ?? []).map((r) => r.name),
      };
      let waar: "account" | "toestel" | null = null;
      let id: string | null = null;
      if (opslag.beschikbaar) {
        const { data, error } = await db
          .from(MANDJE_TABEL)
          .insert({ user_id: user.id, provider: provider.id, test: true, ...rij })
          .select("id")
          .single();
        if (!error) {
          waar = "account";
          id = (data as { id?: string } | null)?.id ?? null;
        }
      }
      if (!waar) {
        id = crypto.randomUUID();
        bewaarToestelMandje(user.id, { id, created_at: new Date().toISOString(), ...rij });
        waar = "toestel";
      }
      setMandjeId(id);
      setBewaard(waar);
      void qc.invalidateQueries({ queryKey: ["mandje-geschiedenis"] });
      void meet("mandje.testmodus", undefined, {
        regels: regels.length,
        niet_gevonden: koppeling?.nietGevonden.length ?? 0,
      });
      setStap("klaar");
      window.scrollTo({ top: 0 });
      window.setTimeout(() => klaarKop.current?.focus(), 50);
    } catch {
      setMislukt(true);
      toast.error("Het mandje maken lukte niet. Er is niets besteld. Probeer het opnieuw.");
    } finally {
      setBezig(false);
    }
  }

  const zet = (id: string, deel: Partial<Keuze>) =>
    setKeuzes((k) => ({ ...k, [id]: { ...k[id]!, ...deel } }));

  const terug = (
    <Link
      to="/boodschappen"
      className="inline-flex min-h-12 items-center gap-2 text-base font-semibold text-primary"
    >
      <ArrowLeft className="size-5" aria-hidden />
      Terug naar je lijst
    </Link>
  );

  if (lijstLaden || (lijstId && koppelLaden)) return <PageSkeleton />;

  const winkelWeg =
    !!koppeling?.fouten &&
    koppeling.fouten >= koppeling.gevonden.length + koppeling.nietGevonden.length;

  return (
    <AppShell
      title={stap === "klaar" ? "Je testmandje" : "Stuur naar winkel"}
      ondertitel="Testmodus: verzonnen producten en prijzen, geen echte winkel."
    >
      <div className="mx-auto max-w-2xl space-y-6 pb-8">
        {terug}
        <TestmodusBand>
          Dit is de testwinkel van Foodlo. Er gaat niets naar een echte winkel en je betaalt niets.
          Producten en prijzen zijn verzonnen.
        </TestmodusBand>
        {!online ? (
          <p role="status" className="paneel flex items-start gap-3 p-4 text-base">
            <WifiOff className="mt-0.5 size-5 shrink-0" aria-hidden />
            Je bent offline. Je ziet je lijst zoals hij laatst geladen was; kopiëren en afdrukken
            werken wel.
          </p>
        ) : null}

        {!lijstId ? (
          <p className="paneel p-4 text-lg">Je hebt nog geen boodschappenlijst.</p>
        ) : isError ? (
          <div role="alert" className="paneel space-y-3 p-4">
            <p className="text-lg">Je lijst kon niet geladen worden.</p>
            <Button variant="outline" onClick={() => void refetch()}>
              Opnieuw proberen
            </Button>
          </div>
        ) : !koppeling ? null : stap === "klaar" && bevestiging ? (
          <Overzicht
            kopRef={klaarKop}
            lijstNaam={lijstInfo?.naam ?? "Boodschappen"}
            regels={regels}
            nietGevonden={koppeling.nietGevonden.map((r) => regelTekst(r))}
            bevestiging={bevestiging}
            bewaard={bewaard}
            onOvergedragen={(winkel) => {
              if (user && mandjeId) zetOverdracht(user.id, mandjeId, winkel);
              setVersie((v) => v + 1);
            }}
          />
        ) : winkelWeg ? (
          <div role="alert" className="paneel space-y-3 p-4" data-testid="winkel-weg">
            <p className="text-lg font-semibold">De testwinkel antwoordt nu niet.</p>
            <p className="text-base">
              Je lijst blijft gewoon werken. Probeer het later opnieuw, of neem je lijst zelf mee
              naar de winkel.
            </p>
            <Button variant="outline" onClick={() => void refetch()}>
              Opnieuw proberen
            </Button>
            <LijstOverdragen
              titel={lijstInfo?.naam ?? "Boodschappen"}
              regels={koppeling.nietGevonden}
              volgorde={leesVolgorde()}
              correcties={leesCorrecties()}
            />
          </div>
        ) : koppeling.gevonden.length + koppeling.nietGevonden.length === 0 ? (
          <p className="paneel p-4 text-lg">
            Er staat niets meer open op je lijst. Voeg eerst iets toe.
          </p>
        ) : (
          <>
            <p className="text-base text-muted-foreground">
              Lijst: <strong className="text-foreground">{lijstInfo?.naam}</strong>
            </p>
            {koppeling.gevonden.length > 1 ? (
              <div className="paneel space-y-2 p-4">
                <label htmlFor="mandje-voorkeur" className="block text-base font-semibold">
                  Welke producten kiest Foodlo voor je?
                </label>
                <select
                  id="mandje-voorkeur"
                  value={voorkeur}
                  onChange={(e) => kiesVoorkeur(e.target.value as Voorkeur)}
                  className="h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-base"
                >
                  {VOORKEUREN.filter((v) => v.id !== "merk").map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <p className="text-[0.95rem] text-muted-foreground">
                  Je kan per product nog iets anders kiezen.
                </p>
              </div>
            ) : null}
            <section aria-labelledby="gekoppeld" className="space-y-3">
              <h2 id="gekoppeld" className="text-sectietitel">
                Gevonden in de testwinkel ({koppeling.gevonden.length})
              </h2>
              {koppeling.gevonden.length === 0 ? (
                <p className="paneel p-4 text-base">De testwinkel kent geen van je producten.</p>
              ) : (
                <ul className="space-y-3">
                  {koppeling.gevonden.map((k) => {
                    const c = keuzes[k.regel.id];
                    if (!c) return null;
                    return (
                      <li
                        key={k.regel.id}
                        className={cn(
                          "paneel space-y-3 p-4",
                          // BUG-282: niet doorzichtig maken (contrast); een stippelrand toont "niet mee".
                          !c.mee && "outline-dashed outline-2 -outline-offset-2 outline-border",
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="min-w-0 text-lg font-semibold">
                            <span className="block text-[0.95rem] font-normal text-muted-foreground">
                              Op je lijst
                            </span>
                            {regelTekst(k.regel)}
                            {!c.mee ? (
                              <span className="block text-[0.95rem] font-semibold">
                                Neem je niet mee: telt niet mee in het mandje
                              </span>
                            ) : null}
                            {inHuis.has(k.regel.id) ? (
                              <span className="block text-[0.95rem] font-normal text-muted-foreground">
                                Staat in je voorraad
                              </span>
                            ) : null}
                          </p>
                          <Button
                            size="sm"
                            variant={c.mee ? "outline" : "zacht"}
                            aria-pressed={!c.mee}
                            onClick={() => zet(k.regel.id, { mee: !c.mee })}
                          >
                            {c.mee ? "Niet meenemen" : "Toch meenemen"}
                          </Button>
                        </div>
                        <fieldset className="min-w-0 space-y-2" disabled={!c.mee}>
                          <legend className="text-base font-semibold">Welk product?</legend>
                          {k.voorstellen.map((p, i) => {
                            const m = matchProduct(
                              k.regel,
                              p,
                              c.product === i ? c.aantal : undefined,
                            );
                            const over = overschotTekst(m);
                            return (
                              <label
                                key={p.naam}
                                className={cn(
                                  "flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border-2 p-3",
                                  c.product === i
                                    ? "border-primary bg-secondary/60"
                                    : "border-border",
                                )}
                              >
                                <input
                                  type="radio"
                                  name={`product-${k.regel.id}`}
                                  className="mt-1 size-5 accent-[var(--primary)]"
                                  checked={c.product === i}
                                  onChange={() =>
                                    zet(k.regel.id, {
                                      product: i,
                                      aantal: aantalVoor(k.regel, p),
                                      handmatig: false,
                                    })
                                  }
                                />
                                <span className="min-w-0 flex-1 break-words">
                                  <span className="block text-base font-semibold">{p.naam}</span>
                                  <span className="block text-[0.95rem] text-muted-foreground">
                                    {[p.merk, p.bio ? "bio" : "", p.inhoud]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </span>
                                  <span className="mt-1 block text-base font-semibold tabular-nums">
                                    {p.prijsCent === null ? (
                                      <span className="font-normal text-muted-foreground">
                                        Geen prijs van de winkel
                                      </span>
                                    ) : (
                                      euroCent(p.prijsCent)
                                    )}
                                  </span>
                                  {m.eenheidsprijs || over ? (
                                    <span className="block text-[0.95rem] text-muted-foreground">
                                      {[
                                        m.eenheidsprijs ? eenheidsprijsTekst(m.eenheidsprijs) : "",
                                        c.product === i && over ? over : "",
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </span>
                                  ) : null}
                                </span>
                              </label>
                            );
                          })}
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="text-base" id={`aantal-${k.regel.id}`}>
                              Aantal
                            </span>
                            <Button
                              variant="outline"
                              size="icon"
                              className="size-12"
                              aria-label={`Eén minder ${k.regel.name}`}
                              disabled={c.aantal <= 1}
                              onClick={() =>
                                zet(k.regel.id, { aantal: c.aantal - 1, handmatig: true })
                              }
                            >
                              <Minus className="size-5" />
                            </Button>
                            <span
                              className="min-w-8 text-center text-lg font-semibold tabular-nums"
                              aria-labelledby={`aantal-${k.regel.id}`}
                              aria-live="polite"
                            >
                              {c.aantal}
                            </span>
                            <Button
                              variant="outline"
                              size="icon"
                              className="size-12"
                              aria-label={`Eén meer ${k.regel.name}`}
                              disabled={c.aantal >= 20}
                              onClick={() =>
                                zet(k.regel.id, { aantal: c.aantal + 1, handmatig: true })
                              }
                            >
                              <Plus className="size-5" />
                            </Button>
                          </div>
                        </fieldset>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {koppeling.nietGevonden.length ? (
              <section aria-labelledby="niet-gevonden" className="space-y-3">
                <h2 id="niet-gevonden" className="text-sectietitel">
                  Niet gevonden ({koppeling.nietGevonden.length})
                </h2>
                <p className="text-base text-muted-foreground">
                  Deze producten kent de testwinkel niet. Ze blijven gewoon op je lijst.
                </p>
                <ul className="paneel divide-y divide-border/70">
                  {koppeling.nietGevonden.map((r) => (
                    <li key={r.id} className="flex min-h-14 items-center gap-3 px-4 py-2 text-lg">
                      <PackageSearch
                        className="size-5 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                      {regelTekst(r)}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className="paneel space-y-3 p-4">
              <p className="text-base" aria-live="polite">
                <strong>Testtotaal: {euroCent(totaal.totaalCent)}</strong> voor {regels.length}{" "}
                {regels.length === 1 ? "product" : "producten"}
                {totaal.zonderPrijs
                  ? ` · ${totaal.zonderPrijs} zonder prijs van de winkel`
                  : ""}{" "}
                (testgegevens)
              </p>
              {gebruik.aankoop > gebruik.gebruikt ? (
                <p className="text-base" data-testid="mandje-gebruik">
                  Je gebruikt hiervan ongeveer {euroCent(gebruik.gebruikt)} in je gerechten; voor{" "}
                  {euroCent(gebruik.aankoop - gebruik.gebruikt)} blijft er over in de verpakking.
                </p>
              ) : null}
              <PrijsLabel herkomst={TESTPRIJS} />
              {mislukt ? (
                <p role="alert" className="text-base text-destructive">
                  Het mandje maken lukte niet. Er is niets besteld en je lijst is niet veranderd.
                </p>
              ) : null}
              <Button
                className="h-14 w-full text-lg"
                disabled={!regels.length || bezig}
                onClick={() => void zetInMandje()}
              >
                <ShoppingBasket className="size-5" aria-hidden />
                Zet in mandje (testmodus)
              </Button>
            </div>
          </>
        )}

        <Geschiedenis versie={versie} zonder={stap === "klaar" ? mandjeId : null} />
      </div>
    </AppShell>
  );
}

function Overzicht({
  kopRef,
  lijstNaam,
  regels,
  nietGevonden,
  bevestiging,
  bewaard,
  onOvergedragen,
}: {
  kopRef: RefObject<HTMLParagraphElement | null>;
  lijstNaam: string;
  regels: MandjeRegel[];
  nietGevonden: string[];
  bevestiging: MandjeBevestiging;
  bewaard: "account" | "toestel" | null;
  onOvergedragen: (winkel: string) => void;
}) {
  const totaal = mandjeTotaal(regels);
  const [meegenomen, setMeegenomen] = useState<string | null>(null);
  const overdracht: OverdrachtRegel[] = regels.map((r) => ({
    name: r.lijstNaam,
    quantity: null,
    unit: null,
    product: r.product.naam,
    aantal: r.aantal,
  }));
  return (
    <div className="space-y-5">
      <p
        ref={kopRef}
        tabIndex={-1}
        role="status"
        className="paneel flex items-start gap-3 p-4 text-lg"
      >
        <Check className="mt-1 size-6 shrink-0 text-primary" aria-hidden />
        <span>
          Je testmandje staat klaar (kenmerk {bevestiging.referentie}). Er is niets naar een echte
          winkel gestuurd.
          {bewaard === "toestel"
            ? " Bewaard op dit toestel: op je account komt het zodra die functie actief is."
            : bewaard === null
              ? " Dit mandje wordt nog niet bewaard: dat komt zodra de functie actief is."
              : ""}
        </span>
      </p>
      <p className="text-base" data-testid="mandje-status">
        Status:{" "}
        <strong>{statusTekst(meegenomen ? "overgedragen" : "testmandje", meegenomen)}</strong>
      </p>
      <section aria-labelledby="in-mandje" className="space-y-2">
        <h2 id="in-mandje" className="text-sectietitel">
          In je mandje
        </h2>
        <ul className="paneel divide-y divide-border/70">
          {regels.map((r) => (
            <li key={r.lijstNaam} className="flex items-start gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold">
                  {r.aantal} × {r.product.naam}
                </span>
                <span className="block text-[0.95rem] text-muted-foreground">
                  Voor “{r.lijstNaam}” · {r.product.inhoud}
                </span>
              </span>
              <span className="shrink-0 text-base font-semibold tabular-nums">
                {r.product.prijsCent === null
                  ? "Geen prijs"
                  : euroCent(r.product.prijsCent * r.aantal)}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-lg">
          <strong>Testtotaal: {euroCent(totaal.totaalCent)}</strong>
          {totaal.zonderPrijs
            ? ` + ${totaal.zonderPrijs} ${totaal.zonderPrijs === 1 ? "product" : "producten"} zonder prijs van de winkel`
            : ""}{" "}
          (testgegevens, geen echte prijzen)
        </p>
        <PrijsLabelPil herkomst={TESTPRIJS} />
      </section>
      {nietGevonden.length ? (
        <section aria-labelledby="mandje-niet" className="space-y-2">
          <h2 id="mandje-niet" className="text-sectietitel">
            Niet in het mandje
          </h2>
          <p className="text-base text-muted-foreground">
            Niet gevonden in de testwinkel; ze staan nog op je lijst: {nietGevonden.join(", ")}.
          </p>
        </section>
      ) : null}
      <LijstOverdragen
        titel={lijstNaam}
        regels={[
          ...overdracht,
          ...nietGevonden.map((n) => ({ name: n, quantity: null, unit: null })),
        ]}
        onOvergedragen={(w) => {
          setMeegenomen(w);
          onOvergedragen(w);
        }}
      />
      <Button asChild className="h-14 w-full text-lg">
        <Link to="/boodschappen">Terug naar je lijst</Link>
      </Button>
    </div>
  );
}

/** Vorige mandjes (account of dit toestel), met status. Nooit "besteld". */
function Geschiedenis({ versie, zonder }: { versie: number; zonder: string | null }) {
  const { user } = useAuth();
  const opslag = useModuleBeschikbaar(MANDJE_TABEL);
  const { data: alle = [] } = useQuery({
    queryKey: ["mandje-geschiedenis", user?.id, opslag.beschikbaar, versie],
    enabled: !!user && !opslag.laden,
    queryFn: async (): Promise<{ lijst: BewaardMandje[]; waar: "account" | "toestel" }> => {
      const toestel = leesToestelMandjes(user!.id);
      if (!opslag.beschikbaar) return { lijst: toestel, waar: "toestel" };
      const { data, error } = await db
        .from(MANDJE_TABEL)
        .select("id, referentie, created_at, regels, totaal_cent, zonder_prijs, niet_gevonden")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) return { lijst: toestel, waar: "toestel" };
      const account = (data ?? []).map(leesMandje).filter((m): m is BewaardMandje => !!m);
      return { lijst: [...account, ...toestel].slice(0, 5), waar: "account" };
    },
    select: (d) => d.lijst,
  });
  // Het mandje dat net klaarstaat, staat al bovenaan; hier enkel de vorige.
  const mandjes = alle.filter((m) => m.id !== zonder);
  if (!user || !mandjes.length) return null;
  const overdrachten = leesOverdrachten(user.id);
  return (
    <section aria-labelledby="vorige-mandjes" className="space-y-3">
      <h2 id="vorige-mandjes" className="flex items-center gap-2 text-sectietitel">
        <History className="size-5" aria-hidden />
        Je vorige mandjes
      </h2>
      <ul className="space-y-2">
        {mandjes.map((m) => {
          const s = statusVan(m.id, overdrachten);
          const datum = new Date(m.created_at).toLocaleDateString("nl-BE", {
            day: "numeric",
            month: "long",
          });
          return (
            <li key={m.id} className="paneel p-3">
              <details className="group">
                <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-2 text-base">
                  <ChevronDown
                    className="size-5 shrink-0 text-primary transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                  <strong>{datum}</strong>
                  <span>
                    {m.regels.length} {m.regels.length === 1 ? "product" : "producten"} · testtotaal{" "}
                    {euroCent(m.totaal_cent)}
                  </span>
                  <span className="w-full text-[0.95rem] text-muted-foreground">
                    {statusTekst(s.status, s.winkel)}
                  </span>
                </summary>
                <ul className="mt-2 space-y-1 text-base">
                  {m.regels.map((r) => (
                    <li key={`${r.lijst}-${r.product}`}>
                      {r.aantal} × {r.product}{" "}
                      <span className="text-muted-foreground">(voor “{r.lijst}”)</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[0.95rem] text-muted-foreground">
                  Kenmerk {m.referentie} · testgegevens, niets besteld.
                </p>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
