/**
 * M9-D (D-10) — Winkels eerlijk vergelijken.
 *
 * Zelfde lijst, per winkel: totaal van de GEKENDE prijzen, "n van m met prijs", wat ontbreekt,
 * de oudste prijsdatum en het label. Een winnaar ("goedkoopste") alleen als er genoeg
 * vergelijkbare gegevens zijn: minstens `MIN_DEKKING` van de producten heeft in ELKE vergeleken
 * winkel een prijs. Het prijsverschil wordt alleen over die gemeenschappelijke producten
 * gerekend (anders zou een winkel "goedkoper" lijken omdat er prijzen ontbreken).
 * Levering en minimumbedrag tellen alleen mee als de gebruiker ze zelf invulde.
 */
import { kostMetHerkomst } from "@/lib/budget";
import { isBasis } from "@/lib/voorraad-match";
import { eigenBron, type EigenPrijs } from "./eigen";
import { herkomstVanTotaal, type PrijsHerkomst } from "./herkomst";

export const MIN_DEKKING = 0.7;

export type VergelijkRegel = {
  id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
};

export type WinkelKosten = { leveringCent?: number | null; minimumCent?: number | null };

export type ProductPrijs = { regel: VergelijkRegel; cent: number | null; herkomst: PrijsHerkomst };

export type WinkelVergelijking = {
  winkel: string;
  totaalCent: number;
  metPrijs: number;
  aantal: number;
  dekking: number;
  ontbrekend: string[];
  oudste: string | null;
  herkomst: PrijsHerkomst;
  perProduct: ProductPrijs[];
  leveringCent: number | null;
  minimumCent: number | null;
  /** Haalt het totaal het minimumbedrag niet (als de gebruiker dat invulde)? */
  onderMinimum: boolean;
};

export type Vergelijking = {
  winkels: WinkelVergelijking[];
  /** Producten met een prijs in alle vergeleken winkels. */
  gemeenschappelijk: number;
  voldoende: boolean;
  /** Goedkoopste winkel over de gemeenschappelijke producten (+ levering), of null. */
  beste: string | null;
  /** Verschil met de duurste, in cent (alleen als `beste`). */
  besparingCent: number | null;
  /** Per product de goedkoopste winkel (voor "verdelen"), alleen waar 2+ winkels een prijs hebben. */
  verdeling: { regel: VergelijkRegel; winkel: string; cent: number }[];
  /** Totaal bij verdelen over winkels (gekende prijzen), in cent. */
  verdeeldCent: number;
};

function prijsBij(
  regel: VergelijkRegel,
  prijzen: readonly EigenPrijs[],
  winkel: string,
  nu?: Date,
): ProductPrijs {
  const bron = eigenBron(prijzen, { winkel, winkelNaam: winkel, ...(nu ? { nu } : {}) });
  const k = kostMetHerkomst(
    { name: regel.name, quantity: regel.quantity ?? 1, unit: regel.unit ?? "" },
    1,
    bron,
  );
  return {
    regel,
    cent: k.eur === null ? null : Math.round(k.eur * 100),
    herkomst: k.herkomst,
  };
}

export function vergelijkWinkels(
  regels: readonly VergelijkRegel[],
  prijzen: readonly EigenPrijs[],
  winkels: readonly string[],
  opties: { kosten?: Record<string, WinkelKosten>; nu?: Date } = {},
): Vergelijking {
  const telbaar = regels.filter((r) => !isBasis(r.name));
  const lijst: WinkelVergelijking[] = winkels.map((w) => {
    const perProduct = telbaar.map((r) => prijsBij(r, prijzen, w, opties.nu));
    const bekend = perProduct.filter((p) => p.cent !== null);
    const totaalCent = bekend.reduce((s, p) => s + (p.cent ?? 0), 0);
    const kosten = opties.kosten?.[w] ?? {};
    const minimumCent = kosten.minimumCent ?? null;
    return {
      winkel: w,
      totaalCent,
      metPrijs: bekend.length,
      aantal: telbaar.length,
      dekking: telbaar.length ? bekend.length / telbaar.length : 0,
      ontbrekend: perProduct.filter((p) => p.cent === null).map((p) => p.regel.name),
      oudste:
        bekend
          .map((p) => p.herkomst.tijdstip)
          .filter((t): t is string => !!t)
          .sort()[0] ?? null,
      herkomst: herkomstVanTotaal(perProduct.map((p) => p.herkomst)),
      perProduct,
      leveringCent: kosten.leveringCent ?? null,
      minimumCent,
      onderMinimum: minimumCent !== null && totaalCent < minimumCent,
    };
  });

  const gemeenschappelijkeIds = telbaar
    .filter((r) => lijst.every((w) => w.perProduct.find((p) => p.regel.id === r.id)?.cent !== null))
    .map((r) => r.id);
  const gemeenschappelijk = gemeenschappelijkeIds.length;
  const voldoende =
    lijst.length >= 2 && telbaar.length > 0 && gemeenschappelijk / telbaar.length >= MIN_DEKKING;

  let beste: string | null = null;
  let besparingCent: number | null = null;
  if (voldoende) {
    const som = lijst.map((w) => ({
      w: w.winkel,
      cent:
        w.perProduct
          .filter((p) => gemeenschappelijkeIds.includes(p.regel.id))
          .reduce((s, p) => s + (p.cent ?? 0), 0) + (w.leveringCent ?? 0),
    }));
    som.sort((a, b) => a.cent - b.cent);
    // Gelijk = geen winnaar.
    if (som[0]!.cent < som[som.length - 1]!.cent) {
      beste = som[0]!.w;
      besparingCent = som[som.length - 1]!.cent - som[0]!.cent;
    }
  }

  const verdeling: Vergelijking["verdeling"] = [];
  let verdeeldCent = 0;
  for (const r of telbaar) {
    const opties2 = lijst
      .map((w) => ({
        w: w.winkel,
        cent: w.perProduct.find((p) => p.regel.id === r.id)?.cent ?? null,
      }))
      .filter((x): x is { w: string; cent: number } => x.cent !== null)
      .sort((a, b) => a.cent - b.cent);
    if (opties2.length >= 2) {
      verdeling.push({ regel: r, winkel: opties2[0]!.w, cent: opties2[0]!.cent });
      verdeeldCent += opties2[0]!.cent;
    }
  }

  return {
    winkels: lijst,
    gemeenschappelijk,
    voldoende,
    beste,
    besparingCent,
    verdeling,
    verdeeldCent,
  };
}

/** Welke winkels hebben al eigen prijzen (meest gebruikte eerst)? */
export function winkelsMetPrijzen(prijzen: readonly EigenPrijs[]): string[] {
  const tel = new Map<string, number>();
  for (const p of prijzen) if (p.winkel) tel.set(p.winkel, (tel.get(p.winkel) ?? 0) + 1);
  return [...tel].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([w]) => w);
}
