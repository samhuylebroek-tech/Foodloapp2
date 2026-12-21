/**
 * M11 — HTTP-beveiligingsheaders voor élke respons (SSR-pagina's, serverfuncties, API-routes,
 * foutpagina's). Statische bestanden krijgen dezelfde set via `public/_headers` (Cloudflare);
 * `scripts/maak-headers-bestand.mjs` houdt dat bestand gelijk met deze bron (test bewaakt het).
 *
 * Content-Security-Policy:
 * - scripts: alleen met een nonce per verzoek (TanStack Start geeft die door aan elke
 *   <script> die het zelf schrijft) + 'strict-dynamic', zodat de vertrouwde code haar eigen
 *   stukken (lazy import) mag laden. Geen 'unsafe-inline', geen 'unsafe-eval'.
 *   'self' en https: staan er enkel als terugval voor oude browsers die nonce/strict-dynamic
 *   niet kennen (moderne browsers negeren ze naast 'strict-dynamic').
 * - styles: 'self' + 'unsafe-inline'. Bewuste uitzondering: React-stijlattributen (style={…}),
 *   Radix/Sonner en Vite in ontwikkeling schrijven inline stijlen; die kunnen geen script
 *   uitvoeren. Restrisico (CSS-exfiltratie via selectors) is laag en gedocumenteerd.
 * - img-src: 'self' data: blob: https:. Bewuste uitzondering: bestaande recepten bewaren soms
 *   nog een externe fotolink (RecipeForm valt terug op de weblink als kopiëren mislukt). Een
 *   strengere lijst zou die foto's breken. Afbeeldingen voeren geen code uit.
 * - connect-src: eigen origin + de geconfigureerde Supabase-URL (https + wss voor realtime).
 *   De AI-gateway wordt alleen door de server aangesproken en staat er dus niet in.
 */

export type HeaderOpties = {
  /** Nonce voor dit verzoek (base64). Zonder nonce: geen enkel inline script toegestaan. */
  nonce?: string;
  /** Supabase-URL uit de configuratie (SUPABASE_URL / VITE_SUPABASE_URL). */
  supabaseUrls?: (string | undefined)[];
  /** Ontwikkelserver (Vite): websocket voor HMR toestaan. */
  ontwikkeling?: boolean;
  /** Origin van het verzoek, bv. http://127.0.0.1:4339 (voor HMR-websocket en http/https). */
  origin?: string | undefined;
  /** Pad van het verzoek: privéschermen krijgen X-Robots-Tag noindex. */
  pad?: string | undefined;
  /** Extra toegestane frame-ancestors (bv. de Lovable-editor), standaard geen. */
  frameAncestors?: string[];
};

const LOOPBACK = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;

/** Alleen http(s)-origins zonder pad; al de rest valt weg (geen injectie in de header). */
export function schoneOrigin(ruw: string | undefined): string | null {
  if (!ruw) return null;
  try {
    const u = new URL(ruw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.username || u.password) return null;
    // Een URL-origin bevat nooit spaties, ; of , — dus geen extra CSP-richtlijnen mogelijk.
    return u.origin;
  } catch {
    return null;
  }
}

function websocketVan(origin: string): string {
  return origin.replace(/^http/, "ws");
}

