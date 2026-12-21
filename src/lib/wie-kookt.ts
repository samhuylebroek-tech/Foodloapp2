/**
 * M10-D (restpunt M10-B): wie kookt er bij een geplande maaltijd?
 *
 * - Op het account in `meal_plan.kok_lid_id` (voorstel 0034). De databank bewaakt wie het mag
 *   zetten (trigger `meal_plan_bewaak_kok`): dezelfde rechten als het weekmenu zelf.
 * - Bestaat die kolom nog niet (productie vóór de migratie), dan op dit toestel.
 * - Eén kok per maaltijd, of niemand. Alleen een lid-id; geen gezondheidsgegevens, niets naar AI.
 */
import type { HuishoudenLid } from "@/lib/gezin-veiligheid";
import { db } from "@/lib/module-beschikbaar";

type MogelijkeFout = { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };

/** Waar als de fout betekent dat een kolom niet bestaat (Postgres 42703, PostgREST PGRST204). */
export function isOntbrekendeKolom(fout: unknown): boolean {
  if (!fout || typeof fout !== "object") return false;
  const f = fout as MogelijkeFout;
  const code = typeof f.code === "string" ? f.code : "";
  if (code === "42703" || code === "PGRST204") return true;
  const tekst = [f.message, f.details, f.hint]
    .filter((x): x is string => typeof x === "string")
    .join(" ");
  return (
    /column ["']?[\w.]+["']? does not exist/i.test(tekst) ||
    /could not find the ['"]?\w+['"]? column/i.test(tekst)
  );
}

/** Waar als de databank de keuze weigert (geen recht op dit weekmenu). */
export function isGeweigerd(fout: unknown): boolean {
  if (!fout || typeof fout !== "object") return false;
  const code = (fout as MogelijkeFout).code;
  return code === "42501";
}

/** De kok van een maaltijd, of null (niemand gekozen, of het lid is niet meer in het gezin). */
export function kokVan<T extends Pick<HuishoudenLid, "id">>(
  leden: readonly T[],
  lidId: string | null | undefined,
): T | null {
  if (!lidId) return null;
  return leden.find((l) => l.id === lidId) ?? null;
}

/** Korte zin voor de weekkaart. */
export function kokTekst(naam: string | null | undefined): string {
  return naam ? `Kookt: ${naam}` : "Nog niet gekozen wie kookt";
}

// ---------- Account (voorstel 0034) ----------

export type KokStand =
  { beschikbaar: true; koks: Record<string, string | null> } | { beschikbaar: false };

export async function haalKoks(planIds: readonly string[]): Promise<KokStand> {
  if (!planIds.length) return { beschikbaar: true, koks: {} };
  const { data, error } = await db
    .from("meal_plan")
    .select("id, kok_lid_id")
    .in("id", [...planIds]);
  if (error) {
    if (isOntbrekendeKolom(error)) return { beschikbaar: false };
    throw error;
  }
  const koks: Record<string, string | null> = {};
  for (const r of (data ?? []) as { id: string; kok_lid_id: string | null }[])
    koks[r.id] = r.kok_lid_id ?? null;
  return { beschikbaar: true, koks };
}

/**
 * Bewaart de kok. Gooit bij een weigering of netwerkfout; geeft "ontbreekt" terug als de kolom
 * (nog) niet bestaat, zodat de app op het toestel kan bewaren.
 */
export async function zetKok(planId: string, lidId: string | null): Promise<"ok" | "ontbreekt"> {
  const { data, error } = await db
    .from("meal_plan")
    .update({ kok_lid_id: lidId })
    .eq("id", planId)
    .select("id");
  if (error) {
    if (isOntbrekendeKolom(error)) return "ontbreekt";
    throw error;
  }
  // RLS: geen rij terug = geen recht op deze maaltijd.
  if (!data?.length) throw Object.assign(new Error("geen recht"), { code: "42501" });
  return "ok";
}

// ---------- Terugval op het toestel ----------

const MAX_TOESTEL = 200;

function sleutel(userId: string) {
  return `foodlo:wie-kookt:${userId}`;
}

export function leesToestelKoks(userId: string | null | undefined): Record<string, string> {
  if (!userId) return {};
  try {
    const ruw = JSON.parse(window.localStorage.getItem(sleutel(userId)) ?? "{}") as unknown;
    if (!ruw || typeof ruw !== "object" || Array.isArray(ruw)) return {};
    const uit: Record<string, string> = {};
    for (const [plan, id] of Object.entries(ruw as Record<string, unknown>))
      if (typeof id === "string" && id) uit[plan] = id;
    return uit;
  } catch {
    return {};
  }
}

/** `lidId` null = niemand gekozen. */
export function bewaarToestelKok(
  userId: string | null | undefined,
  planId: string,
  lidId: string | null,
) {
  if (!userId) return;
  const alles = leesToestelKoks(userId);
  delete alles[planId];
  if (lidId) alles[planId] = lidId;
  const sleutels = Object.keys(alles);
  for (const oud of sleutels.slice(0, Math.max(0, sleutels.length - MAX_TOESTEL)))
    delete alles[oud];
  try {
    window.localStorage.setItem(sleutel(userId), JSON.stringify(alles));
  } catch {
    /* privévenster: dan alleen voor nu */
  }
}
