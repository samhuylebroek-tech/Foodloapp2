/**
 * M11 — Links uit gebruikersinvoer of de databank veilig tonen (XSS-verdediging in de diepte).
 *
 * React 19 blokkeert al `javascript:` in href, maar niet `data:`, `vbscript:`, `blob:` of
 * `file:`; en gegevens die buiten de app om in de databank komen (directe API) slaan de
 * invoercontrole over. Daarom bij het tonen nog eens: alleen http(s) naar buiten,
 * eigen paden ("/…", nooit "//…"), en mailto:/tel: waar uitdrukkelijk gevraagd.
 */

// Stuurtekens (U+0000–U+001F, U+007F–U+009F) en onzichtbare tekens. Via de RegExp-constructor,
// zodat er geen letterlijk stuurteken in de broncode staat (eslint no-control-regex).
const ONZICHTBAAR = new RegExp(
  "[" +
    String.fromCharCode(0) +
    "-" +
    String.fromCharCode(0x1f) +
    String.fromCharCode(0x7f) +
    "-" +
    String.fromCharCode(0x9f) +
    "\\u200B-\\u200F\\u2028\\u2029\\uFEFF]",
  "g",
);

export type LinkOpties = {
  /** Ook mailto: en tel: toestaan (contactknoppen). */
  contact?: boolean;
  /** Ook eigen relatieve paden toestaan (standaard ja). */
  eigenPaden?: boolean;
};

/** Geeft de link terug als ze veilig is, anders undefined (dan wordt het gewone tekst). */
export function veiligeHref(ruw: unknown, opties: LinkOpties = {}): string | undefined {
  if (typeof ruw !== "string") return undefined;
  const t = ruw.replace(ONZICHTBAAR, "").trim();
  if (!t || t.length > 2048) return undefined;
  if (t.startsWith("/")) {
    if (opties.eigenPaden === false) return undefined;
    // "//kwaad.example" en "/\kwaad.example" zijn in browsers links naar een andere site.
    if (/^\/[\\/]/.test(t)) return undefined;
    return t;
  }
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return undefined;
  }
  const toegestaan = ["https:", "http:", ...(opties.contact ? ["mailto:", "tel:"] : [])];
  if (!toegestaan.includes(u.protocol)) return undefined;
  if ((u.protocol === "https:" || u.protocol === "http:") && (u.username || u.password))
    return undefined;
  return u.toString();
}

/** Alleen een link naar buiten (http/https), bv. bronlink, makerlink, partnerwebsite. */
export function veiligeExterneLink(ruw: unknown): string | undefined {
  return veiligeHref(ruw, { eigenPaden: false });
}

/**
 * M11 — Open redirects: een doel om naartoe te gaan (na aanmelden, uit een melding, uit een
 * app-link) mag alleen een eigen pad zijn. "//kwaad.example", "/\kwaad.example",
 * "https://…" en "javascript:" worden de terugval (standaard "/").
 */
export function veiligInternPad(ruw: unknown, terugval = "/"): string {
  if (typeof ruw !== "string") return terugval;
  const t = ruw.replace(ONZICHTBAAR, "").trim();
  if (!t.startsWith("/") || /^\/[\\/]/.test(t) || t.length > 2048) return terugval;
  try {
    // Wat de browser ervan maakt, moet op dezelfde (verzonnen) origin blijven.
    const u = new URL(t, "https://foodlo.invalid");
    if (u.origin !== "https://foodlo.invalid") return terugval;
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return terugval;
  }
}
