/**
 * A-036 — "Lotte staat er twee keer": een gezinslid zonder account (bv. kindprofiel "Lotte") en
 * een account in hetzelfde gezin ("Lotte Peeters", lid of uitgenodigd) met dezelfde voornaam.
 *
 * Koppelen (het profiel aan het account hangen) kan pas met voorstel 0027: de databankregels van
 * 0010 laten niemand het account van een ander aan een profiel hangen, en dat is goed zo (het
 * account moet zelf akkoord gaan). Tot dan toont Foodlo duidelijk dat het waarschijnlijk dezelfde
 * persoon is en dat de allergieën van het profiel blijven gelden. Niets wordt samengevoegd.
 */
import { normaliseerTekst } from "@/lib/zoeken";

export type AccountLid = { user_id: string; naam: string; status: string };

const voornaam = (naam: string) => normaliseerTekst(naam).split(" ")[0] ?? "";

/** Per profiel-id zonder account: het account met dezelfde voornaam (als er precies één is). */
export function mogelijkDubbel(
  profielen: readonly { id: string; naam: string; user_id: string | null }[],
  accounts: readonly AccountLid[],
): Map<string, AccountLid> {
  const uit = new Map<string, AccountLid>();
  const gekoppeld = new Set(profielen.map((p) => p.user_id).filter(Boolean));
  for (const p of profielen) {
    if (p.user_id) continue;
    const vn = voornaam(p.naam);
    if (vn.length < 2) continue;
    const treffers = accounts.filter((a) => !gekoppeld.has(a.user_id) && voornaam(a.naam) === vn);
    if (treffers.length === 1) uit.set(p.id, treffers[0]!);
  }
  return uit;
}

export function dubbelUitleg(profielNaam: string, a: AccountLid): string {
  const stand = a.status === "actief" ? "hoort bij je gezin" : "is uitgenodigd";
  return `Waarschijnlijk dezelfde persoon als ${a.naam} (account, ${stand}). Foodlo houdt voor de zekerheid rekening met de allergieën en het dieet van “${profielNaam}”. Koppelen kan binnenkort; tot dan verandert er niets.`;
}
