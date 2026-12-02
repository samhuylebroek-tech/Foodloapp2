/**
 * M4 — Eén ingang voor bestanden: PDF, Word (.docx), oud Word (.doc), tekst, foto.
 * Alles gebeurt op het toestel (of in de deel-route op de server), zonder AI en zonder pakket.
 * De tekst gaat daarna door dezelfde parser als "Tekst plakken" (`leesReceptTekst`).
 */
import { leesDocxTekst, isOudWord, isZip } from "@/lib/capture/docx-tekst";
import { leesPdfTekst } from "@/lib/capture/pdf-tekst";

export type BestandSoort = "pdf" | "docx" | "doc" | "tekst" | "afbeelding" | "onbekend";

/** Grootste bestand dat we op het toestel lezen (een receptbestand is zelden groter dan 2 MB). */
export const MAX_BESTAND_BYTES = 15_000_000;

export type BestandUitkomst =
  | { ok: true; soort: BestandSoort; tekst: string }
  | {
      ok: false;
      soort: BestandSoort;
      /** Waar de gebruiker best verder gaat. */
      naar: "foto" | "tekst" | "zelf";
      titel: string;
      uitleg: string;
    };

export function soortVanBestand(naam: string, type: string, begin?: Uint8Array): BestandSoort {
  const ext = /\.([a-z0-9]+)$/i.exec(naam)?.[1]?.toLowerCase() ?? "";
  if (begin && begin.length >= 8) {
    if (String.fromCharCode(...begin.subarray(0, 5)) === "%PDF-") return "pdf";
    if (isOudWord(begin)) return "doc";
    if (isZip(begin) && (ext === "docx" || /wordprocessingml/.test(type))) return "docx";
  }
  if (type === "application/pdf" || ext === "pdf") return "pdf";
  if (/wordprocessingml/.test(type) || ext === "docx") return "docx";
  if (type === "application/msword" || ext === "doc") return "doc";
  if (type.startsWith("image/") || /^(jpe?g|png|heic|heif|webp|gif)$/.test(ext))
    return "afbeelding";
  if (type.startsWith("text/") || /^(txt|md|rtf)$/.test(ext)) return "tekst";
  return "onbekend";
}

const SCAN: Omit<Extract<BestandUitkomst, { ok: false }>, "soort" | "ok"> = {
  naar: "foto",
  titel: "Deze PDF is een scan of foto",
  uitleg:
    "Er staat geen leesbare tekst in, alleen een afbeelding. Neem een foto of screenshot van de bladzijde en kies “Foto van recept”: dan leest de slimme hulp de tekst (kost credits).",
};

const OUD_WORD: Omit<Extract<BestandUitkomst, { ok: false }>, "soort" | "ok"> = {
  naar: "tekst",
  titel: "Dit is een oud Word-bestand (.doc)",
  uitleg:
    "Dat formaat kunnen we niet lezen. Open het in Word en kies “Opslaan als” → .docx of PDF, en kies het daarna opnieuw. Of kopieer de tekst en plak die.",
};

/** Bytes lezen en omzetten naar tekst; nooit een uitzondering naar het scherm. */
export async function leesBestandBytes(
  naam: string,
  type: string,
  bytes: Uint8Array,
): Promise<BestandUitkomst> {
  const soort = soortVanBestand(naam, type, bytes.subarray(0, 16));
  if (bytes.length > MAX_BESTAND_BYTES) {
    return {
      ok: false,
      soort,
      naar: "tekst",
      titel: "Dit bestand is te groot",
      uitleg:
        "Kies een kleiner bestand (tot 15 MB), of kopieer de tekst van het recept en plak die.",
    };
  }
  if (soort === "pdf") {
    const r = await leesPdfTekst(bytes);
    if (r.ok) return { ok: true, soort, tekst: r.tekst };
    if (r.reden === "geen-tekst") return { ok: false, soort, ...SCAN };
    if (r.reden === "versleuteld") {
      return {
        ok: false,
        soort,
        naar: "tekst",
        titel: "Deze PDF is beveiligd",
        uitleg:
          "We kunnen een beveiligde PDF niet openen. Open hem zelf, kopieer de tekst van het recept en plak die bij “Tekst plakken”.",
      };
    }
    return {
      ok: false,
      soort,
      naar: "tekst",
      titel: "We konden deze PDF niet lezen",
      uitleg:
        r.reden === "uitpakken-niet-beschikbaar"
          ? "Je browser kan dit bestand niet openen. Werk je browser bij, of kopieer de tekst en plak die."
          : "Het bestand is misschien beschadigd. Kopieer de tekst van het recept en plak die, of maak er een foto van.",
    };
  }
  if (soort === "docx") {
    const r = await leesDocxTekst(bytes);
    if (r.ok) return { ok: true, soort, tekst: r.tekst };
    if (r.reden === "oud-word") return { ok: false, soort: "doc", ...OUD_WORD };
    return {
      ok: false,
      soort,
      naar: "tekst",
      titel: "We konden dit Word-bestand niet lezen",
      uitleg:
        r.reden === "geen-tekst"
          ? "Er staat geen tekst in dit document. Staat het recept er als foto in? Kies dan “Foto van recept”."
          : "Kopieer de tekst van het recept in Word en plak die bij “Tekst plakken”.",
    };
  }
  if (soort === "doc") return { ok: false, soort, ...OUD_WORD };
  if (soort === "tekst") {
    const tekst = new TextDecoder().decode(bytes).replace(/\r\n?/g, "\n").trim();
    if (tekst.length < 5) {
      return {
        ok: false,
        soort,
        naar: "zelf",
        titel: "Dit bestand is leeg",
        uitleg: "Er staat geen tekst in.",
      };
    }
    return { ok: true, soort, tekst };
  }
  if (soort === "afbeelding") {
    return {
      ok: false,
      soort,
      naar: "foto",
      titel: "Dit is een foto",
      uitleg: "Foto's lezen we via “Foto van recept”. We hebben die keuze voor je geopend.",
    };
  }
  return {
    ok: false,
    soort,
    naar: "tekst",
    titel: "Dit soort bestand kennen we niet",
    uitleg:
      "Kies een PDF, een Word-bestand (.docx) of een tekstbestand. Of kopieer de tekst en plak die.",
  };
}

/** Voor het scherm: een gekozen bestand lezen. */
export async function leesBestand(bestand: File): Promise<BestandUitkomst> {
  const bytes = new Uint8Array(await bestand.arrayBuffer());
  return leesBestandBytes(bestand.name, bestand.type, bytes);
}

/** Bronvermelding die bij het recept bewaard wordt (in de omschrijving, zichtbaar en eerlijk). */
export function bronVermelding(
  soort: "bestand" | "dictee" | "foto-toestel",
  naam?: string,
): string {
  if (soort === "dictee") return "Bron: ingesproken (gedicteerd).";
  if (soort === "foto-toestel")
    return `Bron: foto${naam ? ` ${naam}` : ""}, gelezen op je toestel.`;
  return `Bron: bestand “${(naam ?? "onbekend").slice(0, 80)}”.`;
}
