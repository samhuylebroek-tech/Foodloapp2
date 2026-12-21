/**
 * M10-E (DEEL 11) — Haalt gevoelige stukken uit een fouttekst vóór die in een log of in
 * `app_errors` belandt: tokens (JWT, Bearer), sleutels, e-mailadressen en geheime URL-parameters.
 * Een foutmelding of stack kan zulke stukken bevatten (bv. een mislukte fetch met de URL erin, of
 * een melding "ongeldig e-mailadres x@y"). Liever te veel weg dan een token in een log.
 */
const VERVANG: [RegExp, string][] = [
  // JWT (header.payload.handtekening)
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, "[token]"],
  // Authorization: Bearer …
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 [token]"],
  // Bekende sleutelvormen
  [/\b(?:sb_secret|sb_publishable)_[A-Za-z0-9_-]{8,}/g, "[sleutel]"],
  [/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,}/g, "[sleutel]"],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, "[sleutel]"],
  [/\bAIza[0-9A-Za-z_-]{20,}/g, "[sleutel]"],
  [/\b(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{20,}/g, "[sleutel]"],
  // Geheime parameters in een URL of tekst: ?token=…, &apikey=…, #access_token=…
  [
    /\b(access_token|refresh_token|id_token|token|apikey|api_key|key|code|password|wachtwoord|secret|signature|sig)=([^&#\s"'<>]+)/gi,
    "$1=[weg]",
  ],
  // E-mailadressen
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[e-mail]"],
];

export function schoonFouttekst(tekst: string | null | undefined): string {
  let s = String(tekst ?? "");
  for (const [re, door] of VERVANG) s = s.replace(re, door);
  return s;
}
