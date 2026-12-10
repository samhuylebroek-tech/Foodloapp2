/**
 * M10 D-01 (P0) — het label "Gesponsord" blijft bij kopiëren en delen.
 *
 * Probleem: een kopie van een gesponsord recept kreeg een nieuw id; het label hangt aan het
 * gesponsorde item (`gesponsorde_items.recipe_id`) en verdween dus. Oplossing zonder migratie:
 * de kopie bewaart het label en de partnernaam in een SYSTEEMLABEL in de bestaande kolom
 * `recipes.tags`. Dat label:
 * - bestaat alleen uit "foodlo.gesponsord.v1." en cijfers (de tekens als getallen), zodat geen
 *   enkele woordregel (dieet, allergie, soort, zoeken) er ooit iets in kan lezen: sponsoring heeft
 *   zo nooit invloed op veiligheid of rangschikking;
 * - wordt nooit als gewoon label getoond of bewerkbaar gemaakt (`zonderSysteemTags`), en gaat bij
 *   bewaren altijd mee (`behoudSysteemTags`), zodat het label niet per ongeluk wegvalt;
 * - gaat mee bij elke volgende kopie (ook een kopie van een kopie).
 * Een echte kolom (`recipes.gesponsord_label`, `bron_recipe_id`) is een latere, optionele stap.
 */

export type SponsorInfo = { label: string; partner: string };

export const SYSTEEM_TAG_PREFIX = "foodlo.";
const SPONSOR_PREFIX = "foodlo.gesponsord.v1.";
const MAX_LENGTE = 80;

function naarCijfers(tekst: string): string {
  return [...tekst.slice(0, MAX_LENGTE)].map((c) => c.codePointAt(0)!).join("-");
}

function uitCijfers(code: string): string | null {
  if (!/^\d{1,7}(-\d{1,7})*$/.test(code)) return null;
  try {
    return String.fromCodePoint(...code.split("-").map(Number));
  } catch {
    return null;
  }
}

export function isSysteemTag(tag: string): boolean {
  return tag.trim().toLowerCase().startsWith(SYSTEEM_TAG_PREFIX);
}

/** De labels die de gebruiker ziet en bewerkt (zonder systeemlabels). */
export function zonderSysteemTags(tags: readonly string[] | null | undefined): string[] {
  return (tags ?? []).filter((t) => !isSysteemTag(t));
}

/** Bij bewaren: de systeemlabels van vroeger altijd behouden, wat de gebruiker ook bewerkte. */
export function behoudSysteemTags(
  nieuw: readonly string[],
  oud: readonly string[] | null | undefined,
): string[] {
  const systeem = (oud ?? []).filter(isSysteemTag);
  return [...new Set([...zonderSysteemTags(nieuw), ...systeem])];
}

export function sponsorTag(info: SponsorInfo): string {
  return `${SPONSOR_PREFIX}${naarCijfers(info.label.trim() || "Gesponsord")}.${naarCijfers(info.partner.trim())}`;
}

/** Het sponsorlabel uit de labels van een (gekopieerd) recept, of null. */
export function leesSponsorTag(tags: readonly string[] | null | undefined): SponsorInfo | null {
  for (const t of tags ?? []) {
    const s = t.trim();
    if (!s.toLowerCase().startsWith(SPONSOR_PREFIX)) continue;
    const [l, p] = s.slice(SPONSOR_PREFIX.length).split(".");
    const label = l ? uitCijfers(l) : null;
    const partner = p ? uitCijfers(p) : null;
    // Onleesbaar → toch "Gesponsord": een betaald recept mag nooit ongelabeld worden.
    return {
      label:
        label && /^(gesponsord|advertentie|reclame|in samenwerking met)/i.test(label)
          ? label
          : "Gesponsord",
      partner: partner && partner.trim() ? partner : "In samenwerking met een partner",
    };
  }
  return null;
}

/**
 * Labels voor een kopie: de gewone labels + het sponsorlabel als het origineel nu gesponsord is
 * (`huidig`) of zelf al een kopie van een gesponsord recept was (systeemlabel in `tags`).
 */
export function tagsVoorKopie(
  tags: readonly string[] | null | undefined,
  huidig: SponsorInfo | null | undefined,
): string[] {
  const info = huidig ?? leesSponsorTag(tags);
  const basis = (tags ?? []).filter((t) => !t.trim().toLowerCase().startsWith(SPONSOR_PREFIX));
  return info ? [...new Set([...basis, sponsorTag(info)])] : [...basis];
}

/** De regel in een deeltekst of afdruk: "Gesponsord · In samenwerking met X". */
export function sponsorRegel(info: SponsorInfo): string {
  return `${info.label} · ${info.partner}`;
}
