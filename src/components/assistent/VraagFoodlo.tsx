/**
 * M3 — "Vraag Foodlo": het ene gesprek voor Vandaag, Week, Lijst, recept en kookstand.
 *
 * - Krijgt de context van het scherm mee (recept, dag) en onthoudt het onderwerp, zodat
 *   vervolgvragen werken ("en voor 6?", "zonder ui", "en morgen?", "doe maar").
 * - Herkent eerst met vaste regels (intentie.ts); daarna eventueel een taalmodel (server, met
 *   daglimiet en kostenrem). Wat het model zegt, wordt dezelfde opdracht en gaat door dezelfde
 *   veiligheid.
 * - Elke wijziging is een voorstel met de verschillen. Pas na "Doe maar" gebeurt er iets, met
 *   één "Ongedaan maken". Nooit stil overschrijven: een recept aanpassen bewaart een variant.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, MessageCircleQuestion, Send, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/PageSkeleton";
import { VoorstelKaart, type KaartStand } from "@/components/assistent/VoorstelKaart";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useAssistentContext } from "@/hooks/useAssistentContext";
import { vraagFoodloStand, vraagFoodloTaalmodel } from "@/lib/ai.functions";
import {
  dagNaam,
  kanUitvoeren,
  maakActieVoorstel,
  nieuweRecepten,
  onveiligInVoorstel,
  type Voorstel,
} from "@/lib/assistent/acties";
import { DAGLIMIET, nogVandaag, registreerVraag } from "@/lib/assistent/gebruik";
import { bewaarGesprek, leesGesprek } from "@/lib/assistent/gesprek-sessie";
import { herkenMetHulp, type HerkenBron, type TaalModelKlant } from "@/lib/assistent/herkenner";
import {
  isControle,
  RECEPT_VOORBEELDEN,
  volgendOnderwerp,
  VRAAG_VOORBEELDEN,
  type Onderwerp,
} from "@/lib/assistent/intentie";
import { omschrijf, VOORBEELDEN, type Opdracht } from "@/lib/assistent/opdrachten";
import { bewaarAlsKopie } from "@/lib/assistent/opslaan";
import { voerVoorstelUit, type Uitvoering } from "@/lib/assistent/uitvoeren";
import { euro } from "@/lib/budget";
import { haalVerzameling } from "@/lib/makers-db";
import { HalfGelukt, lijstUitleg } from "@/lib/kringloop-db";
import { bewaarToestelEters } from "@/lib/maaltijd-eters";
import { useModuleBeschikbaar } from "@/lib/module-beschikbaar";
import { bewaarInKookboek } from "@/lib/planner/bronnen-db";
import { onveiligeGerechten } from "@/lib/planner/servercontrole";
import { lokaleDatum } from "@/lib/tijd";
import type { Recipe } from "@/lib/types";
import { bewaarEters, serverOordeel } from "@/lib/voeding-db";
import { useVoorkeuren } from "@/lib/voorkeuren";

export type Scherm = "vandaag" | "week" | "lijst" | "recept" | "kookstand";

type Omgeving = "test" | "staging" | "productie";

const BRON: Record<HerkenBron, string> = {
  regels: "Zonder AI: vaste regels van Foodlo",
  test: "Testmodus: vast voorbeeld, geen echte AI",
  ai: "Slimme hulp (AI) herkende je vraag; Foodlo controleerde allergie en dieet zelf",
};

function bronTekst(bron: HerkenBron, omgeving?: Omgeving): string {
  if (bron === "ai" && omgeving === "staging")
    return "Slimme hulp (AI, testomgeving) herkende je vraag; Foodlo controleerde allergie en dieet zelf";
  return BRON[bron];
}

type Bericht =
  | { id: string; wie: "jij"; tekst: string }
  | {
      id: string;
      wie: "foodlo";
      tekst: string;
      bron: HerkenBron;
      omgeving?: Omgeving | undefined;
      voorstel?: Voorstel;
      voorbeelden?: readonly string[];
      /** M6: teruggezet na herladen; het voorstel van toen is niet meer uit te voeren. */
      hadVoorstel?: boolean | undefined;
    };

