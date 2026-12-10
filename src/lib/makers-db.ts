/**
 * Databankkant van makers, verzamelingen, community en meldingen. Deze tabellen bestaan in
 * productie pas na migratievoorstel 0008; de schermen controleren dat eerst met
 * `useModuleBeschikbaar` en tonen anders "binnenkort".
 */
import { db } from "@/lib/module-beschikbaar";
import { eigenId, zichtbareEigenaren } from "@/lib/zichtbare-eigenaren";
import { magExclusiefZien } from "@/lib/betalen/maker-abonnement";
import type { SocialeLink } from "@/lib/makers-links";
import type { Entitlement } from "@/lib/betalen/entitlements";
import { mijnMakerRechten } from "@/lib/betalen/maker-abonnement.functions";
import {
  isPubliekZichtbaar,
  MODERATIE_VOORAF,
  type Maker,
  type BijdrageSoort,
  type MeldReden,
  type MeldSoort,
  type Publicatie,
  type Zichtbaarheid,
} from "@/lib/makers";
import { bouwFeed, type FeedItem, type Volg } from "@/lib/makers-feed";

export type ReceptKaart = {
  id: string;
  user_id: string;
  title: string;
  image_url: string | null;
  category: string | null;
  tags: string[] | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
};

const KAART_VELDEN = "id, user_id, title, image_url, category, tags, prep_minutes, cook_minutes";

function gooi(error: unknown) {
  if (error) throw error;
}

// ---------- makers ----------

export async function haalMakers(): Promise<Maker[]> {
  const { data, error } = await db.from("creators").select("*").order("naam").limit(200);
  gooi(error);
  return (data ?? []) as Maker[];
}

export async function haalMakerOpHandle(handle: string): Promise<Maker | null> {
  const { data, error } = await db
    .from("creators")
    .select("*")
    .eq("handle", handle.toLowerCase())
    .maybeSingle();
  gooi(error);
  return (data as Maker | null) ?? null;
}

export async function haalMijnMaker(userId: string): Promise<Maker | null> {
  const { data, error } = await db.from("creators").select("*").eq("user_id", userId).maybeSingle();
  gooi(error);
  return (data as Maker | null) ?? null;
}

/** Is deze handle al van een andere maker? (De unieke index in de databank blijft de grens.) */
export async function handleBezet(handle: string, behalveId?: string): Promise<boolean> {
  const { data, error } = await db.from("creators").select("id").eq("handle", handle).limit(1);
  gooi(error);
  return (data ?? []).some((r: { id: string }) => r.id !== behalveId);
}

export async function bewaarMaker(
  userId: string,
  velden: Pick<Maker, "handle" | "naam" | "bio" | "specialisaties">,
  bestaandId?: string,
  /** M9 E-01 (voorstel 0031): alleen meesturen als die kolommen/bucket bestaan. */
  profiel?: { avatar_url: string | null; omslag_url: string | null; social_links: SocialeLink[] },
): Promise<Maker> {
  if (profiel) {
    const m = await bewaarMaker(userId, velden, bestaandId);
    const { data, error } = await db
      .from("creators")
      .update(profiel)
      .eq("id", m.id)
      .eq("user_id", userId)
      .select("*")
      .single();
    gooi(error);
    return data as Maker;
  }
  if (bestaandId) {
    const { data, error } = await db
      .from("creators")
      .update(velden)
      .eq("id", bestaandId)
      .eq("user_id", userId)
      .select("*")
      .single();
    gooi(error);
    return data as Maker;
  }
  const { data, error } = await db
    .from("creators")
    .insert({
      ...velden,
      user_id: userId,
      geverifieerd: false,
      omslag_url: null,
      avatar_url: null,
    })
    .select("*")
    .single();
  gooi(error);
  return data as Maker;
}

// ---------- volgen (privé: je ziet alleen je eigen rijen) ----------

export async function haalGevolgd(userId: string): Promise<Set<string>> {
  const { data, error } = await db.from("follows").select("creator_id").eq("follower_id", userId);
  gooi(error);
  return new Set((data ?? []).map((r: { creator_id: string }) => r.creator_id));
}

export async function volg(userId: string, creatorId: string) {
  const { error } = await db.from("follows").upsert(
    // Fase 4: het moment van volgen bepaalt wat "nieuw" is in de meldingen.
    { follower_id: userId, creator_id: creatorId, created_at: new Date().toISOString() },
    { onConflict: "follower_id,creator_id" },
  );
  gooi(error);
}

