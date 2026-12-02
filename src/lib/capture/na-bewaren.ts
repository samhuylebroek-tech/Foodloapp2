/**
 * M4 — Na het bewaren van een nieuw recept toont het recept eenmalig "Plan in / Zet op lijst /
 * Kook nu". Het nieuwe recept-id staat even in sessionStorage (geen URL-parameter, zodat links
 * en de terugknop gewoon blijven werken).
 */
export const NET_BEWAARD_SLEUTEL = "foodlo-net-bewaard";

export function markeerNetBewaard(id: string): void {
  try {
    window.sessionStorage.setItem(NET_BEWAARD_SLEUTEL, id);
  } catch {
    // geen opslag: de knoppen staan ook gewoon op het recept
  }
}

/** True (één keer) als dit recept net bewaard werd. */
export function leesNetBewaard(id: string): boolean {
  try {
    if (window.sessionStorage.getItem(NET_BEWAARD_SLEUTEL) !== id) return false;
    window.sessionStorage.removeItem(NET_BEWAARD_SLEUTEL);
    return true;
  } catch {
    return false;
  }
}
