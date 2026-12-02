/**
 * P4 — Een bevestigd voorstel uitvoeren ("Doe maar").
 *
 * - Menu: alle stappen samen via `planSamen` + `wijzigMenu` (de enige weg om menu en lijst te
 *   wijzigen): de lijst gaat mee, mislukt iets dan wordt alles teruggedraaid.
 * - Wie meeëet: eerst bewaard; mislukt het menu daarna, dan wordt dat ook teruggezet.
 * - "Zet de ingrediënten op de lijst" (geen menuwijziging): de lijst krijgt wat je niet in huis
 *   hebt, met dezelfde samenvoegregel als het recept (`voegToeAanLijst`), en kan terug.
 * - Eén "Ongedaan maken" voor het geheel; werkt maar één keer.
 */
import { supabase } from "@/integrations/supabase/client";
import { voegToeAanLijst, zorgVoorLijst } from "@/lib/boodschappen";
import {
  HalfGelukt,
  haalVanLijst,
  planErbij,
  planPersonen,
  planSamen,
  planVerplaats,
  planVervang,
  planWeg,
  wijzigMenu,
  type Herstel,
  type LijstEffect,
  type PlanUitvoering,
} from "@/lib/kringloop-db";
import { canoniekeNaam } from "@/lib/product-herkenning";
import { normaliseerTekst } from "@/lib/zoeken";
import type { PlanKandidaat } from "@/lib/planner/engine";
import type { ReceptAanpassing, Stap, VoorkeurVoorstel, Voorstel } from "./acties";

export type Uitvoering = {
  herstel: Herstel;
  effect: LijstEffect;
  lijstErbij: number;
  /** M3: zoveel regels van de lijst gehaald. */
  lijstEraf?: number;
  /** M3: het id van de bewaarde variant (recept aanpassen). */
  variant?: string | null;
};

type Regel = { name: string; quantity: number | null; unit: string };

export type UitvoerHulp = {
  userId: string;
  /** Wie eet mee bewaren (account of toestel); null = terug naar standaard. */
  bewaarEters: (planId: string, lidIds: readonly string[] | null) => Promise<void>;
  /** Hoeveelheden en porties van een recept (voor "op de lijst"). */
  receptVan: (recipeId: string) => { regels: readonly Regel[]; servings: number | null } | null;
  /**
   * M3: recepten buiten je kookboek eerst als kopie bewaren (zelfde als "Stel je week samen").
   * Geeft per kandidaat-id het id in je kookboek en een herstel dat de nieuwe kopieën weghaalt.
   */
  zorgInKookboek?: (
    kandidaten: readonly PlanKandidaat[],
  ) => Promise<{ ids: Map<string, string>; herstel: Herstel }>;
  /** M3: een aangepaste variant als nieuw recept bewaren; geeft het id en een herstel. */
  bewaarVariant?: (r: ReceptAanpassing) => Promise<{ id: string; herstel: Herstel }>;
  /** M3: je voorkeuren bijwerken; geeft een herstel dat de vorige terugzet. */
  bewaarVoorkeur?: (v: VoorkeurVoorstel) => Promise<Herstel>;
};

function actieVoor(s: Stap, userId: string): (() => Promise<PlanUitvoering>) | null {
  switch (s.soort) {
    case "vervang":
      return planVervang(s.planId, s.recipeId);
    case "verplaats":
      return planVerplaats(s.planId, s.datum, s.moment);
    case "weg":
      return planWeg(s.planId);
    case "erbij":
      return planErbij({
        userId,
        recipeId: s.recipeId,
        datum: s.datum,
        moment: s.moment,
        personen: s.personen,
      });
    case "eters":
      return planPersonen(s.planId, s.personen);
    case "lijst":
    case "lijst-item":
      return null;
  }
}

async function draaiTerug(stappen: Herstel[]) {
  let mislukt = false;
  for (const s of [...stappen].reverse()) {
    try {
      await s();
    } catch {
      mislukt = true;
    }
  }
  if (mislukt) throw new HalfGelukt();
}

const sleutel = (n: string) => canoniekeNaam(n) || normaliseerTekst(n);

/** De ingrediënten van één recept op de lijst, met herstel (nieuwe regels weg, oude terug). */
async function zetOpLijst(
  hulp: UitvoerHulp,
  s: Extract<Stap, { soort: "lijst" }>,
  alleen: readonly string[],
): Promise<{ herstel: Herstel; aantal: number }> {
  const recept = hulp.receptVan(s.recipeId);
  if (!recept) throw new Error("Recept niet gevonden");
  const factor = recept.servings && recept.servings > 0 ? s.personen / recept.servings : 1;
  const gewenst = new Set(alleen.map(sleutel));
  const items = recept.regels
    .filter((r) => gewenst.has(sleutel(r.name)))
    .map((r) => ({
      name: r.name,
      quantity: r.quantity === null ? null : Math.round(r.quantity * factor * 100) / 100,
      unit: r.unit,
      recipe_id: s.recipeId,
    }));
  return zetItemsOpLijst(hulp.userId, items);
}

/**
 * M3: losse regels op de lijst (samengevoegd zoals altijd), met herstel: nieuwe regels weg,
 * verhoogde hoeveelheden terug.
 */