export async function ontvolg(userId: string, creatorId: string) {
  const { error } = await db
    .from("follows")
    .delete()
    .eq("follower_id", userId)
    .eq("creator_id", creatorId);
  gooi(error);
}

/** Fase 4: wie je volgt, met het moment waarop je begon (voor "nieuw sinds je volgt"). */
export async function haalVolgt(userId: string): Promise<Volg[]> {
  const { data, error } = await db
    .from("follows")
    .select("creator_id, created_at")
    .eq("follower_id", userId)
    .limit(500);
  gooi(error);
  return (data ?? []) as Volg[];
}

/**
 * Fase 4 — feed "Volgend": openbare recepten en collecties van gevolgde makers, nieuwste eerst.
 * Leeg als je niemand volgt. Exclusieve recepten verschijnen als aankondiging (titel en foto);
 * de inhoud blijft achter het abonnement (RLS-voorstel 0021).
 */
export async function haalVolgendFeed(
  userId: string,
): Promise<{ volgt: Volg[]; feed: FeedItem[] }> {
  const volgt = await haalVolgt(userId);
  if (!volgt.length) return { volgt, feed: [] };
  const ids = volgt.map((v) => v.creator_id);
  const { data: makers, error: e1 } = await db.from("creators").select("*").in("id", ids);
  gooi(e1);
  const { data: pubs, error: e2 } = await publiekFilter(
    db.from("recipe_publicaties").select("*").in("creator_id", ids),
  )
    .order("gepubliceerd_op", { ascending: false })
    .limit(60);
  gooi(e2);
  const publicaties = (pubs ?? []) as Publicatie[];
  const lijst = (makers ?? []) as Maker[];
  const [recepten, collecties] = await Promise.all([
    haalRecepten(publicaties.map((p) => p.recipe_id)),
    db
      .from("collections")
      .select("*, collection_recipes(recipe_id)")
      .in(
        "user_id",
        lijst.map((m) => m.user_id),
      )
      .eq("openbaar", true)
      .limit(60),
  ]);
  const feed = bouwFeed({
    gevolgd: new Set(ids),
    makers: lijst,
    publicaties,
    recepten,
    collecties: collecties.error ? [] : ((collecties.data ?? []) as never[]),
  });
  return { volgt, feed };
}

// ---------- publicaties ----------

type Filterbaar = { eq: (k: string, v: string) => Filterbaar };
function publiekFilter<T>(q: T): T {
  const f = q as unknown as Filterbaar;
  const basis = f.eq("zichtbaarheid", "openbaar").eq("status", "gepubliceerd");
  return (MODERATIE_VOORAF ? basis.eq("moderatie", "goedgekeurd") : basis) as unknown as T;
}

export async function haalRecepten(ids: string[]): Promise<ReceptKaart[]> {
  if (!ids.length) return [];
  const { data, error } = await db
    .from("recipes")
    .select(KAART_VELDEN)
    .in("id", ids)
    .is("deleted_at", null);
  gooi(error);
  return (data ?? []) as ReceptKaart[];
}

/** Openbaar gepubliceerde (en goedgekeurde) recepten van een maker, nieuwste eerst. */
export async function haalPubliekeRecepten(
  creatorId: string,
): Promise<{ recept: ReceptKaart; publicatie: Publicatie }[]> {
  const { data, error } = await publiekFilter(
    db.from("recipe_publicaties").select("*").eq("creator_id", creatorId),
  )
    .order("gepubliceerd_op", { ascending: false })
    .limit(100);
  gooi(error);
  const pubs = ((data ?? []) as Publicatie[]).filter((p) => isPubliekZichtbaar(p));
  const recepten = await haalRecepten(pubs.map((p) => p.recipe_id));
  const perId = new Map(recepten.map((r) => [r.id, r]));
  // Fase 4: zonder abonnement verbergt RLS (voorstel 0021) een exclusief recept; de aankondiging
  // (titel en foto, geen inhoud) komt dan uit een databankfunctie. Ontbreekt die: geen kaart.
  if (pubs.some((p) => p.exclusief && !perId.has(p.recipe_id))) {
    const { data: aank } = await db.rpc("exclusieve_aankondigingen", { p_creator: creatorId });
    for (const a of (Array.isArray(aank) ? aank : []) as {
      recipe_id: string;
      title: string;
      image_url: string | null;
    }[])
      if (!perId.has(a.recipe_id))
        perId.set(a.recipe_id, {
          id: a.recipe_id,
          user_id: "",
          title: a.title,
          image_url: a.image_url,
          category: null,
          tags: null,
          prep_minutes: null,
          cook_minutes: null,
        });
  }
  return pubs.flatMap((p) => {
    const recept = perId.get(p.recipe_id);
    return recept ? [{ recept, publicatie: p }] : [];
  });
}

