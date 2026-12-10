/**
 * M10-C (DEEL 4G) — Meerdere winkels: alles bij één, je voorkeurswinkel, goedkoopste totaal,
 * per product verdelen, goedkoopste per afdeling — met de verschillen en bijkomende kosten.
 *
 * Bouwt op `vergelijkWinkels` (zelfde prijzen, zelfde 70 %-regel). Eerlijk:
 * - levering en minimumbedrag tellen alleen als JIJ ze invulde ("volgens jouw winkelinfo");
 *   onbekend = onbekend (nooit € 0 verzonnen, nooit van een winkelsite gehaald);
 * - een product zonder prijs telt nergens mee en staat bij "zonder prijs";
 * - "goedkoopste" alleen als `vergelijkWinkels` genoeg gemeenschappelijke prijzen vond.
 */
import { CATEGORIE_LABEL, categorieVan, type CategorieId } from "@/lib/categorie";
import type { Vergelijking, VergelijkRegel } from "./vergelijk";

export type StrategieId = "een-winkel" | "voorkeur" | "goedkoopste" | "verdeeld" | "per-afdeling";

export type Strategie = {
  id: StrategieId;
  titel: string;
  /** Welke winkels je bezoekt / waar je bestelt. */
  winkels: string[];
  /** Som van de gekende productprijzen, in cent. */
  productenCent: number;
  /** Som van de leveringskosten die je invulde; null als een gebruikte winkel er geen heeft. */
  leveringCent: number | null;
  /** Producten + (gekende) levering. */
  totaalCent: number;
  /** Producten zonder prijs in deze aanpak (tellen niet mee). */
  zonderPrijs: number;
  /** Per winkel: welke producten (voor "verdeeld" en "per afdeling"). */
  perWinkel: { winkel: string; producten: string[]; cent: number }[];
  waarschuwingen: string[];
  /** Verschil met de goedkoopste aanpak (in cent), als die eerlijk te bepalen is. */
  verschilCent: number | null;
};

type Kosten = Record<string, { leveringCent?: number | null; minimumCent?: number | null }>;

function centVan(v: Vergelijking, winkel: string, regelId: string): number | null {
  return (
    v.winkels.find((w) => w.winkel === winkel)?.perProduct.find((p) => p.regel.id === regelId)
      ?.cent ?? null
  );
}

