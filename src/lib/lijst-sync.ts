/**
 * Beslissing 5 (eigenaar, 1 dec 2026) — de boodschappenlijst volgt het weekmenu automatisch.
 *
 * - "automatisch" (standaard): elke wijziging in je weekmenu (toevoegen, vervangen, verwijderen,
 *   aantal personen) stuurt de lijst meteen bij, met "Ongedaan maken" in de melding.
 *   Handmatige en afgevinkte items blijven altijd staan (`lijstBijsturen`).
 * - "vragen": de lijst blijft zoals ze is; bovenaan Lijst staat "Je weekmenu vraagt nog N
 *   dingen — Zet ze op mijn lijst" (zoals vroeger).
 *
 * Een keuze op dit toestel (geen migratie nodig). Opslag geblokkeerd: dan geldt "automatisch".
 */
import { useSyncExternalStore } from "react";
import { voorraadModus } from "@/lib/intelligentie/voorraad-modus";

export type LijstSync = "automatisch" | "vragen";

const sleutel = (userId: string) => `foodlo:lijst-volgt-menu:${userId}`;
const GEWIJZIGD = "foodlo:lijst-sync";

export function leesLijstSync(userId: string | null | undefined): LijstSync {
  if (!userId) return "automatisch";
  try {
    return window.localStorage.getItem(sleutel(userId)) === "vragen" ? "vragen" : "automatisch";
  } catch {
    return "automatisch";
  }
}

export function zetLijstSync(userId: string, w: LijstSync) {
  try {
    window.localStorage.setItem(sleutel(userId), w);
  } catch {
    /* geblokkeerd: blijft automatisch */
  }
  try {
    window.dispatchEvent(new Event(GEWIJZIGD));
  } catch {
    /* geen browser */
  }
}

function abonneer(melding: () => void) {
  window.addEventListener(GEWIJZIGD, melding);
  window.addEventListener("storage", melding);
  return () => {
    window.removeEventListener(GEWIJZIGD, melding);
    window.removeEventListener("storage", melding);
  };
}

export function useLijstSync(userId: string | null | undefined): LijstSync {
  return useSyncExternalStore(
    abonneer,
    () => leesLijstSync(userId),
    () => "automatisch" as const,
  );
}

/**
 * Telt de voorraad mee bij het bijsturen? Alleen als je ze bijhoudt. Zette je "voorraad
 * bijhouden" uit, dan telt alleen je basisvoorraad ("heb je meestal"); onbekende voorraad is
 * nooit "in huis".
 */
export function voorraadTeltMee(userId: string): boolean {
  return voorraadModus(userId) !== "niet";
}