export async function haalMijnPublicaties(creatorId: string): Promise<Publicatie[]> {
  const { data, error } = await db
    .from("recipe_publicaties")
    .select("*")
    .eq("creator_id", creatorId)
    .limit(500);
  gooi(error);
  return (data ?? []) as Publicatie[];
}

export async function zetPublicatie(
  creatorId: string,
  recipeId: string,
  velden: Partial<
    Pick<
      Publicatie,
      "zichtbaarheid" | "status" | "gepubliceerd_op" | "video_url" | "moderatie" | "exclusief"
    >
  >,
): Promise<Publicatie> {
  // Bijwerken als er al een rij is (anders zou een upsert de andere velden terugzetten).
  const { data: bestaand, error: leesFout } = await db
    .from("recipe_publicaties")
    .select("id")
    .eq("recipe_id", recipeId)
    .eq("creator_id", creatorId)
    .maybeSingle();
  gooi(leesFout);
  if (bestaand) {
    const { data, error } = await db
      .from("recipe_publicaties")
      .update(velden)
      .eq("id", (bestaand as { id: string }).id)
      .select("*")
      .single();
    gooi(error);
    return data as Publicatie;
  }
  const { data, error } = await db
    .from("recipe_publicaties")
    .insert({
      recipe_id: recipeId,
      creator_id: creatorId,
      zichtbaarheid: "prive" as Zichtbaarheid,
      status: "concept",
      gepubliceerd_op: null,
      video_url: null,
      moderatie: null,
      ...velden,
    })
    .select("*")
    .single();
  gooi(error);
  return data as Publicatie;
}

/** Maker en publicatie van een openbaar recept, of `null` (ook als de module nog ontbreekt). */
export async function haalPubliekeBron(
  recipeId: string,
): Promise<{ maker: Maker; publicatie: Publicatie } | null> {
  const bronnen = await haalBronnen([recipeId]);
  return bronnen.get(recipeId) ?? null;
}

/** Bronvermelding voor meerdere recepten tegelijk. Fouten (module ontbreekt) = geen bron. */
export async function haalBronnen(
  recipeIds: string[],
): Promise<Map<string, { maker: Maker; publicatie: Publicatie }>> {
  const uit = new Map<string, { maker: Maker; publicatie: Publicatie }>();
  if (!recipeIds.length) return uit;
  const { data, error } = await publiekFilter(
    db.from("recipe_publicaties").select("*").in("recipe_id", recipeIds),
  );
  if (error || !data?.length) return uit;
  const pubs = (data as Publicatie[]).filter((p) => isPubliekZichtbaar(p));
  const makerIds = [...new Set(pubs.map((p) => p.creator_id))];
  if (!makerIds.length) return uit;
  const { data: makers, error: fout } = await db.from("creators").select("*").in("id", makerIds);
  if (fout) return uit;
  const perId = new Map(((makers ?? []) as Maker[]).map((m) => [m.id, m]));
  for (const p of pubs) {
    const maker = perId.get(p.creator_id);
    if (maker) uit.set(p.recipe_id, { maker, publicatie: p });
  }
  return uit;
}

/**
 * Geaggregeerde cijfers (databankfunctie); `null` als die er niet is. Nooit wie. Met voorstel
 * 0031 ook weergaven en gekookt, en kleine aantallen als "minder dan 5" (zie makers-statistiek.ts).
 */
export async function haalMakerStatistiek(
  creatorId: string,
): Promise<Record<string, unknown> | null> {
  const { data, error } = await db.rpc("maker_statistiek", { p_creator: creatorId });
  if (error || !data || typeof data !== "object") return null;
  return data as Record<string, unknown>;
}

