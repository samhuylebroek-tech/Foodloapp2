/**
 * De ene, vaste gesponsorde plek in Ontdek (partnerportaal, voorstel 0011).
 * - Altijd gelabeld: "Gesponsord" en "In samenwerking met <partner>".
 * - Eigen sectie, nooit tussen persoonlijke voorstellen of ideeën gemengd. Max 1 item.
 * - Dezelfde allergie- en dieetregel als voorstellen: past het niet, dan geen plek.
 * - Toont niets zolang de module ontbreekt of er geen goedgekeurde, lopende campagne is.
 */
import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { leesKennismaking } from "@/lib/kennismaking";
import { db, useModuleBeschikbaar } from "@/lib/module-beschikbaar";
import {
  campagneLoopt,
  gesponsordeRecepten,
  gesponsordLabel,
  kiesGesponsordePlek,
  magGesponsordTonen,
} from "@/lib/partners";
import { haalGesponsordeInhoud, haalLopendeCampagnes, telGesponsord } from "@/lib/partners-db";
import { RecipePhoto } from "@/components/RecipePhoto";
import { leesSponsorTag, type SponsorInfo } from "@/lib/sponsor-herkomst";

function vandaag() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function GesponsordPlek() {
  const { beschikbaar } = useModuleBeschikbaar("campagnes");
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["gesponsorde-plek", vandaag()],
    enabled: beschikbaar && !!user,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { campagnes, items } = await haalLopendeCampagnes();
      const item = kiesGesponsordePlek(campagnes, items, vandaag());
      if (!item) return null;
      const campagne = campagnes.find((c) => c.id === item.campagne_id)!;
      return haalGesponsordeInhoud(item, campagne);
    },
  });
  const kennis = leesKennismaking(user?.id);
  const toon =
    beschikbaar &&
    !!data &&
    (data.recept
      ? magGesponsordTonen(data.recept, { allergieen: kennis.allergieen, dieet: kennis.dieet })
      : // Een product heeft geen ingrediëntenlijst om te controleren: bij allergieën geen plek.
        !kennis.allergieen.length);
  const itemId = toon ? data!.item.id : null;

  // Fase 5: één vertoning per item per dag per tabblad tellen (gesponsord_tel, alleen dagtotalen).
  useEffect(() => {
    if (!itemId) return;
    const sleutel = `foodlo:gesponsord-getoond:${itemId}:${vandaag()}`;
    try {
      if (window.sessionStorage.getItem(sleutel)) return;
      window.sessionStorage.setItem(sleutel, "1");
    } catch {
      /* zonder opslag tellen we gewoon elke keer */
    }
    void telGesponsord(itemId, "vertoning");
  }, [itemId]);

  if (!toon || !data) return null;
  const { label, partner } = gesponsordLabel(data.item.label_tekst, data.partner.naam);

  return (
    <section aria-labelledby="gesponsord-titel" className="space-y-2">
      <h2 id="gesponsord-titel" className="sr-only">
        Gesponsord
      </h2>
      <div className="@container paneel overflow-hidden border-2 border-amber-300 dark:border-amber-500/50">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 bg-amber-50 px-4 py-2 text-[0.95rem] text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
          <span className="rounded-full bg-amber-200 px-2.5 py-0.5 font-bold dark:bg-amber-800">
            {label}
          </span>
          <span className="font-semibold">{partner}</span>
        </p>
        {data.recept ? (
          <Link
            to="/recepten/$id"
            params={{ id: data.recept.id }}
            onClick={() => void telGesponsord(data.item.id, "klik")}
            className="flex items-center gap-4 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RecipePhoto
              path={data.recept.image_url}
              alt=""
              recept={{ title: data.recept.title, category: data.recept.category }}
              className="aspect-square w-24 shrink-0 rounded-xl @max-[22rem]:hidden"
            />
            {/* BUG-277: bij 200 % tekst valt de foto weg, anders brak de titel per letter. */}
            <span className="min-w-0 flex-1">
              <span className="block text-kaarttitel break-words hyphens-auto">
                {data.recept.title}
              </span>
              <span className="block text-[0.95rem] text-muted-foreground">
                Betaalde plek. Je allergieën en dieet zijn gecontroleerd zoals bij elk voorstel.
              </span>
            </span>
          </Link>
        ) : (
          <div className="p-4">
            <p className="text-kaarttitel break-words">{data.item.product_naam}</p>
            <p className="text-[0.95rem] text-muted-foreground">Betaalde plek voor een product.</p>
          </div>
        )}
        {/* M10-D: de partnerpagina (alleen lopende, gelabelde inhoud; geen tracking). */}
        <div className="border-t border-amber-200 px-4 py-1 dark:border-amber-500/30">
          <Link
            to="/partners/$id"
            params={{ id: data.partner.id }}
            className="inline-flex min-h-11 items-center text-base font-semibold text-primary underline underline-offset-4"
          >
            Meer van {data.partner.naam}
          </Link>
        </div>
      </div>
    </section>
  );
}

