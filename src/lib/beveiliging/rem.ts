/**
 * M11 — Gedeelde rem (rate limiting) over alle serverinstanties heen.
 *
 * De bestaande rem (`Venster` in kostrem.ts) telt per serverinstantie in het geheugen: op
 * Cloudflare draaien er veel instanties tegelijk, dus een aanvaller kan die grens
 * vermenigvuldigen. Deze rem telt in de databank (voorstel 0037_rem: tabel `rem_tellers` +
 * functie `rem_neem`, alleen voor de server) en valt terug op de geheugenrem als die functie er
 * (nog) niet is of de databank hapert. Zo werkt alles vandaag al, en strenger zodra 0037 staat.
 *
 * Privacy: de sleutel (IP-adres, gebruikers-id) wordt eerst gehasht (HMAC-SHA-256 met een
 * servergeheim); de databank ziet nooit een IP-adres en kan het ook niet terugrekenen.
 */
import { Venster } from "@/lib/kostrem";

export type RemBron = "databank" | "geheugen";

/** De databankkant, los te vervangen in tests. Null = databank niet beschikbaar. */
export type RemDatabank = (
  sleutel: string,
  max: number,
  vensterSec: number,
) => Promise<boolean | null>;

let ontbreektTot = 0;

/** Standaard: rpc `rem_neem` met de service-rol. Null als de functie ontbreekt of faalt. */
export const standaardRemDatabank: RemDatabank = async (sleutel, max, vensterSec) => {
  if (Date.now() < ontbreektTot) return null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (
      supabaseAdmin as unknown as {
        rpc: (
          f: string,
          a: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
      }
    ).rpc("rem_neem", { p_sleutel: sleutel, p_max: max, p_venster_sec: vensterSec });
    if (error) {
      // Functie bestaat niet (voorstel 0037 niet uitgevoerd): 5 minuten niet opnieuw proberen.
      if (
        error.code === "PGRST202" ||
        error.code === "42883" ||
        /rem_neem/.test(error.message ?? "")
      ) {
        ontbreektTot = Date.now() + 5 * 60_000;
      }
      return null;
    }
    // Alleen een echt ja/nee telt; al de rest (bv. een nabootsing zonder deze functie) = onbekend.
    return typeof data === "boolean" ? data : null;
  } catch {
    return null;
  }
};

/** Geheim voor de HMAC: eigen geheim, anders de service-sleutel (die de server toch al heeft). */
function remGeheim(): string {
  if (typeof process === "undefined") return "";
  return process.env["FOODLO_REM_GEHEIM"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
}

/**
 * HMAC-SHA-256 van de sleutel met een servergeheim, hex (WebCrypto: Node en Cloudflare).
 * Een gewone hash van een IPv4-adres is in minuten terug te rekenen; zonder het geheim niet.
 * Zonder geheim (alleen lokaal/tests) valt hij terug op SHA-256.
 */
export async function hashSleutel(tekst: string, geheim: string = remGeheim()): Promise<string> {
  const bytes = new TextEncoder().encode(tekst);
  let digest: ArrayBuffer;
  if (geheim) {
    const sleutel = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(geheim),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    digest = await crypto.subtle.sign("HMAC", sleutel, bytes);
  } else {
    digest = await crypto.subtle.digest("SHA-256", bytes);
  }
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Een venster dat eerst in de databank telt en anders in het geheugen.
 * `soort` maakt de tellers per gebruik apart (bv. "vertaal-ip", "uitnodigen").
 */
export class GedeeldVenster {
  private readonly geheugen: Venster;
  constructor(
    private readonly soort: string,
    private readonly max: number,
    private readonly ms: number,
    private readonly databank: RemDatabank = standaardRemDatabank,
    nu: () => number = Date.now,
  ) {
    this.geheugen = new Venster(max, ms, nu);
  }

  /** Mag dit nog? Telt meteen mee. Geeft ook terug waar er geteld werd. */
  async neemMetBron(sleutel: string): Promise<{ toegestaan: boolean; bron: RemBron }> {
    const gehasht = `${this.soort}:${await hashSleutel(sleutel)}`;
    const uitDb = await this.databank(gehasht, this.max, Math.max(1, Math.round(this.ms / 1000)));
    if (uitDb !== null) {
      // Ook in het geheugen bijhouden: valt de databank later weg, dan blijft de rem gelden.
      this.geheugen.neem(gehasht);
      return { toegestaan: uitDb, bron: "databank" };
    }
    return { toegestaan: this.geheugen.neem(gehasht), bron: "geheugen" };
  }

  async neem(sleutel: string): Promise<boolean> {
    return (await this.neemMetBron(sleutel)).toegestaan;
  }
}

/** Alleen voor tests: de "functie ontbreekt"-pauze wissen. */
export function _resetRemVoorTests() {
  ontbreektTot = 0;
}