export function bouwCsp(opties: HeaderOpties = {}): string {
  const supabase = [
    ...new Set((opties.supabaseUrls ?? []).map(schoneOrigin).filter(Boolean)),
  ] as string[];
  const connect = ["'self'", ...supabase, ...supabase.map(websocketVan)];
  const eigen = schoneOrigin(opties.origin);
  if (opties.ontwikkeling && eigen) connect.push(websocketVan(eigen));
  const beelden = [
    "'self'",
    "data:",
    "blob:",
    "https:",
    ...supabase.filter((s) => s.startsWith("http:")),
  ];
  const media = ["'self'", "data:", "blob:", ...supabase];
  const scripts = opties.nonce
    ? ["'self'", `'nonce-${opties.nonce}'`, "'strict-dynamic'"]
    : ["'self'"];
  const ancestors = (opties.frameAncestors ?? []).map(schoneOrigin).filter(Boolean) as string[];
  const veiligeVerbinding =
    !eigen || eigen.startsWith("https:") || !LOOPBACK.test(new URL(eigen).hostname);

  const richtlijnen: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", scripts],
    ["script-src-attr", ["'none'"]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", beelden],
    ["font-src", ["'self'", "data:"]],
    ["connect-src", [...new Set(connect)]],
    ["media-src", [...new Set(media)]],
    ["worker-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
    ["frame-src", ["'self'"]],
    ["child-src", ["'self'", "blob:"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ancestors.length ? ancestors : ["'none'"]],
  ];
  const tekst = richtlijnen.map(([naam, waarden]) => `${naam} ${waarden.join(" ")}`);
  // Op http://localhost (ontwikkeling/E2E) zou dit eigen scripts naar https omzetten.
  if (veiligeVerbinding) tekst.push("upgrade-insecure-requests");
  return tekst.join("; ");
}

/** Toestemmingen voor browserfuncties: alleen wat de app echt gebruikt, alleen eigen origin. */
export const PERMISSIONS_POLICY = [
  "camera=(self)", // klantenkaart- en barcodescanner
  "microphone=(self)", // spraak in kookstand en receptinvoer
  "geolocation=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "hid=()",
  "midi=()",
  "magnetometer=()",
  "gyroscope=()",
  "accelerometer=()",
  "display-capture=()",
  "browsing-topics=()",
  "screen-wake-lock=(self)", // scherm aan in kookstand/winkelmodus
  "fullscreen=(self)",
].join(", ");

/** Schermen die nooit in een zoekmachine horen (ook al vragen ze altijd aanmelding). */
export const PRIVE_PADEN = ["/beheer", "/partner", "/instellingen", "/api", "/_serverFn"];

/** Inhoud van `public/_headers` (Cloudflare statische bestanden): zelfde set, zonder nonce. */
export function statischHeadersBestand(): string {
  const regels = Object.entries(basisHeaders({ origin: "https://app.foodloapp.com" }))
    .map(([naam, waarde]) => `  ${naam}: ${waarde}`)
    .join("\n");
  return [
    "# GEGENEREERD door scripts/maak-headers-bestand.mjs uit src/lib/beveiliging/headers.ts.",
    "# Niet met de hand aanpassen: de unit-test controleert dat dit bestand gelijk is aan de bron.",
    "# Geldt voor statische bestanden op Cloudflare; pagina's en API krijgen dezelfde set via src/server.ts.",
    "/*",
    regels,
    "",
  ].join("\n");
}

/** Headers die op elke respons horen (ook JSON, redirects, statische bestanden). */
export function basisHeaders(opties: HeaderOpties = {}): Record<string, string> {
  const eigen = schoneOrigin(opties.origin);
  const https = !eigen || eigen.startsWith("https:");
  const uit: Record<string, string> = {
    "Content-Security-Policy": bouwCsp(opties),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": PERMISSIONS_POLICY,
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-site",
    "X-Frame-Options": "DENY",
    "X-Permitted-Cross-Domain-Policies": "none",
    "Origin-Agent-Cluster": "?1",
  };
  if (
    opties.pad &&
    PRIVE_PADEN.some(
      (p) => opties.pad === p || opties.pad!.startsWith(`${p}/`) || opties.pad!.startsWith(`${p}.`),
    )
  ) {
    uit["X-Robots-Tag"] = "noindex, nofollow";
  }
  if (https) uit["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload";
  if (opties.frameAncestors?.some((a) => schoneOrigin(a))) delete uit["X-Frame-Options"];
  return uit;
}

/** Een nonce van 128 bits, base64 (CSP-geldig). */
export function maakNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/**
 * Zet de beveiligingsheaders op een respons. Maakt een nieuwe Response (headers van
 * fetch-/redirect-responsen zijn soms onveranderlijk); de body blijft een stroom.
 * Bestaande CSP van de respons zelf (bv. een strengere) blijft staan.
 */
export function metBeveiligingsheaders(res: Response, opties: HeaderOpties = {}): Response {
  const headers = new Headers(res.headers);
  for (const [naam, waarde] of Object.entries(basisHeaders(opties))) {
    if (naam === "Content-Security-Policy" && headers.has(naam)) continue;
    headers.set(naam, waarde);
  }
  // Geen serverbanner of framework-versie lekken.
  headers.delete("x-powered-by");
  headers.delete("server");
  // 101 (websocket) en 1xx kunnen niet opnieuw ingepakt worden.
  if (res.status < 200) return res;
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