const euro = (cent: number) =>
  `€\u00a0${(cent / 100).toLocaleString("nl-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function maak(
  id: StrategieId,
  titel: string,
  toewijzing: Map<string, VergelijkRegel[]>,
  v: Vergelijking,
  regels: readonly VergelijkRegel[],
  kosten: Kosten,
): Strategie {
  const perWinkel = [...toewijzing].map(([winkel, rs]) => {
    let cent = 0;
    const producten: string[] = [];
    for (const r of rs) {
      const c = centVan(v, winkel, r.id);
      if (c === null) continue;
      cent += c;
      producten.push(r.name);
    }
    return { winkel, producten, cent };
  });
  const metPrijs = perWinkel.reduce((s, w) => s + w.producten.length, 0);
  const productenCent = perWinkel.reduce((s, w) => s + w.cent, 0);
  const gebruikt = perWinkel.filter((w) => w.producten.length).map((w) => w.winkel);
  const leveringen = gebruikt.map((w) => kosten[w]?.leveringCent ?? null);
  const leveringCent = leveringen.some((l) => l === null)
    ? null
    : leveringen.reduce<number>((s, l) => s + (l ?? 0), 0);
  const waarschuwingen: string[] = [];
  for (const w of perWinkel) {
    const min = kosten[w.winkel]?.minimumCent ?? null;
    if (min !== null && w.producten.length && w.cent < min)
      waarschuwingen.push(
        `Minimumbedrag bij ${w.winkel} niet gehaald: ${euro(w.cent)} van ${euro(min)} (volgens jouw winkelinfo).`,
      );
  }
  if (leveringCent === null && gebruikt.length)
    waarschuwingen.push(
      `Leveringskosten onbekend voor ${gebruikt.filter((w) => (kosten[w]?.leveringCent ?? null) === null).join(", ")}: niet meegeteld.`,
    );
  if (gebruikt.length > 1)
    waarschuwingen.push(`Je gaat naar ${gebruikt.length} winkels (meer tijd of meer leveringen).`);
  return {
    id,
    titel,
    winkels: gebruikt,
    productenCent,
    leveringCent,
    totaalCent: productenCent + (leveringCent ?? 0),
    zonderPrijs: regels.length - metPrijs,
    perWinkel: perWinkel.filter((w) => w.producten.length),
    waarschuwingen,
    verschilCent: null,
  };
}

/**
 * Alle aanpakken voor dezelfde lijst. `voorkeur` = je voorkeurswinkel (als die vergeleken wordt).
 * Volgorde: voorkeur, goedkoopste (alleen als eerlijk), elke winkel apart, verdeeld, per afdeling.
 */
export function winkelStrategieen(
  v: Vergelijking,
  opties: { kosten?: Kosten; voorkeur?: string | null } = {},
): Strategie[] {
  const kosten = opties.kosten ?? {};
  const regels = v.winkels[0]?.perProduct.map((p) => p.regel) ?? [];
  if (v.winkels.length < 2 || !regels.length) return [];
  const alles = (w: string) => new Map([[w, [...regels]]]);
  const uit: Strategie[] = [];

  for (const w of v.winkels)
    uit.push(maak("een-winkel", `Alles bij ${w.winkel}`, alles(w.winkel), v, regels, kosten));

  const voorkeur = opties.voorkeur && v.winkels.some((w) => w.winkel === opties.voorkeur);
  if (voorkeur)
    uit.unshift(
      maak(
        "voorkeur",
        `Je voorkeurswinkel (${opties.voorkeur})`,
        alles(opties.voorkeur!),
        v,
        regels,
        kosten,
      ),
    );
  if (v.voldoende && v.beste)
    uit.unshift(
      maak("goedkoopste", `Goedkoopste winkel (${v.beste})`, alles(v.beste), v, regels, kosten),
    );

  // Per product de goedkoopste (alleen waar 2+ winkels een prijs hebben; de rest bij de winkel
  // met de meeste prijzen).
  const meeste = [...v.winkels].sort((a, b) => b.metPrijs - a.metPrijs)[0]!.winkel;
  const verdeeld = new Map<string, VergelijkRegel[]>();
  for (const r of regels) {
    const d = v.verdeling.find((x) => x.regel.id === r.id);
    const w = d?.winkel ?? meeste;
    verdeeld.set(w, [...(verdeeld.get(w) ?? []), r]);
  }
  uit.push(maak("verdeeld", "Per product de goedkoopste winkel", verdeeld, v, regels, kosten));

  // Per afdeling: de winkel die over de producten van die afdeling (met prijs in alle winkels)
  // het goedkoopst is; zonder gemeenschappelijke prijzen: de winkel met de meeste prijzen.
  const afdelingen = new Map<CategorieId, VergelijkRegel[]>();
  for (const r of regels) {
    const c = categorieVan(r.name, {});
    afdelingen.set(c, [...(afdelingen.get(c) ?? []), r]);
  }
  const perAfdeling = new Map<string, VergelijkRegel[]>();
  for (const [, rs] of afdelingen) {
    const gemeen = rs.filter((r) => v.winkels.every((w) => centVan(v, w.winkel, r.id) !== null));
    let kies = meeste;
    if (gemeen.length) {
      kies = [...v.winkels]
        .map((w) => ({
          w: w.winkel,
          c: gemeen.reduce((s, r) => s + (centVan(v, w.winkel, r.id) ?? 0), 0),
        }))
        .sort((a, b) => a.c - b.c)[0]!.w;
    }
    perAfdeling.set(kies, [...(perAfdeling.get(kies) ?? []), ...rs]);
  }
  uit.push(
    maak("per-afdeling", "Per afdeling de goedkoopste winkel", perAfdeling, v, regels, kosten),
  );

  // Verschil met de goedkoopste aanpak: alleen eerlijk als alle aanpakken evenveel producten
  // met prijs hebben (anders lijkt een aanpak goedkoper omdat er prijzen ontbreken).
  const zelfdeDekking = uit.every((s) => s.zonderPrijs === uit[0]!.zonderPrijs);
  if (zelfdeDekking && v.voldoende) {
    const min = Math.min(...uit.map((s) => s.totaalCent));
    for (const s of uit) s.verschilCent = s.totaalCent - min;
  }
  // "Alles bij X" niet dubbel tonen als X al de voorkeurs- of goedkoopste winkel is.
  const bovenaan = new Set(
    uit
      .filter((s) => s.id === "voorkeur" || s.id === "goedkoopste")
      .map((s) => s.winkels.join("+")),
  );
  return uit.filter((s) => s.id !== "een-winkel" || !bovenaan.has(s.winkels.join("+")));
}

/** "Groenten en fruit" enz., voor de uitleg per afdeling. */
export function afdelingLabel(naam: string): string {
  return CATEGORIE_LABEL[categorieVan(naam, {})];
}
