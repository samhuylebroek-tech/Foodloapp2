/**
 * A-001 — "Vul aan met nieuwe recepten" (Foodlo-keuken en makers die je volgt) in het
 * weekvoorstel. Standaard aan (beslissing eigenaar 1 dec 2026); per gebruiker uit te zetten op
 * dit toestel. Alleen een gemak: zonder opslag (privévenster) blijft het gewoon aan.
 */
const sleutel = (userId: string) => `foodlo:planner-aanvullen:${userId}`;

export function leesAanvullen(userId: string | null | undefined): boolean {
  if (!userId) return true;
  try {
    return window.localStorage.getItem(sleutel(userId)) !== "nee";
  } catch {
    return true;
  }
}

export function zetAanvullen(userId: string, aan: boolean) {
  try {
    window.localStorage.setItem(sleutel(userId), aan ? "ja" : "nee");
  } catch {
    /* privévenster: niets bewaren */
  }
}
