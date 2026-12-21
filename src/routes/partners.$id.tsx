/**
 * M10-D (DEEL 7): de pagina van een partner voor consumenten — /partners/<id>.
 *
 * - Alleen een geverifieerde partner, en alleen inhoud van campagnes die vandaag lopen (goedgekeurd
 *   door het Foodlo-team). Alles staat onder het label "Gesponsord" / "In samenwerking met …".
 * - Allergie en dieet: dezelfde harde regels als elk voorstel (veiligheid.ts). Een product heeft
 *   geen ingrediëntenlijst om te controleren: bij allergieën tonen we geen producten (met uitleg).
 * - Geen tracking: deze pagina telt niets en stuurt niets over jou naar de partner.
 * - "Zet op mijn lijst" vraagt eerst bevestiging; niets gebeurt stil.
 */
import { veiligeExterneLink } from "@/lib/beveiliging/veilige-link";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, ShieldCheck, ShoppingBasket } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/EmptyState";
import { ModuleNietBeschikbaar } from "@/components/ModuleNietBeschikbaar";
import { RecipePhoto } from "@/components/RecipePhoto";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { voegToeAlsNieuw, zorgVoorLijst } from "@/lib/boodschappen";
import { leesKennismaking } from "@/lib/kennismaking";
import { useModuleBeschikbaar } from "@/lib/module-beschikbaar";
import {
  gesponsordLabel,
  magGesponsordTonen,
  partnerAanbod,
  productMagTonen,
  veiligeWebsite,
  type GesponsordItem,
} from "@/lib/partners";
import {
  haalGesponsordeInhoud,
  haalLopendeCampagnes,
  haalPubliekePartner,
  type GesponsordeInhoud,
} from "@/lib/partners-db";

export const Route = createFileRoute("/partners/$id")({
  head: () => ({
    meta: [
      { title: "Partner – Foodlo" },
      {
        name: "description",
        content: "Gesponsorde recepten en producten van een Foodlo-partner, altijd gelabeld.",
      },
    ],
  }),
  component: PartnerPagina,
});

function vandaag() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

type Aanbod = {
  recepten: NonNullable<GesponsordeInhoud["recept"]>[];
  producten: GesponsordItem[];
  labelTekst: string | null;
};

