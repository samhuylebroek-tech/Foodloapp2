/**
 * M4 — Delen naar Foodlo (Web Share Target in het manifest).
 *
 * Een telefoon deelt tekst, een link of bestanden naar `/api/delen` (POST, multipart). Deze
 * functie beslist waar de gebruiker heen gaat: altijd naar `/recepten/nieuw`, met de juiste
 * keuze open en alles alvast ingevuld. Er wordt NOOIT iets vanzelf bewaard.
 * - link (ook video) → "Link plakken" / "Video-link" (dat kiest het formulier zelf);
 * - tekst → "Tekst plakken";
 * - PDF/Word/tekstbestand → tekst eruit (op de server, zonder AI) → "Tekst plakken" met bron;
 * - foto → "Foto van recept" met de uitleg dat je de foto nog eens kiest (een gedeelde foto
 *   kan zonder opslag niet doorgegeven worden; zie CAPTURE-STATUS.md);
 * - oud Word, scan-PDF, onbekend → eerlijke melding.
 */
import { leesBestandBytes, soortVanBestand } from "@/lib/capture/bestand";

export type GedeeldBestand = { naam: string; type: string; bytes: Uint8Array };

export type Gedeeld = {
  title?: string | null;
  text?: string | null;
  url?: string | null;
  bestanden?: GedeeldBestand[];
};

export type DeelMelding = "foto" | "scan" | "oud-word" | "onleesbaar" | "onbekend" | "te-groot";

/** Hoogstens zoveel tekens (URL-gecodeerd) in de doellink: ruim onder de 16 kB-kopgrens van Node. */
export const MAX_GECODEERD = 9000;

export function kortIn(tekst: string, max = MAX_GECODEERD): { tekst: string; ingekort: boolean } {
  if (encodeURIComponent(tekst).length <= max) return { tekst, ingekort: false };
  let laag = 0;
  let hoog = tekst.length;
  while (laag < hoog) {
    const mid = Math.ceil((laag + hoog) / 2);
    if (encodeURIComponent(tekst.slice(0, mid)).length <= max) laag = mid;
    else hoog = mid - 1;
  }
  // Niet midden in een regel stoppen als dat kan.
  const stuk = tekst.slice(0, laag);
  const regel = stuk.lastIndexOf("\n");
  return { tekst: regel > laag * 0.6 ? stuk.slice(0, regel) : stuk, ingekort: true };
}

function schoon(waarde: string | null | undefined, max: number): string {
  return (waarde ?? "").replace(/\r\n?/g, "\n").trim().slice(0, max);
}

/** Bouwt de doellink (pad + zoekparameters) voor wat er gedeeld werd. */
export async function doelVoorGedeeld(g: Gedeeld): Promise<string> {
  const p = new URLSearchParams();
  const titel = schoon(g.title, 200);
  let tekst = schoon(g.text, 20_000);
  const url = schoon(g.url, 2000);
  if (titel) p.set("title", titel);
  if (url && /^https?:\/\//i.test(url)) p.set("url", url);

  const bestand = (g.bestanden ?? []).find((b) => b.bytes.length > 0);
  if (bestand) {
    const soort = soortVanBestand(bestand.naam, bestand.type, bestand.bytes.subarray(0, 16));
    if (soort === "afbeelding") {
      p.set("melding", "foto");
    } else {
      const r = await leesBestandBytes(bestand.naam, bestand.type, bestand.bytes);
      if (r.ok) {
        tekst = [tekst, r.tekst].filter(Boolean).join("\n\n");
        p.set("bestand", bestand.naam.slice(0, 120));
      } else {
        const melding: DeelMelding =
          r.soort === "doc"
            ? "oud-word"
            : r.naar === "foto"
              ? "scan"
              : /te groot/.test(r.titel)
                ? "te-groot"
                : r.soort === "onbekend"
                  ? "onbekend"
                  : "onleesbaar";
        p.set("melding", melding);
        p.set("bestand", bestand.naam.slice(0, 120));
      }
    }
  }
  if (tekst) {
    const k = kortIn(tekst);
    p.set("text", k.tekst);
    if (k.ingekort) p.set("ingekort", "1");
  }
  const zoek = p.toString();
  return `/recepten/nieuw${zoek ? `?${zoek}` : ""}`;
}

export const DEEL_MELDINGEN: Record<DeelMelding, { titel: string; uitleg: string }> = {
  foto: {
    titel: "Je deelde een foto",
    uitleg:
      "Een gedeelde foto kunnen we nog niet rechtstreeks overnemen. Tik hieronder op “Kies een foto” en kies dezelfde foto nog eens.",
  },
  scan: {
    titel: "Deze PDF is een scan of foto",
    uitleg:
      "Er staat geen leesbare tekst in. Maak een foto of screenshot van de bladzijde en kies die hieronder: de slimme hulp leest ze (kost credits).",
  },
  "oud-word": {
    titel: "Dit is een oud Word-bestand (.doc)",
    uitleg:
      "Dat formaat kunnen we niet lezen. Open het in Word, kies “Opslaan als” → .docx of PDF en deel het opnieuw. Of kopieer de tekst en plak die hieronder.",
  },
  onleesbaar: {
    titel: "We konden dit bestand niet lezen",
    uitleg: "Kopieer de tekst van het recept en plak die hieronder.",
  },
  onbekend: {
    titel: "Dit soort bestand kennen we niet",
    uitleg:
      "Deel een PDF, een Word-bestand (.docx), een foto of een link. Of plak de tekst hieronder.",
  },
  "te-groot": {
    titel: "Dit bestand is te groot",
    uitleg: "Deel een kleiner bestand (tot 15 MB), of kopieer de tekst en plak die hieronder.",
  },
};

export function isDeelMelding(x: unknown): x is DeelMelding {
  return typeof x === "string" && x in DEEL_MELDINGEN;
}