/**
 * M9 E-01 — één weergave van een openbaar makerrecept tellen (voorstel 0031: alleen dagtotalen,
 * nooit wie; de maker zelf telt niet). Eén keer per recept per dag per tabblad. Faalt stil: een
 * ontbrekende functie (vóór 0031) of netwerkfout mag het recept nooit hinderen.
 */
export async function telReceptWeergave(recipeId: string): Promise<void> {
  const sleutel = `foodlo:weergave:${recipeId}:${new Date().toISOString().slice(0, 10)}`;
  try {
    if (window.sessionStorage.getItem(sleutel)) return;
    window.sessionStorage.setItem(sleutel, "1");
  } catch {
    /* zonder opslag tellen we gewoon */
  }
  try {
    await db.rpc("tel_receptweergave", { p_recipe: recipeId });
  } catch {
    /* stil */
  }
}

// ---------- meldingen (moderatie: data verzamelen) ----------

export type Melding = {
  id: string;
  melder_id: string;
  soort: MeldSoort;
  doel_id: string;
  reden: MeldReden;
  toelichting: string | null;
  status: "open" | "behandeld" | "afgewezen";
  created_at: string;
};

export async function meld(
  userId: string,
  m: { soort: MeldSoort; doel_id: string; reden: MeldReden; toelichting?: string },
) {
  const { error } = await db.from("content_meldingen").insert({
    melder_id: userId,
    soort: m.soort,
    doel_id: m.doel_id,
    reden: m.reden,
    toelichting: m.toelichting?.trim().slice(0, 500) || null,
    status: "open",
  });
  gooi(error);
}

