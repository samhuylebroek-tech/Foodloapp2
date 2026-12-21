/**
 * M11 — Herkomstcontrole (CSRF) voor muterende verzoeken.
 *
 * Een browser stuurt bij elk verzoek `Sec-Fetch-Site` (moderne browsers) of minstens `Origin`
 * (POST/PUT/PATCH/DELETE). Een andere website kan die niet vervalsen. Zo weigeren we verzoeken
 * die een vreemde site via de browser van een aangemelde gebruiker probeert te sturen.
 *
 * - Serverfuncties: alleen dezelfde origin, of een uitdrukkelijk toegestane app-origin
 *   (Capacitor: capacitor://localhost, https://localhost). Zonder enige herkomstkop: weigeren
 *   (zelfde gedrag als TanStack Start standaard).
 * - Deelmenu (`/api/delen`): het besturingssysteem stuurt `Sec-Fetch-Site: none`; dat mag.
 * - Cron (`/api/public/…`) en Lovable-e-mailroutes (`/lovable/…`) controleren zelf een geheim of
 *   een handtekening en vallen buiten deze controle.
 */

export const CAPACITOR_ORIGINS = ["capacitor://localhost", "https://localhost", "http://localhost"];

export const VRIJGESTELDE_PADEN = ["/api/public/", "/lovable/"];

const VEILIGE_METHODEN = new Set(["GET", "HEAD", "OPTIONS"]);

export type HerkomstOpties = {
  /** Extra toegestane origins (naast de eigen origin en Capacitor). */
  extraOrigins?: (string | undefined)[];
  /** Toegestane waarden van Sec-Fetch-Site (standaard alleen same-origin). */
  secFetchSite?: string[];
  /** Wat als er geen enkele herkomstkop is (geen browser): weigeren (standaard) of toestaan. */
  zonderKoppen?: "weigeren" | "toestaan";
};

export type HerkomstOordeel = { ok: true } | { ok: false; reden: string };

function originVan(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    // capacitor://localhost geeft origin "null" in de URL-parser: zelf samenstellen.
    if (u.origin === "null") return `${u.protocol}//${u.host}`;
    return u.origin;
  } catch {
    return null;
  }
}

export function toegestaneOrigins(request: Request, opties: HerkomstOpties = {}): Set<string> {
  const lijst = new Set<string>();
  const eigen = originVan(request.url);
  if (eigen) lijst.add(eigen);
  for (const o of CAPACITOR_ORIGINS) lijst.add(o);
  for (const o of opties.extraOrigins ?? []) {
    const schoon = originVan(o);
    if (schoon) lijst.add(schoon);
  }
  return lijst;
}

/** Beoordeelt of een verzoek van een toegestane herkomst komt. Puur, zonder netwerk. */
export function beoordeelHerkomst(request: Request, opties: HerkomstOpties = {}): HerkomstOordeel {
  const toegestaan = toegestaneOrigins(request, opties);
  const origin = request.headers.get("origin");
  // Een uitdrukkelijk toegestane origin (eigen site of de app) wint altijd.
  if (origin && origin !== "null" && toegestaan.has(origin)) return { ok: true };

  const site = request.headers.get("sec-fetch-site");
  if (site !== null) {
    const goed = opties.secFetchSite ?? ["same-origin"];
    if (goed.includes(site.toLowerCase())) {
      // Sec-Fetch-Site is goed, maar een meegestuurde vreemde Origin blijft verdacht.
      if (origin && origin !== "null" && !toegestaan.has(origin)) {
        return { ok: false, reden: "origin-onbekend" };
      }
      return { ok: true };
    }
    return { ok: false, reden: `sec-fetch-site-${site.toLowerCase()}` };
  }

  if (origin) {
    return toegestaan.has(origin) ? { ok: true } : { ok: false, reden: "origin-onbekend" };
  }

  const referer = originVan(request.headers.get("referer"));
  if (referer) {
    return toegestaan.has(referer) ? { ok: true } : { ok: false, reden: "referer-onbekend" };
  }

  return (opties.zonderKoppen ?? "weigeren") === "toestaan"
    ? { ok: true }
    : { ok: false, reden: "geen-herkomst" };
}

/** Moet dit verzoek (geen serverfunctie) een herkomstcontrole krijgen? */
export function vraagtHerkomstControle(request: Request): boolean {
  if (VEILIGE_METHODEN.has(request.method.toUpperCase())) return false;
  let pad: string;
  try {
    pad = new URL(request.url).pathname;
  } catch {
    return true;
  }
  return !VRIJGESTELDE_PADEN.some((p) => pad.startsWith(p));
}

/** Regels per pad voor niet-serverfunctie-verzoeken. */
export function optiesVoorPad(pad: string, basis: HerkomstOpties = {}): HerkomstOpties {
  // Deelmenu van het besturingssysteem: Sec-Fetch-Site "none" (door de gebruiker gestart).
  if (pad === "/api/delen") {
    return { ...basis, secFetchSite: ["same-origin", "none"], zonderKoppen: "toestaan" };
  }
  return basis;
}

export function geweigerdAntwoord(): Response {
  return new Response("Dit verzoek komt niet van Foodlo en is geweigerd.", {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
