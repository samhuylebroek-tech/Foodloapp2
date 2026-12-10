/**
 * M9-D (D-07) — Je lijst of mandje meenemen naar een echte winkel, eerlijk.
 *
 * Foodlo bestelt nooit zelf (geen winkel biedt een publieke koppeling, zie
 * docs/foodlo/SUPERMARKT-INTEGRATIES.md). Wat wel kan, zonder netwerk en zonder akkoord:
 * - de lijst als gewone tekst (kopiëren, delen, afdrukken), per afdeling in jouw winkelvolgorde;
 * - per winkel de webwinkel openen, en per product een gewone zoeklink van die winkel.
 * De gebruiker bestelt en betaalt zelf in de winkel. Foodlo zegt nooit "besteld".
 */
import {
  CATEGORIE_LABEL,
  CATEGORIE_VOLGORDE,
  categorieVan,
  type CategorieId,
} from "@/lib/categorie";
import { toonBelgischeMaat } from "@/lib/ingredienten";
import { zoekLink, type Winkel } from "./winkels";

export type OverdrachtRegel = {
  name: string;
  quantity: number | null;
  unit: string | null;
  /** Gekozen product in het (test)mandje, als er een is. */
  product?: string | null;
  aantal?: number | null;
};

export type Afdeling = { id: CategorieId; label: string; regels: OverdrachtRegel[] };

/** Regels per afdeling, in de volgorde van je winkel. Lege afdelingen vallen weg. */
export function perAfdeling(
  regels: readonly OverdrachtRegel[],
  volgorde: readonly CategorieId[] = CATEGORIE_VOLGORDE,
  correcties: Record<string, CategorieId> | undefined = {},
): Afdeling[] {
  const groepen = new Map<CategorieId, OverdrachtRegel[]>();
  for (const r of regels) {
    const c = categorieVan(r.name, correcties ?? {});
    groepen.set(c, [...(groepen.get(c) ?? []), r]);
  }
  const ids = [...volgorde, ...CATEGORIE_VOLGORDE.filter((c) => !volgorde.includes(c))];
  return ids
    .filter((id) => groepen.has(id))
    .map((id) => ({ id, label: CATEGORIE_LABEL[id], regels: groepen.get(id)! }));
}

/** "1 l melk" of "2 × Halfvolle melk (test) — voor 1 l melk". */
export function regelTekst(r: OverdrachtRegel): string {
  const lijst = [toonBelgischeMaat(r.quantity, r.unit ?? ""), r.name].filter(Boolean).join(" ");
  if (!r.product) return lijst;
  return `${r.product}${r.aantal && r.aantal > 1 ? `, ${r.aantal} stuks` : ""} (voor ${lijst})`;
}

/**
 * De lijst als gewone tekst, om te kopiëren of te delen. Per afdeling; zonder prijzen (die zijn
 * geen deel van wat je koopt, en een richtprijs zou op papier als echte prijs kunnen lijken).
 */
export function lijstAlsTekst(
  titel: string,
  regels: readonly OverdrachtRegel[],
  opties: {
    volgorde?: readonly CategorieId[] | undefined;
    correcties?: Record<string, CategorieId> | undefined;
    winkel?: string | null | undefined;
  } = {},
): string {
  const kop = [titel.trim() || "Boodschappen", opties.winkel ? `(${opties.winkel})` : ""]
    .filter(Boolean)
    .join(" ");
  if (!regels.length) return `${kop}\n\nNiets meer te kopen.`;
  const delen = perAfdeling(regels, opties.volgorde, opties.correcties).map(
    (a) => `${a.label}\n${a.regels.map((r) => `- ${regelTekst(r)}`).join("\n")}`,
  );
  return `${kop}\n\n${delen.join("\n\n")}\n\nGemaakt met Foodlo. Je bestelt en betaalt zelf bij de winkel.`;
}

export type ZoekRegel = { tekst: string; link: string | null };

/** Per regel een zoeklink bij de winkel (alleen als de winkel een publieke zoekpagina heeft). */
export function zoekLinks(winkel: Winkel, regels: readonly OverdrachtRegel[]): ZoekRegel[] {
  return regels.map((r) => {
    const zoekterm = r.product ? r.product.replace(/\s*\(test\)\s*$/i, "") : r.name;
    return { tekst: regelTekst(r), link: zoekLink(winkel, zoekterm) };
  });
}

/** Status van een mandje. "besteld" bestaat bewust niet: dat kan alleen met een echte bevestiging van de winkel. */
export type MandjeStatus = "testmandje" | "overgedragen";

export function statusTekst(status: MandjeStatus, winkel?: string | null): string {
  if (status === "overgedragen")
    return winkel
      ? `Meegenomen naar ${winkel}: je bestelt zelf in de winkel`
      : "Meegenomen: je bestelt zelf in de winkel";
  return "Testmandje: niets besteld";
}