export async function zetItemsOpLijst(
  userId: string,
  items: { name: string; quantity: number | null; unit: string; recipe_id?: string | null }[],
): Promise<{ herstel: Herstel; aantal: number }> {
  if (!items.length) return { herstel: async () => undefined, aantal: 0 };
  const listId = await zorgVoorLijst(userId);
  const lees = async () => {
    const { data, error } = await supabase
      .from("shopping_items")
      .select("id, quantity, unit, checked")
      .eq("list_id", listId);
    if (error) throw error;
    return (data ?? []) as {
      id: string;
      quantity: number | null;
      unit: string | null;
      checked: boolean | null;
    }[];
  };
  const voor = await lees();
  await voegToeAanLijst(userId, listId, items);
  const na = await lees();
  const oud = new Map(voor.map((r) => [r.id, r]));
  const nieuw = na.filter((r) => !oud.has(r.id)).map((r) => r.id);
  const gewijzigd = na.filter((r) => {
    const o = oud.get(r.id);
    return o && (o.quantity !== r.quantity || o.unit !== r.unit || o.checked !== r.checked);
  });
  return {
    aantal: nieuw.length + gewijzigd.length,
    herstel: async () => {
      if (nieuw.length) {
        const { error } = await supabase.from("shopping_items").delete().in("id", nieuw);
        if (error) throw error;
      }
      for (const r of gewijzigd) {
        const o = oud.get(r.id)!;
        const { error } = await supabase
          .from("shopping_items")
          .update({ quantity: o.quantity, unit: o.unit ?? "", checked: !!o.checked })
          .eq("id", r.id);
        if (error) throw error;
      }
    },
  };
}

/** M3: producten van de lijst halen (alleen wat nog niet afgevinkt is), met herstel. */
async function haalItemsVanLijst(
  userId: string,
  producten: readonly string[],
): Promise<{ herstel: Herstel; aantal: number }> {
  const listId = await zorgVoorLijst(userId);
  const { data, error } = await supabase
    .from("shopping_items")
    .select("id, name, checked")
    .eq("list_id", listId);
  if (error) throw error;
  const gezocht = producten.map(sleutel);
  const ids = ((data ?? []) as { id: string; name: string; checked: boolean | null }[])
    .filter(
      (r) =>
        !r.checked && gezocht.some((g) => sleutel(r.name) === g || normaliseerTekst(r.name) === g),
    )
    .map((r) => r.id);
  if (!ids.length) return { herstel: async () => undefined, aantal: 0 };
  const herstel = await haalVanLijst(ids);
  return { herstel, aantal: ids.length };
}

/**
 * Voert het voorstel uit. Gooit bij een fout (alles is dan teruggedraaid, of `HalfGelukt` als
 * terugdraaien niet helemaal lukte).
 */
export async function voerVoorstelUit(v: Voorstel, hulp: UitvoerHulp): Promise<Uitvoering> {
  const gedaan: Herstel[] = [];
  let effect: LijstEffect = { erbij: 0, minder: 0, weg: 0 };
  let lijstErbij = 0;
  let lijstEraf = 0;
  let stappen = v.stappen;
  let variant: string | null = null;
  try {
    // M3: recepten uit de Foodlo-keuken of van een maker eerst in je kookboek.
    if (v.kopieer?.length) {
      if (!hulp.zorgInKookboek) throw new Error("Kopiëren niet mogelijk");
      const k = await hulp.zorgInKookboek(v.kopieer);
      gedaan.push(k.herstel);
      const naar = (id: string) => k.ids.get(id) ?? id;
      stappen = stappen.map((s) =>
        s.soort === "erbij" || s.soort === "vervang" || s.soort === "lijst"
          ? { ...s, recipeId: naar(s.recipeId) }
          : s,
      );
    }
    if (v.voorkeur) {
      if (!hulp.bewaarVoorkeur) throw new Error("Voorkeur bewaren niet mogelijk");
      gedaan.push(await hulp.bewaarVoorkeur(v.voorkeur));
    }
    if (v.recept) {
      if (!hulp.bewaarVariant) throw new Error("Variant bewaren niet mogelijk");
      const r = await hulp.bewaarVariant(v.recept);
      variant = r.id;
      gedaan.push(r.herstel);
      const l = await zetItemsOpLijst(
        hulp.userId,
        v.recept.teKopen.map((i) => ({ ...i, recipe_id: r.id })),
      );
      lijstErbij += l.aantal;
      gedaan.push(l.herstel);
    }
    for (const s of stappen) {
      if (s.soort !== "eters") continue;
      await hulp.bewaarEters(s.planId, s.lidIds);
      gedaan.push(() => hulp.bewaarEters(s.planId, s.vorige));
    }
    const acties = stappen
      .map((s) => actieVoor(s, hulp.userId))
      .filter((a): a is () => Promise<PlanUitvoering> => !!a);
    if (acties.length) {
      const r = await wijzigMenu(hulp.userId, planSamen(acties));
      effect = r.effect;
      gedaan.push(r.herstel);
    }
    for (const s of stappen) {
      if (s.soort === "lijst") {
        const l = await zetOpLijst(hulp, s, v.lijst.erbij);
        lijstErbij += l.aantal;
        gedaan.push(l.herstel);
      } else if (s.soort === "lijst-item" && s.actie === "erbij") {
        const l = await zetItemsOpLijst(
          hulp.userId,
          s.producten.map((name) => ({ name, quantity: null, unit: "" })),
        );
        lijstErbij += l.aantal;
        gedaan.push(l.herstel);
      } else if (s.soort === "lijst-item") {
        const l = await haalItemsVanLijst(hulp.userId, s.producten);
        lijstEraf += l.aantal;
        gedaan.push(l.herstel);
      }
    }
  } catch (fout) {
    await draaiTerug(gedaan);
    throw fout;
  }
  let klaar = false;
  return {
    effect,
    lijstErbij,
    lijstEraf,
    variant,
    herstel: async () => {
      if (klaar) return;
      klaar = true;
      await draaiTerug(gedaan);
    },
  };
}