/**
 * A-020 — hetzelfde label op het recept zelf (detail en kookstand), zolang de campagne loopt.
 * Wie via een link of later binnenkomt, ziet zo ook dat het betaalde inhoud is.
 */
/**
 * Het sponsorlabel van dit recept: van een lopende campagne (het origineel), of — M10 D-01 — het
 * systeemlabel van een kopie van een gesponsord recept (blijft altijd, ook na de campagne).
 */
export function useGesponsordRecept(
  recipeId: string,
  tags?: readonly string[] | null,
): (SponsorInfo & { kopie: boolean }) | null {
  const { beschikbaar } = useModuleBeschikbaar("campagnes");
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["gesponsord-recept", recipeId, vandaag()],
    enabled: beschikbaar && !!user && !!recipeId,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { campagnes, items } = await haalLopendeCampagnes();
      const dag = vandaag();
      const item = items.find(
        (i) =>
          i.recipe_id === recipeId &&
          campagnes.some((c) => c.id === i.campagne_id && campagneLoopt(c, dag)),
      );
      if (!item) return null;
      const campagne = campagnes.find((c) => c.id === item.campagne_id)!;
      const inhoud = await haalGesponsordeInhoud(item, campagne);
      return inhoud ? gesponsordLabel(item.label_tekst, inhoud.partner.naam) : null;
    },
  });
  if (beschikbaar && data) return { ...data, kopie: false };
  const kopie = leesSponsorTag(tags);
  return kopie ? { ...kopie, kopie: true } : null;
}

export function GesponsordReceptLabel({
  recipeId,
  tags,
  className,
}: {
  recipeId: string;
  tags?: readonly string[] | null;
  className?: string;
}) {
  const data = useGesponsordRecept(recipeId, tags);
  if (!data) return null;
  return (
    <p
      data-testid="gesponsord-label"
      data-kopie={data.kopie ? "ja" : undefined}
      className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-[0.95rem] text-amber-950 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-100 ${className ?? ""}`}
    >
      <span className="rounded-full bg-amber-200 px-2.5 py-0.5 font-bold dark:bg-amber-800">
        {data.label}
      </span>
      <span className="font-semibold">{data.partner}</span>
      {data.kopie ? (
        <span className="w-full text-[0.9rem]">Jouw kopie van een gesponsord recept.</span>
      ) : null}
    </p>
  );
}

/**
 * M9 E-03 — welke recepten vandaag gesponsord zijn (één opzoeking, gedeeld door planner en lijst).
 * Alleen voor het label: de voorstellen en hun volgorde komen uit code die sponsoring niet kent.
 */
export function useGesponsordeRecepten(): ReadonlyMap<string, { label: string; partner: string }> {
  const { beschikbaar } = useModuleBeschikbaar("campagnes");
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["gesponsorde-recepten", vandaag()],
    enabled: beschikbaar && !!user,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { campagnes, items } = await haalLopendeCampagnes();
      const ids = [...new Set(campagnes.map((c) => c.partner_id))];
      if (!ids.length) return new Map<string, { label: string; partner: string }>();
      const { data: partners } = await db.from("partners").select("id, naam").in("id", ids);
      const namen = new Map(
        ((partners ?? []) as { id: string; naam: string }[]).map((p) => [p.id, p.naam]),
      );
      return gesponsordeRecepten(campagnes, items, namen, vandaag());
    },
  });
  return beschikbaar && data ? data : LEEG;
}
const LEEG: ReadonlyMap<string, { label: string; partner: string }> = new Map();

/** Klein, altijd leesbaar label bij een gesponsord recept (planner, lijst). */
export function GesponsordBadge({
  label,
  partner,
  className,
  kort = false,
}: {
  label: string;
  partner: string;
  className?: string;
  /** Op een lijstregel: alleen het label zichtbaar (de partner staat bij het recept zelf),
   *  de partner wel voor schermlezers en als tooltip. */
  kort?: boolean;
}) {
  return (
    <span
      data-testid="gesponsord-badge"
      title={kort ? partner : undefined}
      className={`inline-flex max-w-full flex-wrap items-center gap-x-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2 py-0.5 text-[0.9rem] text-amber-950 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-100 ${className ?? ""}`}
    >
      <strong className="font-bold">{label}</strong>
      <span className={kort ? "sr-only" : "break-words"}>{partner}</span>
    </span>
  );
}
