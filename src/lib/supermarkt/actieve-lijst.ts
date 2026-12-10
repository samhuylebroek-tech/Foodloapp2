/**
 * M9-D (D-08, BUG-243) — Welke boodschappenlijst is "actief"?
 *
 * De Lijst onthoudt (per gebruiker, op dit toestel) welke lijst je het laatst open had. Het
 * mandje en "Vergelijk winkels" nemen zonder `?lijst=` diezelfde lijst, in plaats van de
 * eerste lijst (vroeger: verkeerde lijst als je op je gezinslijst stond).
 */
const sleutel = (userId: string) => `foodlo:actieve-lijst:${userId}`;

export function leesActieveLijst(userId: string | null | undefined): string | null {
  if (!userId) return null;
  try {
    const w = window.localStorage.getItem(sleutel(userId));
    return w && /^[0-9a-f-]{36}$/i.test(w) ? w : null;
  } catch {
    return null;
  }
}

export function zetActieveLijst(userId: string | null | undefined, lijstId: string | null) {
  if (!userId) return;
  try {
    if (lijstId) window.localStorage.setItem(sleutel(userId), lijstId);
    else window.localStorage.removeItem(sleutel(userId));
  } catch {
    // opslag geblokkeerd: de lijst valt terug op de eerste
  }
}

/**
 * De lijst die het mandje gebruikt: expliciet gevraagd > actief (als die nog bestaat) >
 * gezinslijst als `voorkeurGezin` > eerste.
 */
export function kiesLijst(
  lijsten: readonly { id: string; group_id?: string | null }[],
  opties: {
    gevraagd?: string | null | undefined;
    actief?: string | null | undefined;
    voorkeurGezin?: boolean | undefined;
  } = {},
): string | null {
  if (opties.gevraagd) return opties.gevraagd;
  if (opties.actief && lijsten.some((l) => l.id === opties.actief)) return opties.actief;
  if (opties.voorkeurGezin) {
    const gezin = lijsten.find((l) => l.group_id);
    if (gezin) return gezin.id;
  }
  return lijsten[0]?.id ?? null;
}