export async function haalMijnMeldingen(userId: string): Promise<Melding[]> {
  const { data, error } = await db
    .from("content_meldingen")
    .select("*")
    .eq("melder_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  gooi(error);
  return (data ?? []) as Melding[];
}

// ---------- verzamelingen ----------

export type Verzameling = {
  id: string;
  user_id: string;
  naam: string;
  beschrijving: string | null;
  openbaar: boolean;
  /** Fase 4: alleen voor abonnees van de maker (testmodus; RLS-voorstel 0021). */
  exclusief?: boolean | null;
  created_at?: string;
  collection_recipes?: { id: string; recipe_id: string; positie: number }[];
};

export async function haalVerzamelingenVan(
  userId: string,
  alleenOpenbaar = false,
): Promise<Verzameling[]> {
  let q = db.from("collections").select("*, collection_recipes(*)").eq("user_id", userId);
  if (alleenOpenbaar) q = q.eq("openbaar", true);
  const { data, error } = await q.order("created_at", { ascending: true }).limit(100);
  gooi(error);
  return (data ?? []) as Verzameling[];
}

export async function maakVerzameling(
  userId: string,
  naam: string,
  beschrijving: string | null = null,
): Promise<Verzameling> {
  const { data, error } = await db
    .from("collections")
    .insert({ user_id: userId, naam: naam.trim().slice(0, 60), beschrijving, openbaar: false })
    .select("*")
    .single();
  gooi(error);
  return data as Verzameling;
}

export async function wijzigVerzameling(
  id: string,
  velden: Partial<Pick<Verzameling, "naam" | "beschrijving" | "openbaar" | "exclusief">>,
) {
  const { error } = await db.from("collections").update(velden).eq("id", id);
  gooi(error);
}

export async function zetInVerzameling(collectionId: string, recipeId: string, positie: number) {
  const { error } = await db
    .from("collection_recipes")
    .upsert(
      { collection_id: collectionId, recipe_id: recipeId, positie },
      { onConflict: "collection_id,recipe_id" },
    );
  gooi(error);
}

export async function haalUitVerzameling(collectionId: string, recipeId: string) {
  const { error } = await db
    .from("collection_recipes")
    .delete()
    .eq("collection_id", collectionId)
    .eq("recipe_id", recipeId);
  gooi(error);
}

/** Fase 3: nieuwe posities bewaren (na herschikken). */
export async function zetVolgorde(
  collectionId: string,
  rijen: readonly { recipe_id: string; positie: number }[],
) {
  if (!rijen.length) return;
  const { error } = await db.from("collection_recipes").upsert(
    rijen.map((r) => ({ collection_id: collectionId, recipe_id: r.recipe_id, positie: r.positie })),
    { onConflict: "collection_id,recipe_id" },
  );
  gooi(error);
}

export async function haalVerzameling(id: string): Promise<Verzameling | null> {
  const { data, error } = await db
    .from("collections")
    .select("*, collection_recipes(*)")
    .eq("id", id)
    .maybeSingle();
  gooi(error);
  return (data as Verzameling | null) ?? null;
}

/** Verwijdert de verzameling (niet de recepten) en geeft wat nodig is om ze terug te zetten. */
export async function verwijderVerzameling(v: Verzameling): Promise<() => Promise<void>> {
  const rijen = v.collection_recipes ?? [];
  const { error } = await db.from("collections").delete().eq("id", v.id);
  gooi(error);
  // Zoals ON DELETE CASCADE in de databank (de nep-databank kent geen cascade).
  await db.from("collection_recipes").delete().eq("collection_id", v.id);
  return async () => {
    const { collection_recipes: _r, ...kop } = v;
    const { error: e1 } = await db.from("collections").insert(kop);
    gooi(e1);
    if (rijen.length) {
      const { error: e2 } = await db
        .from("collection_recipes")
        .insert(rijen.map((r) => ({ ...r, collection_id: v.id })));
      gooi(e2);
    }
  };
}

/**
 * Recepten in een verzameling die jij mag zien: van jezelf/je gezin/vrienden, of openbaar
 * gepubliceerd. Zo toont een verzameling nooit een recept dat ondertussen privé werd.
 */
export async function zichtbareReceptenIn(v: Verzameling): Promise<ReceptKaart[]> {
  const volgorde = [...(v.collection_recipes ?? [])].sort((a, b) => a.positie - b.positie);
  const ids = volgorde.map((r) => r.recipe_id);
  const [recepten, eigenaren, bronnen] = await Promise.all([
    haalRecepten(ids),
    zichtbareEigenaren(),
    haalBronnen(ids),
  ]);
  const perId = new Map(recepten.map((r) => [r.id, r]));
  // Fase 4: een exclusief makerrecept alleen met een abonnement op die maker.
  const exclusief = [...bronnen.values()].some((b) => b.publicatie.exclusief);
  const rechten = exclusief ? (await mijnMakerRechten()).entitlements : [];
  const ik = exclusief ? await eigenId() : null;
  return ids.flatMap((id) => {
    const r = perId.get(id);
    if (!r) return [];
    if (eigenaren.includes(r.user_id)) return [r];
    const b = bronnen.get(id);
    if (!b) return [];
    const mag = magExclusiefZien({
      exclusief: b.publicatie.exclusief,
      creatorId: b.maker.id,
      isMaker: false,
      gebruiker: ik ? { id: ik, entitlements: rechten } : null,
    });
    return mag ? [r] : [];
  });
}

type GeslotenBron = {
  maker: Pick<Maker, "id" | "naam" | "user_id">;
  publicatie: Pick<Publicatie, "exclusief">;
};

/**
 * BUG-180 (fase 8): welke geplande recepten zijn exclusieve makerrecepten die je niet meer mag
 * zien (abonnement opgezegd of verlopen)? Eigen recepten en die van je gezin/vrienden tellen
 * nooit. Geen bron (module ontbreekt) = niet gesloten.
 */
export function geslotenUit(i: {
  ids: readonly string[];
  eigenaarVan: ReadonlyMap<string, string>;
  bronnen: ReadonlyMap<string, GeslotenBron>;
  eigenaren: readonly string[];
  ik: string | null;
  rechten: readonly Entitlement[];
}): Map<string, { maker: string }> {
  const uit = new Map<string, { maker: string }>();
  for (const id of i.ids) {
    const b = i.bronnen.get(id);
    if (!b?.publicatie.exclusief) continue;
    // Je eigen makerrecept, of een recept van iemand uit je gezin/vrienden: nooit gesloten.
    if (i.ik && b.maker.user_id === i.ik) continue;
    const eigenaar = i.eigenaarVan.get(id);
    if (eigenaar && i.eigenaren.includes(eigenaar)) continue;
    const mag = magExclusiefZien({
      exclusief: true,
      creatorId: b.maker.id,
      isMaker: false,
      gebruiker: i.ik ? { id: i.ik, entitlements: i.rechten } : null,
    });
    if (!mag) uit.set(id, { maker: b.maker.naam });
  }
  return uit;
}

export async function geslotenRecepten(ids: string[]): Promise<Map<string, { maker: string }>> {
  const uniek = [...new Set(ids.filter(Boolean))];
  if (!uniek.length) return new Map();
  const bronnen = await haalBronnen(uniek);
  if (![...bronnen.values()].some((b) => b.publicatie.exclusief)) return new Map();
  const [eigenaren, ik, rechten, recepten] = await Promise.all([
    zichtbareEigenaren(),
    eigenId(),
    mijnMakerRechten().then((r) => r.entitlements),
    // Onder RLS (0021) is een gesloten recept onzichtbaar: dan geen eigenaar = gesloten.
    db.from("recipes").select("id, user_id").in("id", uniek),
  ]);
  const eigenaarVan = new Map(
    ((recepten.data ?? []) as { id: string; user_id: string }[]).map((r) => [r.id, r.user_id]),
  );
  return geslotenUit({ ids: uniek, eigenaarVan, bronnen, eigenaren, ik, rechten });
}

// ---------- community ----------

export type Bijdrage = {
  id: string;
  recipe_id: string;
  user_id: string;
  weergavenaam: string | null;
  tekst: string;
  /** Fase 4: leeg bij een gewone reactie. */
  sterren: number | null;
  /** Fase 4: "gemaakt" (standaard, ook voor oudere rijen) of "reactie". */
  soort?: BijdrageSoort | null;
  foto_url: string | null;
  verborgen: boolean;
  created_at: string;
};

export async function haalBijdragen(recipeId: string, ik?: string | null): Promise<Bijdrage[]> {
  // Niet verborgen, plus je eigen bijdragen (die zie je altijd, ook na moderatie).
  let q = db.from("community_bijdragen").select("*").eq("recipe_id", recipeId);
  q = ik ? q.or(`verborgen.eq.false,user_id.eq.${ik}`) : q.eq("verborgen", false);
  const { data, error } = await q
    .order("created_at", { ascending: false })
    // Rustige rij, geen eindeloze tijdlijn.
    .limit(20);
  gooi(error);
  return (data ?? []) as Bijdrage[];
}

export async function plaatsBijdrage(
  b: Pick<Bijdrage, "recipe_id" | "user_id" | "weergavenaam" | "tekst" | "sterren"> & {
    soort?: BijdrageSoort;
    foto_url?: string | null;
  },
): Promise<Bijdrage> {
  const { data, error } = await db
    .from("community_bijdragen")
    .insert({
      ...b,
      soort: b.soort ?? "gemaakt",
      sterren: b.soort === "reactie" ? null : b.sterren,
      tekst: b.tekst.trim(),
      foto_url: b.foto_url ?? null,
      verborgen: false,
      created_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  gooi(error);
  return data as Bijdrage;
}

// ---------- blokkeren (fase 4; privé: alleen jij ziet wie je blokkeerde) ----------

export type Blokkade = {
  id: string;
  blokkeerder_id: string;
  geblokkeerd_id: string;
  /** Voornaam zoals die bij de bijdrage stond, om je lijst te herkennen. */
  weergavenaam: string | null;
  created_at: string;
};

export async function haalBlokkades(userId: string): Promise<Blokkade[]> {
  const { data, error } = await db
    .from("gebruiker_blokkades")
    .select("*")
    .eq("blokkeerder_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  gooi(error);
  return (data ?? []) as Blokkade[];
}

export async function blokkeer(userId: string, ander: string, weergavenaam: string | null) {
  if (userId === ander) throw new Error("Jezelf blokkeren kan niet.");
  const { error } = await db.from("gebruiker_blokkades").upsert(
    {
      blokkeerder_id: userId,
      geblokkeerd_id: ander,
      weergavenaam: weergavenaam?.slice(0, 30) ?? null,
      created_at: new Date().toISOString(),
    },
    { onConflict: "blokkeerder_id,geblokkeerd_id" },
  );
  gooi(error);
}

export async function deblokkeer(userId: string, ander: string) {
  const { error } = await db
    .from("gebruiker_blokkades")
    .delete()
    .eq("blokkeerder_id", userId)
    .eq("geblokkeerd_id", ander);
  gooi(error);
}

export async function verwijderBijdrage(b: Bijdrage): Promise<() => Promise<void>> {
  const { error } = await db
    .from("community_bijdragen")
    .delete()
    .eq("id", b.id)
    .eq("user_id", b.user_id);
  gooi(error);
  return async () => {
    const { error: e } = await db.from("community_bijdragen").insert(b);
    gooi(e);
  };
}
