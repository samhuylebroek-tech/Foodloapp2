/**
 * Testfactuurnummers (TEST-2026-0001). Vroeger "aantal facturen + 1": twee gelijktijdige aanvragen
 * kregen hetzelfde nummer en de UNIQUE-regel weigerde de tweede factuur (S-09). Nu: hoogste
 * nummer van dit jaar + 1, en bij een botsing opnieuw met het volgende nummer (zie
 * `voegFactuurIn` in betalen.functions.ts). Een databank-sequence per jaar blijft het voorstel voor
 * de echte betaalprovider (0026).

 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { schoonFouttekst } from "@/lib/log-schoon";

export const FACTUUR_VOORVOEGSEL = "TEST";

/** Het volgende nummer na het hoogste nummer van dit jaar (`null` = nog geen factuur dit jaar). */
export function volgendFactuurnummer(hoogste: string | null | undefined, jaar: number, extra = 0) {
  const m = hoogste ? /^TEST-(\d{4})-(\d+)$/.exec(hoogste) : null;
  const laatste = m && Number(m[1]) === jaar ? Number(m[2]) : 0;
  return `${FACTUUR_VOORVOEGSEL}-${jaar}-${String(laatste + 1 + extra).padStart(4, "0")}`;
}

/** Hoogste nummer uit een lijst (numeriek, niet alfabetisch: 10000 > 9999). */
export function hoogsteFactuurnummer(
  nummers: readonly (string | null | undefined)[],
  jaar: number,
) {
  let beste: { n: number; s: string } | null = null;
  for (const s of nummers) {
    const m = s ? /^TEST-(\d{4})-(\d+)$/.exec(s) : null;
    if (!m || Number(m[1]) !== jaar) continue;
    const n = Number(m[2]);
    if (!beste || n > beste.n) beste = { n, s: s as string };
  }
  return beste?.s ?? null;
}

/** Is dit een botsing op een UNIQUE-regel (Postgres 23505)? */
export function isUniekeBotsing(
  fout: { code?: string | null; message?: string | null } | null | undefined,
) {
  if (!fout) return false;
  return fout.code === "23505" || /duplicate key/i.test(fout.message ?? "");
}

/** Hoogste testfactuurnummer van dit jaar (de 20 nieuwste volstaan: nummers stijgen met de tijd). */
async function hoogsteNummer(db: SupabaseClient, jaar: number): Promise<string | null> {
  const { data } = await db
    .from("facturen")
    .select("nummer")
    .like("nummer", `TEST-${jaar}-%`)
    .order("created_at", { ascending: false })
    .limit(20);
  return hoogsteFactuurnummer(
    ((data ?? []) as { nummer: string }[]).map((r) => r.nummer),
    jaar,
  );
}

/**
 * Factuur invoegen met het volgende vrije nummer (S-09). Twee gelijktijdige aanvragen kunnen
 * hetzelfde nummer kiezen; de UNIQUE-regel weigert er dan één, en die probeert het opnieuw met
 * een volgend nummer (max. 5 keer). Zo gaat er geen factuur verloren.
 */
export async function voegFactuurIn(
  db: SupabaseClient,
  rij: Record<string, unknown>,
): Promise<string | null> {
  const jaar = new Date().getFullYear();
  let fout: unknown = null;
  let vorige: string | null = null;
  for (let poging = 0; poging < 5; poging++) {
    // Opnieuw lezen; is dat nog niet bijgewerkt, dan minstens één verder dan de vorige poging.
    const hoogste = hoogsteFactuurnummer([await hoogsteNummer(db, jaar), vorige], jaar);
    const nummer = volgendFactuurnummer(hoogste, jaar);
    vorige = nummer;
    const { error } = await db.from("facturen").insert({ ...rij, nummer });
    if (!error) return nummer;
    fout = error;
    if (!isUniekeBotsing(error as { code?: string; message?: string })) break;
  }
  // BUG-279: nooit het volledige foutobject loggen — `details` van PostgreSQL bevat bij een
  // CHECK-fout de hele rij ("Failing row contains (…)"), dus factuurgegevens van een klant.
  const f = (fout ?? {}) as { code?: string; message?: string };
  console.error("factuur invoegen mislukt", f.code ?? "", schoonFouttekst(f.message ?? ""));
  return null;
}