/** ISO-weeknummer (België: week begint maandag). */
function weekNummer(datum: string): number {
  const d = new Date(`${datum}T12:00:00`);
  const dag = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dag + 3);
  const eerste = new Date(d.getFullYear(), 0, 4);
  return (
    1 +
    Math.round(((d.getTime() - eerste.getTime()) / 86400000 - 3 + ((eerste.getDay() + 6) % 7)) / 7)
  );
}

export function VraagFoodlo({
  scherm,
  receptId,
  beginVraag,
  verzameling,
}: {
  scherm: Scherm;
  receptId?: string | undefined;
  beginVraag?: string | undefined;
  verzameling?: string | undefined;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { weekmenu, zetWeekmenu } = useVoorkeuren();
  const { ctx, nietLeesbaar, regels, recepten } = useAssistentContext();
  const { beschikbaar: etersOpAccount } = useModuleBeschikbaar("maaltijd_eters");
  // M6: het gesprek blijft bewaard na herladen (alleen in dit tabblad, zonder gezondheidsgegevens).
  const [berichten, setBerichten] = useState<Bericht[]>(() => leesGesprek(user?.id).berichten);
  const [standen, setStanden] = useState<Record<string, KaartStand>>({});
  const [invoer, setInvoer] = useState("");
  const [nog, setNog] = useState(() => nogVandaag(user?.id));
  useEffect(() => setNog(nogVandaag(user?.id)), [user?.id]);
  const herstel = useRef<Record<string, Uitvoering>>({});
  const onderwerp = useRef<Onderwerp | undefined>(leesGesprek(user?.id).onderwerp);
  const teruggezet = useRef(!!user?.id);
  useEffect(() => {
    // Was de gebruiker bij het openen nog niet bekend: nu het bewaarde gesprek terugzetten.
    if (!user?.id || teruggezet.current) return;
    teruggezet.current = true;
    const g = leesGesprek(user.id);
    if (g.berichten.length) setBerichten((b) => (b.length ? b : g.berichten));
    if (g.onderwerp && !onderwerp.current) onderwerp.current = g.onderwerp;
  }, [user?.id]);
  useEffect(() => {
    if (user?.id && teruggezet.current) bewaarGesprek(user.id, berichten, onderwerp.current);
  }, [user?.id, berichten]);
  const teller = useRef(0);
  // Nieuwe ids mogen niet botsen met die van een teruggezet gesprek (M6): eigen voorvoegsel.
  const reeks = useRef(Math.random().toString(36).slice(2, 7));
  const gevraagd = useRef(false);
  const vandaag = lokaleDatum();

  // Welke taalhulp staat aan? Alleen voor een eerlijke tekst; zonder antwoord: vaste regels.
  const { data: stand } = useQuery({
    queryKey: ["vraag-foodlo-stand", user?.id],
    enabled: !!user,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: () => vraagFoodloStand(),
  });
  const omgeving: Omgeving | null = stand?.omgeving ?? null;
  const klant: TaalModelKlant | null = useMemo(
    () =>
      omgeving
        ? {
            vraag: (i) =>
              vraagFoodloTaalmodel({
                data: {
                  zin: i.zin,
                  scherm: scherm === "kookstand" ? "kookstand" : scherm,
                  recept: i.recept,
                },
              }),
          }
        : null,
    [omgeving, scherm],
  );

  // Het recept op het scherm (eigen recept, of anders even de titel ophalen).
  const receptKandidaat = useMemo(
    () =>
      receptId && ctx
        ? ([...ctx.plan.kandidaten, ...(ctx.extra ?? [])].find((k) => k.id === receptId) ?? null)
        : null,
    [ctx, receptId],
  );
  const { data: receptTitel } = useQuery({
    queryKey: ["vraag-foodlo-recept", receptId],
    enabled: !!receptId && !!ctx && !receptKandidaat,
    queryFn: async () => {
      const { data } = await supabase
        .from("recipes")
        .select("title")
        .eq("id", receptId!)
        .maybeSingle();
      return (data?.title as string | undefined) ?? null;
    },
  });
  const recept =
    receptId && (receptKandidaat?.title ?? receptTitel)
      ? { id: receptId, title: receptKandidaat?.title ?? receptTitel ?? "" }
      : null;

  const samenvatting = useMemo(() => {
    if (!ctx) return null;
    const d = new Date(`${vandaag}T12:00:00`);
    const zondag = new Date(d);
    zondag.setDate(d.getDate() + (6 - ((d.getDay() + 6) % 7)));
    const eind = lokaleDatum(zondag);
    const gepland = ctx.rijen.filter((r) => r.datum <= eind).length;
    return [
      `Week ${weekNummer(vandaag)}`,
      `${gepland} ${gepland === 1 ? "gerecht" : "gerechten"} gepland`,
      ctx.plan.budget ? `budget ${euro(ctx.plan.budget)}` : "geen budget ingesteld",
    ].join(" · ");
  }, [ctx, vandaag]);

  function zet(id: string, stand: KaartStand) {
    setStanden((s) => ({ ...s, [id]: stand }));
  }

  function laatsteOpen(): { id: string; voorstel: Voorstel } | null {
    for (const b of [...berichten].reverse()) {
      if (b.wie !== "foodlo" || !b.voorstel) continue;
      if (!kanUitvoeren(b.voorstel)) continue;
      const s = standen[b.id] ?? { soort: "open" };
      return s.soort === "open" ? { id: b.id, voorstel: b.voorstel } : null;
    }
    return null;
  }

  function toon(opdracht: Opdracht, id: string, bron: HerkenBron, om?: Omgeving, zin?: string) {
    if (!ctx) return;
    const voorstel = maakActieVoorstel(opdracht, ctx);
    onderwerp.current = volgendOnderwerp(
      onderwerp.current,
      opdracht,
      voorstel.ideeen?.filter((i) => !i.geenLink).map((i) => i.id),
    );
    setStanden((s) => ({ ...s, [id]: { soort: "open" } }));
    setBerichten((b) => [
      ...b,
      ...(zin ? [{ id: `${id}-jij`, wie: "jij" as const, tekst: zin }] : []),
      {
        id,
        wie: "foodlo",
        tekst: `Ik begreep: ${omschrijf(opdracht, (d) => dagNaam(d, ctx.vandaag))}.`,
        bron,
        omgeving: om,
        voorstel,
      },
    ]);
  }

  async function vraagIets(zin: string) {
    if (!ctx || !user || !zin.trim()) return;
    const id = `b${reeks.current}${++teller.current}`;
    setBerichten((b) => [...b, { id: `${id}-jij`, wie: "jij", tekst: zin.trim() }]);
    setInvoer("");
    const namen = ctx.leden.map((l) => l.naam);
    const alle = [...ctx.plan.kandidaten, ...(ctx.extra ?? [])].map((k) => ({
      id: k.id,
      title: k.title,
    }));
    const uitkomst = await herkenMetHulp(
      zin,
      {
        vandaag: ctx.vandaag,
        namen,
        recepten: ctx.plan.kandidaten,
        alleRecepten: alle,
        recept,
        onderwerp: onderwerp.current,
        regels: { allergieen: ctx.plan.allergieen, dieet: ctx.plan.dieet },
      },
      { taalmodel: klant, resterend: nog, scherm },
    );
    if (uitkomst.teldMee) setNog(registreerVraag(user.id, "weekassistent"));
    const h = uitkomst.herkenning;
    if (isControle(h)) {
      const open = laatsteOpen();
      if (!open) {
        setBerichten((b) => [
          ...b,
          {
            id,
            wie: "foodlo",
            tekst: "Er staat geen voorstel open. Vraag eerst iets.",
            bron: "regels",
          },
        ]);
        return;
      }
      setBerichten((b) => [
        ...b,
        {
          id,
          wie: "foodlo",
          tekst: h.controle === "bevestig" ? "Oké, ik doe het." : "Oké, ik laat het zo.",
          bron: "regels",
        },
      ]);
      if (h.controle === "bevestig") void doeMaar(open.id, open.voorstel);
      else zet(open.id, { soort: "nee" });
      return;
    }
    if (!h.ok) {
      setBerichten((b) => [
        ...b,
        { id, wie: "foodlo", tekst: h.reden, bron: uitkomst.bron, voorbeelden: h.voorbeelden },
      ]);
      return;
    }
    toon(h.opdracht, id, uitkomst.bron, uitkomst.omgeving);
  }

  // Fase 3: een verzameling inplannen (?verzameling=…): meteen het voorstel om na te kijken.
  const { data: verz } = useQuery({
    queryKey: ["verzameling", verzameling],
    enabled: !!verzameling && !!user,
    queryFn: () => haalVerzameling(verzameling!),
  });
  const verzGevraagd = useRef(false);
  useEffect(() => {
    if (!ctx || !verz || verzGevraagd.current) return;
    verzGevraagd.current = true;
    const id = `b${reeks.current}${++teller.current}`;
    const ids = [...(verz.collection_recipes ?? [])]
      .sort((a, b) => a.positie - b.positie)
      .map((r) => r.recipe_id);
    const opdracht = { soort: "collectie" as const, naam: verz.naam, receptIds: ids };
    setStanden((s) => ({ ...s, [id]: { soort: "open" } }));
    setBerichten((b) => [
      ...b,
      { id: `${id}-jij`, wie: "jij", tekst: `Plan "${verz.naam}" in` },
      {
        id,
        wie: "foodlo",
        tekst: `Ik begreep: ${omschrijf(opdracht, (d) => dagNaam(d, ctx.vandaag))}. Kijk het na en tik op "Doe maar".`,
        bron: "regels",
        voorstel: maakActieVoorstel(opdracht, ctx),
      },
    ]);
  }, [ctx, verz]);

  // Vraag uit een kaart of link (?vraag=…): één keer stellen zodra alles geladen is.
  const receptKlaar = !receptId || !!recept;
  useEffect(() => {
    if (!ctx || !beginVraag || gevraagd.current || !receptKlaar) return;
    gevraagd.current = true;
    void vraagIets(beginVraag);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, beginVraag, receptKlaar]);

  async function doeMaar(id: string, v: Voorstel) {
    if (!ctx || !user) return;
    // Laatste veiligheidscontrole op het toestel én (voor wie je gegevens niet mag lezen) de server.
    const onveilig = onveiligInVoorstel(v, ctx);
    if (onveilig.length) {
      zet(id, {
        soort: "fout",
        tekst: `Niet uitgevoerd: ${onveilig.join(", ")} past niet voor iedereen.`,
      });
      return;
    }
    zet(id, { soort: "bezig" });
    try {
      const server = await onveiligeGerechten(nieuweRecepten(v), nietLeesbaar, serverOordeel);
      if (server.size) {
        zet(id, {
          soort: "fout",
          tekst:
            "Niet uitgevoerd: dit gerecht past niet voor iedereen die meeëet. Er is niets veranderd.",
        });
        return;
      }
      const vorigWeekmenu = { vermijd: weekmenu.vermijd, perDag: { ...weekmenu.perDag } };
      const r = await voerVoorstelUit(v, {
        userId: user.id,
        bewaarEters: async (planId, ids) => {
          if (etersOpAccount) await bewaarEters(planId, ids ? [...ids] : []);
          else bewaarToestelEters(user.id, planId, ids);
        },
        receptVan: (receptId) => {
          const recept = recepten.find((x) => x.id === receptId);
          return recept ? { regels: regels[receptId] ?? [], servings: recept.servings } : null;
        },
        zorgInKookboek: async (kandidaten) => {
          const k = await bewaarInKookboek(user.id, kandidaten);
          return { ids: k.ids, herstel: k.herstel };
        },
        bewaarVariant: async (a) => {
          const { data, error } = await supabase
            .from("recipes")
            .select("*")
            .eq("id", a.receptId)
            .single();
          if (error || !data) throw error ?? new Error("Recept niet gevonden");
          const nieuw = await bewaarAlsKopie(user.id, data as unknown as Recipe, a.aanpassing);
          return {
            id: nieuw,
            herstel: async () => {
              const { error: fout } = await supabase
                .from("recipes")
                .update({ deleted_at: new Date().toISOString() })
                .eq("id", nieuw);
              if (fout) throw fout;
            },
          };
        },
        bewaarVoorkeur: async (vk) => {
          const deel: Parameters<typeof zetWeekmenu>[0] = {};
          if (vk.vermijd !== undefined) deel.vermijd = vk.vermijd;
          if (vk.perDag) {
            const sleutel = String(vk.perDag.weekdag);
            deel.perDag = {
              ...vorigWeekmenu.perDag,
              [sleutel]: {
                ...(vorigWeekmenu.perDag[sleutel] ?? {}),
                maxMinuten: vk.perDag.maxMinuten,
              },
            };
          }
          zetWeekmenu(deel);
          return async () => {
            zetWeekmenu({
              ...(vk.vermijd !== undefined ? { vermijd: vorigWeekmenu.vermijd } : {}),
              ...(vk.perDag ? { perDag: vorigWeekmenu.perDag } : {}),
            });
          };
        },
      });
      herstel.current[id] = r;
      void qc.invalidateQueries();
      const delen: string[] = [];
      if (v.voorkeur) delen.push("bewaard in je voorkeuren (Mijn kookprofiel)");
      if (r.variant) delen.push("variant bewaard bij je recepten");
      const lijst =
        lijstUitleg(r.effect) ||
        (r.lijstErbij
          ? `lijst: ${r.lijstErbij} erbij`
          : r.lijstEraf
            ? `lijst: ${r.lijstEraf} eraf`
            : v.voorkeur
              ? ""
              : v.stappen.some((s) => s.soort === "lijst-item" && s.actie === "eraf")
                ? "lijst: dat stond er niet (meer) op"
                : "lijst: niets veranderd");
      if (lijst) delen.push(lijst);
      const tekst = `Gedaan · ${delen.join(" · ")}`;
      zet(id, { soort: "gedaan", tekst, herstellen: true, variant: r.variant ?? null });
      toast.success(tekst, {
        duration: 10_000,
        action: { label: "Ongedaan maken", onClick: () => void ongedaan(id) },
      });
    } catch (fout) {
      zet(id, {
        soort: "fout",
        tekst:
          fout instanceof HalfGelukt
            ? "Dat lukte niet helemaal. Kijk je weekmenu en je lijst even na."
            : "Dat lukte niet. Er is niets veranderd; probeer het opnieuw.",
      });
    }
  }

  async function ongedaan(id: string) {
    const r = herstel.current[id];
    if (!r) return;
    try {
      await r.herstel();
      delete herstel.current[id];
      void qc.invalidateQueries();
      zet(id, { soort: "teruggezet" });
    } catch {
      zet(id, { soort: "fout", tekst: "Terugzetten lukte niet helemaal. Kijk je week na." });
    }
  }

  function plan(receptIdIdee: string, datum: string) {
    const id = `b${reeks.current}${++teller.current}`;
    const titel =
      [...(ctx?.plan.kandidaten ?? []), ...(ctx?.extra ?? [])].find((k) => k.id === receptIdIdee)
        ?.title ?? "dit recept";
    toon(
      { soort: "plan-recept", receptId: receptIdIdee, datum },
      id,
      "regels",
      undefined,
      `Plan ${titel} op ${ctx ? dagNaam(datum, ctx.vandaag) : datum}`,
    );
  }

  function verstuur(e: FormEvent) {
    e.preventDefault();
    void vraagIets(invoer);
  }

  if (!ctx) return <PageSkeleton />;

  const voorbeelden = recept ? RECEPT_VOORBEELDEN : VOORBEELDEN;

  return (
    <div className="space-y-6">
      <section
        aria-label={recept ? "Over dit recept" : "Jouw week"}
        className="paneel space-y-2 p-4"
      >
        <p className="text-lg font-semibold break-words" data-testid="assistent-context">
          {recept ? `Over: ${recept.title}` : samenvatting}
        </p>
        <p className="flex items-start gap-2 text-base text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <span>
            Foodlo doet niets zonder jouw "Doe maar". Allergieën en dieet gaan nooit naar de AI;
            Foodlo controleert ze zelf bij elk voorstel.
          </span>
        </p>
      </section>

      {berichten.length ? (
        <ol aria-label="Gesprek" aria-live="polite" className="space-y-4">
          {berichten.map((b) =>
            b.wie === "jij" ? (
              <li key={b.id} className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl bg-inkt px-4 py-3 text-base text-inkt-foreground break-words">
                  <span className="sr-only">Jij: </span>
                  {b.tekst}
                </p>
              </li>
            ) : (
              <li key={b.id} className="space-y-3">
                <p className="text-base break-words">
                  <span className="sr-only">Foodlo: </span>
                  {b.tekst}
                </p>
                <p
                  className={
                    b.bron === "test"
                      ? "inline-flex items-start gap-1.5 rounded-xl border-2 border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[0.95rem] font-semibold text-amber-950 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-100"
                      : "inline-flex rounded-xl border border-border px-2.5 py-0.5 text-[0.95rem] font-semibold"
                  }
                >
                  {b.bron === "test" ? (
                    <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
                  ) : null}
                  {bronTekst(b.bron, b.omgeving)}
                </p>
                {b.voorstel ? (
                  <VoorstelKaart
                    id={b.id}
                    voorstel={b.voorstel}
                    vandaag={ctx.vandaag}
                    stand={standen[b.id] ?? { soort: "open" }}
                    onJa={() => void doeMaar(b.id, b.voorstel!)}
                    onNee={() => zet(b.id, { soort: "nee" })}
                    onOngedaan={() => void ongedaan(b.id)}
                    onPlan={plan}
                  />
                ) : null}
                {!b.voorstel && b.hadVoorstel ? (
                  <p className="text-base text-muted-foreground" data-testid="voorstel-na-herladen">
                    Dit voorstel was van vóór het herladen. Vraag het opnieuw als je het wil
                    uitvoeren.
                  </p>
                ) : null}
                {b.voorbeelden ? (
                  <p className="text-base text-muted-foreground">
                    Probeer bijvoorbeeld een van de vragen hieronder.
                  </p>
                ) : null}
              </li>
            ),
          )}
        </ol>
      ) : null}

      <section aria-labelledby="voorbeelden-titel" className="space-y-3">
        <h2 id="voorbeelden-titel" className="text-sectietitel">
          {berichten.length ? "Nog iets?" : "Wat kan ik voor je doen?"}
        </h2>
        <ul aria-label="Voorbeeldvragen" className="flex flex-wrap gap-2">
          {voorbeelden.map((v) => (
            <li key={v}>
              <Button
                variant="zacht"
                size="sm"
                className="h-auto min-h-12 whitespace-normal"
                onClick={() => void vraagIets(v)}
              >
                {v}
              </Button>
            </li>
          ))}
        </ul>
        {recept ? null : (
          <ul aria-label="Ook dit kan Foodlo" className="flex flex-wrap gap-2">
            {VRAAG_VOORBEELDEN.filter((v) => !(VOORBEELDEN as readonly string[]).includes(v)).map(
              (v) => (
                <li key={v}>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-auto min-h-12 whitespace-normal"
                    onClick={() => void vraagIets(v)}
                  >
                    {v}
                  </Button>
                </li>
              ),
            )}
          </ul>
        )}
      </section>

      <form onSubmit={verstuur} className="space-y-2">
        <label htmlFor="assistent-vraag" className="block text-base font-semibold">
          Of typ zelf je vraag
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="assistent-vraag"
            value={invoer}
            onChange={(e) => setInvoer(e.target.value)}
            maxLength={200}
            autoComplete="off"
            enterKeyHint="send"
            placeholder={recept ? "Bv. maak dit voor 6 zonder noten" : "Bv. Gust eet zaterdag mee"}
            className="min-h-14 w-full min-w-0 flex-1 rounded-2xl border-2 border-border bg-card px-4 text-lg"
          />
          <Button type="submit" variant="inkt" disabled={!invoer.trim()} className="shrink-0">
            <Send aria-hidden /> Vraag
          </Button>
        </div>
        <p
          className="flex items-start gap-2 text-[0.95rem] text-muted-foreground"
          data-testid="taalhulp-stand"
        >
          <MessageCircleQuestion className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>
            {omgeving === "test"
              ? `Werkt zonder AI. Wat de vaste regels niet kennen, probeert de testmodus (geen echte AI; nog ${nog} van ${DAGLIMIET} vandaag).`
              : omgeving === "staging"
                ? `Werkt eerst zonder AI. Wat de vaste regels niet kennen, probeert de slimme hulp (AI, testomgeving; nog ${nog} van ${DAGLIMIET} vandaag).`
                : omgeving === "productie"
                  ? `Werkt eerst zonder AI. Wat de vaste regels niet kennen, probeert de slimme hulp (AI; nog ${nog} van ${DAGLIMIET} vandaag).`
                  : "Werkt zonder AI, met vaste regels."}
          </span>
        </p>
      </form>
    </div>
  );
}