function PartnerPagina() {
  const { id } = Route.useParams();
  const { beschikbaar, laden } = useModuleBeschikbaar("partners");
  const { user } = useAuth();
  const qc = useQueryClient();
  const [bevestig, setBevestig] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);

  const partnerQ = useQuery({
    queryKey: ["publieke-partner", id],
    enabled: beschikbaar && !!user,
    queryFn: () => haalPubliekePartner(id),
  });
  const partner = partnerQ.data ?? null;
  const aanbodQ = useQuery({
    queryKey: ["partner-aanbod", id, vandaag()],
    enabled: !!partner,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<Aanbod> => {
      const { campagnes, items } = await haalLopendeCampagnes();
      const lopend = partnerAanbod(partner, campagnes, items, vandaag());
      const recepten: Aanbod["recepten"] = [];
      for (const item of lopend.filter((i) => i.soort === "recept")) {
        const c = campagnes.find((x) => x.id === item.campagne_id)!;
        const inhoud = await haalGesponsordeInhoud(item, c);
        if (inhoud?.recept && !recepten.some((r) => r.id === inhoud.recept!.id))
          recepten.push(inhoud.recept);
      }
      const producten = lopend.filter((i) => i.soort === "product" && i.product_naam?.trim());
      return { recepten, producten, labelTekst: lopend[0]?.label_tekst ?? null };
    },
  });

  if (laden || (beschikbaar && (partnerQ.isLoading || (!!partner && aanbodQ.isLoading)))) {
    return (
      <AppShell title="Partner">
        <div className="h-56 animate-pulse rounded-3xl bg-muted" aria-label="Laden" />
      </AppShell>
    );
  }
  if (!beschikbaar) {
    return (
      <AppShell title="Partner">
        <ModuleNietBeschikbaar
          naam="Partners"
          terugNaar="/inspiratie"
          terugLabel="Terug naar Ontdek"
        />
      </AppShell>
    );
  }
  if (partnerQ.isError || aanbodQ.isError) {
    return (
      <AppShell title="Partner">
        <div className="paneel space-y-3 p-4">
          <p className="text-base">Deze pagina kon niet geladen worden.</p>
          <Button
            variant="outline"
            className="h-14 px-5 text-base"
            onClick={() => {
              void partnerQ.refetch();
              void aanbodQ.refetch();
            }}
          >
            Opnieuw proberen
          </Button>
        </div>
      </AppShell>
    );
  }
  if (!partner) {
    return (
      <AppShell title="Partner">
        <EmptyState
          title="Deze partner vinden we niet"
          description="Misschien werkt Foodlo niet (meer) met deze partner samen."
          action={
            <Button asChild variant="outline" className="h-14 w-full text-base">
              <Link to="/inspiratie">Terug naar Ontdek</Link>
            </Button>
          }
        />
      </AppShell>
    );
  }

  const kennis = leesKennismaking(user?.id);
  const wie = { allergieen: kennis.allergieen, dieet: kennis.dieet };
  const aanbod = aanbodQ.data ?? { recepten: [], producten: [], labelTekst: null };
  const recepten = aanbod.recepten.filter((r) => magGesponsordTonen(r, wie));
  const verborgenRecepten = aanbod.recepten.length - recepten.length;
  const producten = aanbod.producten.filter((p) => productMagTonen(p.product_naam ?? "", wie));
  const productenVerborgen = aanbod.producten.length - producten.length;
  const { label, partner: samenwerking } = gesponsordLabel(aanbod.labelTekst, partner.naam);
  const website = partner.website ? veiligeWebsite(partner.website) : null;
  const niets = !aanbod.recepten.length && !aanbod.producten.length;

  async function zetOpLijst(naam: string) {
    if (!user) return;
    setBezig(true);
    try {
      const lijst = await zorgVoorLijst(user.id);
      await voegToeAlsNieuw(user.id, lijst, [{ name: naam }]);
      void qc.invalidateQueries({ queryKey: ["shopping"] });
      toast.success(`${naam} staat op je boodschappenlijst`);
    } catch {
      toast.error("Het lukte niet om dit op je lijst te zetten. Probeer het opnieuw.");
    } finally {
      setBezig(false);
      setBevestig(null);
    }
  }

  return (
    <AppShell title={partner.naam}>
      <div className="space-y-6">
        <section
          aria-labelledby="partner-titel"
          className="paneel overflow-hidden border-2 border-amber-300 dark:border-amber-500/50"
        >
          <p
            className="flex flex-wrap items-center gap-x-2 gap-y-1 bg-amber-50 px-4 py-2 text-[0.95rem] text-amber-950 dark:bg-amber-950/40 dark:text-amber-100"
            data-testid="partner-label"
          >
            <span className="rounded-full bg-amber-200 px-2.5 py-0.5 font-bold dark:bg-amber-800">
              {label}
            </span>
            <span className="font-semibold">{samenwerking}</span>
          </p>
          <div className="space-y-2 p-4">
            <h2 id="partner-titel" className="text-sectietitel break-words">
              {partner.naam}
            </h2>
            <p className="flex items-center gap-1.5 text-[0.95rem] text-muted-foreground">
              <ShieldCheck className="size-4 shrink-0" aria-hidden /> Partner, nagekeken door Foodlo
            </p>
            {partner.omschrijving ? (
              <p className="text-base break-words">{partner.omschrijving}</p>
            ) : null}
            {website ? (
              <a
                href={veiligeExterneLink(website)}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex min-h-11 items-center gap-1 text-base font-semibold text-primary underline underline-offset-4"
              >
                Website van {partner.naam}
                <ExternalLink className="size-4" aria-hidden />
                <span className="sr-only">(opent in een nieuw venster)</span>
              </a>
            ) : null}
          </div>
        </section>

        <p className="text-base text-muted-foreground" data-testid="partner-privacy">
          Betaalde inhoud. Foodlo deelt niets over jou met {partner.naam}: geen naam, geen
          allergieën, geen lijst. Je allergieën en eetwijze worden hier gecontroleerd zoals bij elk
          voorstel.
        </p>

        {niets ? (
          <EmptyState
            title="Nu niets te zien"
            description={`${partner.naam} heeft vandaag geen lopende samenwerking met Foodlo.`}
          />
        ) : null}

        {aanbod.recepten.length ? (
          <section aria-labelledby="partner-recepten" className="space-y-3">
            <h2 id="partner-recepten" className="text-sectietitel">
              Recepten
            </h2>
            {recepten.length ? (
              <ul className="space-y-2" aria-label={`Recepten in samenwerking met ${partner.naam}`}>
                {recepten.map((r) => (
                  <li key={r.id} className="@container">
                    <Link
                      to="/recepten/$id"
                      params={{ id: r.id }}
                      className="paneel flex min-h-24 items-center gap-3 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <RecipePhoto
                        path={r.image_url}
                        alt=""
                        recept={{ title: r.title, category: r.category }}
                        className="size-[80px] shrink-0 rounded-xl @max-[18rem]:hidden"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.9rem] font-bold text-amber-900 dark:text-amber-200">
                          {label}
                        </span>
                        <span className="block font-display text-lg font-semibold leading-snug break-words hyphens-auto">
                          {r.title}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            {verborgenRecepten ? (
              <p
                className="text-base text-muted-foreground"
                data-testid="partner-recepten-verborgen"
              >
                {verborgenRecepten === 1
                  ? "Eén recept tonen we niet: het past niet bij je allergieën of eetwijze."
                  : `${verborgenRecepten} recepten tonen we niet: ze passen niet bij je allergieën of eetwijze.`}
              </p>
            ) : null}
          </section>
        ) : null}

        {aanbod.producten.length ? (
          <section aria-labelledby="partner-producten" className="space-y-3">
            <h2 id="partner-producten" className="text-sectietitel">
              Producten
            </h2>
            {producten.length ? (
              <ul
                className="space-y-2"
                aria-label={`Producten in samenwerking met ${partner.naam}`}
              >
                {producten.map((p) => (
                  <li key={p.id} className="paneel flex flex-wrap items-center gap-3 p-3">
                    <span className="min-w-0 flex-1 basis-48">
                      <span className="block text-[0.9rem] font-bold text-amber-900 dark:text-amber-200">
                        {label}
                      </span>
                      <span className="block text-lg font-semibold leading-snug break-words">
                        {p.product_naam}
                      </span>
                    </span>
                    <Button
                      variant="outline"
                      className="h-auto min-h-12 px-4 text-base"
                      onClick={() => setBevestig(p.product_naam!)}
                    >
                      <ShoppingBasket className="size-5" aria-hidden />
                      Zet op mijn lijst
                      <span className="sr-only">: {p.product_naam}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {productenVerborgen ? (
              <p
                className="text-base text-muted-foreground"
                data-testid="partner-producten-verborgen"
              >
                {kennis.allergieen.length
                  ? "Producten tonen we niet als je allergieën hebt ingesteld: bij een product kunnen we de ingrediënten niet nakijken."
                  : productenVerborgen === 1
                    ? "Eén product tonen we niet: het past niet bij je eetwijze."
                    : `${productenVerborgen} producten tonen we niet: ze passen niet bij je eetwijze.`}
              </p>
            ) : null}
          </section>
        ) : null}

        <Button asChild variant="outline" className="h-14 w-full text-base sm:w-auto sm:px-6">
          <Link to="/inspiratie">Terug naar Ontdek</Link>
        </Button>
      </div>

      <AlertDialog open={!!bevestig} onOpenChange={(o) => (o ? null : setBevestig(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Op je boodschappenlijst zetten?</AlertDialogTitle>
            <AlertDialogDescription>
              {bevestig} komt als nieuwe regel op je lijst. Dit is een gesponsord product van{" "}
              {partner.naam}. Er wordt niets besteld en niets met de partner gedeeld.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-12 text-base">Nee, toch niet</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-12 text-base"
              disabled={bezig}
              onClick={(e) => {
                e.preventDefault();
                if (bevestig) void zetOpLijst(bevestig);
              }}
            >
              Ja, zet op mijn lijst
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
