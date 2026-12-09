/**
 * M9 E-01 — sociale links op een makerprofiel. Zelfde regels als de databank (voorstel 0031,
 * `geldige_sociale_links`): hoogstens 5, alleen https, hoogstens 200 tekens, een echte domeinnaam
 * (geen IP-adres, geen localhost), geen gebruikersnaam of wachtwoord in de link, geen spaties of
 * tekens die HTML kunnen breken. Op het scherm altijd met rel="noopener nofollow" (zie
 * `LINK_REL`): een makerlink krijgt geen zoekmachinewaarde van Foodlo en kan de app niet bedienen.
 */

export type SocialeLink = { platform: string; url: string };

export const MAX_LINKS = 5;
export const MAX_LINK_LENGTE = 200;
export const LINK_REL = "noopener nofollow";

/** Bekende diensten: herkend aan het domein, alleen voor een duidelijke naam bij de link. */
const DIENSTEN: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)facebook\.com$/, "Facebook"],
  [/(^|\.)pinterest\.[a-z.]+$/, "Pinterest"],
  [/(^|\.)(x\.com|twitter\.com)$/, "X"],
  [/(^|\.)threads\.net$/, "Threads"],
  [/(^|\.)linkedin\.com$/, "LinkedIn"],
];

const DOMEIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const ONVEILIG = /[\s<>"'`\\]/;

export function platformVan(host: string): string {
  const h = host.toLowerCase();
  return DIENSTEN.find(([r]) => r.test(h))?.[1] ?? "Website";
}

/**
 * Controleert één link. Zonder "https://" vooraan wordt dat ervoor gezet (mensen typen vaak
 * "instagram.com/naam"); "http://" en andere schema's worden geweigerd.
 */
export function valideerLink(invoer: string): { link: SocialeLink } | { fout: string } {
  let t = invoer.trim();
  if (!t) return { fout: "Vul een link in." };
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = `https://${t}`;
  if (!/^https:\/\//i.test(t))
    return { fout: "Alleen beveiligde links (die beginnen met https://) kunnen." };
  if (t.length > MAX_LINK_LENGTE) return { fout: "Deze link is te lang (hoogstens 200 tekens)." };
  if (ONVEILIG.test(t)) return { fout: "Deze link bevat tekens die niet kunnen (zoals spaties)." };
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return { fout: "Dit lijkt geen geldige link." };
  }
  if (u.username || u.password) return { fout: "Een link met een wachtwoord kan niet." };
  if (u.port) return { fout: "Gebruik de gewone link, zonder poortnummer." };
  const host = u.hostname.toLowerCase();
  if (!DOMEIN.test(host) || /^[0-9.]+$/.test(host) || host.endsWith(".local"))
    return { fout: "Gebruik een gewone websitenaam (bijvoorbeeld instagram.com/jouwnaam)." };
  // Opgeschoond: kleine letters in de domeinnaam, geen fragment (#…).
  const url = `https://${host}${u.pathname === "/" && !u.search ? "" : u.pathname}${u.search}`;
  if (url.length > MAX_LINK_LENGTE) return { fout: "Deze link is te lang (hoogstens 200 tekens)." };
  return { link: { platform: platformVan(host), url } };
}

/** Wat uit de databank komt: alleen geldige links tonen, hoogstens 5, geen dubbels. */
export function leesLinks(waarde: unknown): SocialeLink[] {
  if (!Array.isArray(waarde)) return [];
  const uit: SocialeLink[] = [];
  for (const x of waarde) {
    const url = (x as { url?: unknown })?.url;
    if (typeof url !== "string" || !/^https:\/\//i.test(url)) continue;
    const r = valideerLink(url);
    if ("link" in r && !uit.some((l) => l.url === r.link.url)) uit.push(r.link);
    if (uit.length >= MAX_LINKS) break;
  }
  return uit;
}

/** Het zichtbare stuk van een link: "instagram.com/chef.m" (zonder https://). */
export function toonLink(url: string): string {
  return url.replace(/^https:\/\/(www\.)?/i, "").replace(/\/$/, "");
}

/** Lege velden weg; elke ingevulde link gecontroleerd. */
export function controleerLinks(waarden: string[]): {
  links: SocialeLink[];
  fouten: (string | null)[];
} {
  const links: SocialeLink[] = [];
  const fouten = waarden.map((w) => {
    if (!w.trim()) return null;
    const r = valideerLink(w);
    if ("fout" in r) return r.fout;
    if (!links.some((l) => l.url === r.link.url)) links.push(r.link);
    return null;
  });
  return { links: links.slice(0, MAX_LINKS), fouten };
}
