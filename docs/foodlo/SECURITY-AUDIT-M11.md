# Security-audit M11 — beveiligingsverharding (21 december 2026)

Branch `claude/sleepy-euler-eghoc3`, vanaf `b0f3fc0`. Vervolg op `SECURITY-AUDIT-M10.md` (die blijft geldig voor
wat hier niet herhaald wordt: autorisatie van 145 serverfuncties, beheerpoort, RLS-tests, AVG-export/-verwijdering).

**Eerlijk vooraf.** "Onkraakbaar" bestaat niet. Wat hieronder staat, is getest op: unit-tests (vitest), de
ontwikkelserver met de nep-Supabase (Playwright, 5 schermformaten), PGlite (PostgreSQL in WebAssembly) en een lokale
productiebuild. **Niet** op de live app, de live databank of de live instellingen van Supabase, Cloudflare of
Lovable: die heeft Claude bewust niet gezien. Instellingen die alleen de eigenaar kan zetten, staan in
`BEVEILIGING-INSTELLINGEN-EIGENAAR.md` (stap voor stap). De twee databankvoorstellen (0037, 0038) zijn **niet**
uitgevoerd, ook niet op staging.

Statussen: **A** afgewerkt en bewezen (met test) · **B** gebouwd, onvoldoende getest · **H** wacht op de eigenaar ·
**G** extern geblokkeerd.

Nieuwe tests in deze ronde: `tests/security/security-m11.test.ts` (26), `ssrf-m11.test.ts` (66),
`invoer-m11.test.ts` (36), `rem-m11.test.ts` (6), `fouten-m11.test.ts` (37) — samen 171 groen; `tests/e2e/beveiliging-m11.spec.ts` (6) en `beveiliging-m11-scanner.spec.ts` (1); een
CSP-bewaker in `tests/e2e/helpers.ts` die **elke** E2E-test laat falen bij een CSP- of Permissions-Policy-schending;
PGlite `tests/rls/rem-0037.mjs` (17/17) en `tests/rls/orakels-0038.mjs` (47/47).

## Samenvatting per domein

| # | Domein | Bevinding (vóór M11) | Wat er nu is | Bewijs | Restrisico | Status |
|---|---|---|---|---|---|---|
| 1 | HTTP-beveiligingsheaders | Geen CSP, geen HSTS, geen nosniff/clickjacking-bescherming (BUG-285) | Elke respons (HTML, API, 404, statisch) krijgt: CSP met **nonce per verzoek** en `'strict-dynamic'` (geen `unsafe-inline`/`unsafe-eval` voor scripts, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`), HSTS 2 jaar + preload (alleen op https), `nosniff`, `Referrer-Policy strict-origin-when-cross-origin`, `Permissions-Policy` (camera/micro alleen zelf, de rest uit), COOP `same-origin`, CORP `same-site`, `X-Frame-Options DENY`, `X-Permitted-Cross-Domain-Policies none`; `x-powered-by`/`server` weg. Statische bestanden via `public/_headers` (gegenereerd uit dezelfde code, test bewaakt gelijkheid). `/beheer`, `/partner`, `/instellingen`, `/api`: `X-Robots-Tag: noindex` | `security-m11.test` §1–2, §4; E2E `beveiliging-m11` (headers + nonce op elk script, verschillend per verzoek), CSP-bewaker in **alle** E2E-tests (scanner met nepcamera, kookstand, service worker, Supabase-verkeer) | `style-src 'unsafe-inline'` blijft (React-`style`-attributen, Tailwind); `img-src https:` blijft (oude externe receptfoto's). Of Lovable-hosting `public/_headers` toepast, is niet gezien (de SSR-antwoorden krijgen de headers wél uit `src/server.ts`) | A (lokaal) / H (live nakijken) |
| 2 | CSRF / herkomst | Serverfuncties: standaard-CSRF van TanStack; API-routes (`/api/delen`) zonder controle (BUG-286) | Eén regel (`herkomst.ts`) voor serverfuncties én muterende API-routes: alleen eigen origin, `Sec-Fetch-Site: same-origin`, of de Capacitor-app (`capacitor://localhost`, `https://localhost`, `ionic://localhost`). Zonder herkomstkoppen: geweigerd. Cron blijft op geheim (geen browser). Deel-doel (`/api/delen`) aanvaardt ook "none" (de deelknop van het toestel) | `security-m11.test` §3; E2E: opgenomen echte serverfunctie herhaald met vreemde origin, `same-site` en zonder koppen → 403; eigen origin en Capacitor → door; `/api/delen` cross-site 403 | Supabase-Auth zelf (aanmelden, herstel) loopt rechtstreeks browser → Supabase: daar geldt de CSRF-bescherming van Supabase | A |
| 3 | SSRF (recept-import, foto's, zoekbronnen) | Hostcontrole alleen op de tekst van de link: een eigen domeinnaam die naar een intern IP wijst (DNS-rebinding), IPv4-in-IPv6-vormen en NAT64 gingen door; elk inhoudstype werd ingelezen (BUG-287/288) | Vóór **elke** sprong (ook na een omleiding): DNS-opzoeking en weigeren van loopback, privé, link-local, metadata (169.254.169.254), CGNAT, multicast, gereserveerd, IPv6 ULA/link-local/site-local, `::ffff:`/`::`-ingebed, NAT64, 6to4, Teredo, documentatiebereiken; alleen http(s), alleen poort 80/443, geen gebruikersnaam/wachtwoord in de link, max. 5 omleidingen, time-out ook op DNS, max. grootte, alleen HTML/JSON/tekst als pagina en alleen echte afbeeldingen als foto | `ssrf-m11.test` met een **echte lokale server** (omleiding naar metadata, decimaal/octaal/hex-IP, IPv6-gemapt, NAT64, `file:`, poort, lus, te groot, te traag, trage DNS, verkeerd type) | Tijd tussen DNS-controle en verbinding (TOCTOU): een aanvaller met eigen DNS kan in theorie wisselen. Op Cloudflare Workers kan `fetch` geen intern netwerk bereiken (extra laag); op een andere host niet gegarandeerd | A (code) / B (TOCTOU) |
| 4 | XSS en injectie | Links uit gebruikersinvoer (bron-URL, makerlinks, webwinkel, video) gingen ongefilterd in `href` (BUG-289); inline `onclick`/`<script>` in offline- en foutpagina (BUG-295) | `veiligeExterneLink`/`veiligeHref`: alleen http(s) (mailto/tel waar gevraagd), geen `javascript:`, `data:`, `vbscript:`, `blob:`, `file:`, `//host`, `/\host`, geen gebruikersnaam/wachtwoord in de URL, onzichtbare tekens weg; een broncodescan faalt bij elke nieuwe dynamische `href` zonder deze functie. Geen `dangerouslySetInnerHTML` met gebruikersinvoer (bestaande scan); geen inline scripts meer in `public/*.html` (test) | `invoer-m11.test`, `security-m11.test` §4 | React 19 blokkeert `javascript:` zelf al; CSP is de tweede laag. Markdown wordt niet als HTML gerenderd | A |
| 5 | Open redirects | Melding-links en native deep links (`navigate({ href })`) konden naar een vreemde site sturen (BUG-290) | `veiligInternPad`: alleen eigen paden (`/…`, nooit `//` of `/\`), anders `/`; aanmelden/wachtwoordherstel sturen alleen naar het eigen app-adres | `invoer-m11.test` (tabel met 20+ aanvalspaden, bronscan) | De lijst toegestane terugkeer-URL's in Supabase-Auth moet exact zijn (instelling eigenaar) | A / H |
| 6 | Uploads | Type werd geloofd van de browser (`file.type`): SVG/HTML konden in de opslag (BUG-291); foto's kleiner dan de maximummaat werden niet herschreven, dus **EXIF met GPS bleef** (BUG-292) | Inhoud bepaalt het type (magic bytes: JPEG, PNG, WebP, GIF, AVIF, HEIC); SVG/XML/HTML geweigerd; max. 20 MB; elke foto wordt opnieuw getekend (canvas) → EXIF/GPS altijd weg; makers- en communityfoto's alleen jpg/png/webp; door de server opgehaalde foto's krijgen het gedetecteerde type | `invoer-m11.test` (magic bytes, bronscans op photos/maker/community/ai) | Herschrijven gebeurt in de browser: wie de API rechtstreeks aanspreekt, omzeilt het. Daarom ook de bucket-instelling "toegestane MIME-types" (eigenaar) | A (app) / H (bucket) |
| 7 | Rate limiting | Rem in het geheugen per serverinstantie: op Cloudflare vermenigvuldigbaar (BUG-293) | `GedeeldVenster`: telt in de databank (voorstel **0037**: tabel `rem_tellers` + `rem_neem`, alleen service_role, sleutels als HMAC-SHA-256 met servergeheim) en valt terug op het geheugen als 0037 er niet is. Nieuw begrensd: link inlezen 60/u, foto ophalen 120/u, uitnodigen 30/u per gebruiker; vertalen en assistent nu gedeeld. Zoeken naar gebruikers 30/u (in 0038) | `rem-m11.test`, PGlite `rem-0037.mjs` 17/17, nep-databank volgt de functie | Aanmelden, registreren en wachtwoordherstel gaan rechtstreeks naar Supabase-Auth: hun rem = Supabase-instellingen (+ CAPTCHA, vraagt nog code). Cloudflare-WAF-regels = eigenaar | B (0037 niet uitgevoerd) / H |
| 8 | Orakelfuncties (BUG-266) | Buitenstaander met twee uuid's leert gezinsrelaties; `zoek_gebruiker` somt iedereen op 2 letters op | Voorstel **0038**: originele hulpfuncties naar schema `foodlo_intern` (policies verwijzen via OID → ongewijzigd gedrag), in `public` dunne omhullingen die alleen antwoorden over jezelf, aan beheerders of aan de server; `zoek_gebruiker` alleen volledig e-mailadres of exacte @naam, max. 1 resultaat, 30/u | PGlite `orakels-0038.mjs` 47/47: lek vóór aangetoond, dicht na; zichtbaarheid van 8 rollen in 20 tabellen identiek; definities exact terug; heen+terug+heen. `migratie-repetitie.mjs` alle bundels incl. 0001–0038 exit 0 (RLS-suites op de eindstand groen). Nep-databank volgt (E2E) | **Beslissing:** zoeken op een deel van de naam verdwijnt (de app zegt dan "probeer het volledige e-mailadres of @naam"). `foodlo_intern` mag nooit bij "Exposed schemas" | H |
| 9 | Afhankelijkheden | — | Alleen gerapporteerd (geen pakketwijziging toegestaan). `bun audit --prod` (npm audit kan niet: geen package-lock): **1 kritiek, 5 hoog, 1 middel** — zie BUG-297 | `bun audit --prod` (zie onder) | zod 3.25.76 (geheugen-DoS bij grote begrensde lijsten) draait in serverfuncties; vite 8.1.6 kritiek alleen als de ontwikkelserver aan het netwerk hangt | H |
| 10 | Foutmeldingen en logs | Ruwe databankfouten (tabel-, kolom-, policy-, constraintnamen, "permission denied for function …") gingen via `throw new Error(error.message)` naar de browser (BUG-294) | Afschermmiddleware rond **elke** serverfunctie: eigen Nederlandse boodschappen gaan door; databank-, netwerk-, programmeer- en Zod-fouten worden "Er ging iets mis … (foutcode F-xxxxxxxxxxxx)"; dezelfde code in het serverlog. Foutpagina (SSR) toont alleen een fout-id; nooit een stack | `fouten-m11.test` (37, o.a. scan: geen enkele eigen tekst wordt per ongeluk afgeschermd); E2E: tabel ontbreekt → browser ziet foutcode, geen tabelnaam of "schema cache" | Herkenning gebeurt op patronen: een nieuwe Engelstalige interne tekst die geen patroon raakt, gaat door. Eén bekende plek: `mail <status> <tekst>` in de mailserver (interne serverfout, niet naar de browser zolang ze binnen een eigen boodschap blijft) | A |
| 11 | Sessies en aanmelden | — | Nagekeken: sessie in `localStorage` (standaard Supabase; CSP verkleint XSS-risico); "overal afmelden" bestaat (`signOut({scope:"others"})` + lijst aanmeldingen); sessiebewaker; 2FA voor beheer met aal2-controle op de server, **sinds 21 dec 2026 afgedwongen** (`MFA_AFDWINGEN = true`, akkoord eigenaar; geldt voor beheerders met `mfa_required`, zodat niemand buitengesloten wordt vóór de factor is ingesteld); wachtwoord min. 6 tekens (= huidige Supabase-instelling) | `admin-mfa-server.test`, `admin-rechten.test` (standaard aan; geen omgevingswaarde maakt het losser), E2E `directe-api` (aal1 krijgt geen cijfers), `wachtwoord`, `sessies` | **2FA voor iedereen niet aangeboden**: zonder databankregel die `aal2` eist, zou een tweede stap alleen in de app gelden (wie het wachtwoord heeft, spreekt de API toch aan) — schijnveiligheid. Minimumlengte 8 en "gelekte wachtwoorden weigeren" = Supabase-instelling; daarna `MIN_WACHTWOORD` in de app op 8 | H |
| 12 | security.txt, robots | Geen meldpunt; `/beheer` niet uitgesloten (BUG-296) | `/.well-known/security.txt` (contact **placeholder** `security@foodloapp.com`, Expires 2027-12-01), `robots.txt` sluit beheer, partner, instellingen, API, uitnodigingen en wachtwoordherstel uit; `X-Robots-Tag` op die paden | `security-m11.test` §4, E2E headers op security.txt | Contactadres moet echt bestaan (eigenaar); robots is geen beveiliging, alleen netheid | A / H |

## Beslissingen van de eigenaar op 21 december 2026 (verwerkt)
- **Gezin: enkel de beheerder nodigt uit.** Voorstel 0032 (`nodig_gezinslid` weigert gewone leden, kijkers en
  buitenstaanders; buitenstaanders krijgen "geen lid van dit gezin", zodat ze niet leren wie beheerder is), de
  serverfunctie `nodigUitGezin` controleert het nu al (ook vóór 0032 live staat), `/gezin` toont gewone leden alleen
  "Alleen de beheerder van het gezin kan iemand uitnodigen." Tests: `gezin-uitnodigen-0032.mjs` 141/141,
  `scenario-05-gezin.spec`. Restrisico: de bestaande uitnodigingslink (token) van het gezin blijft werken voor wie
  hem heeft; gewone leden zien hem niet meer in de app, maar kunnen hem via de API mogelijk nog lezen (leden lezen de rij in `groups`; kolomrechten niet apart nagekeken).
- **2FA verplicht voor beheer: direct** — zie domein 11.
- **0001–0038 op een aparte testomgeving met back-up**: toegestaan; Claude heeft geen toegang tot een staging-project,
  dus nog niet uitgevoerd (stappen: `docs/foodloapp-v2/migratie-voorstel/VOLGORDE.md`).

## Afhankelijkheden (werkpunt 9) — rapport, geen wijziging
Commando: `bun audit --prod` (21 dec 2026; `npm audit --omit=dev` weigert zonder package-lock: `ENOLOCK`).

| Pakket (versie in bun.lock) | Ernst | Probleem | Waar het draait | Advies (beslissing eigenaar) |
|---|---|---|---|---|
| vite 8.1.6 | kritiek | Ontwikkelserver aan het netwerk → code uitvoeren (GHSA-p4f5-76q4-ffq7) | Alleen ontwikkelen/demo (luistert op 127.0.0.1) | Bijwerken naar ≥ 8.1.7; nooit `vite --host` op een open netwerk |
| zod 3.25.76 (+ 4.6.7 indirect) | hoog | Geheugen uitputten met overgrote begrensde lijsten (GHSA-mrhx-c7xc-m3w5) | **Server**: invoercontrole van serverfuncties | Hoogste prioriteit: naar zod ≥ 4.6.6 (`ZOD4-MIGRATIE.md` bestaat al) of tussentijds: Cloudflare-limiet op de grootte van verzoeken |
| js-yaml 4.3.0 | hoog (2×) | CPU-verbruik bij `!!omap` / merge-keys | Bouwgereedschap | Bijwerken bij de volgende onderhoudsronde |
| nanoid 3.3.16 | hoog | Oneindige lus bij lengte 0 | Indirect (postcss) | Bijwerken |
| source-map-js 1.2.1 | hoog | Event-loop-DoS met kwaadaardige sourcemap | Bouwgereedschap | Bijwerken |
| semver 6.3.1 | middel | ReDoS in bereik-ontleding | Bouwgereedschap | Bijwerken |

## Wat de eigenaar moet doen of beslissen (samengevat)
1. **Instellingen** zetten volgens `BEVEILIGING-INSTELLINGEN-EIGENAAR.md` (Supabase-Auth, opslag, API-schema's,
   Cloudflare, hosting-headers nakijken, security.txt-contact).
2. **Voorstel 0037** (gedeelde rem) en **0038** (orakels dicht) eerst op staging, dan productie — akkoord nodig. Bij
   0038 bewust kiezen: zoeken op naam verdwijnt.
3. **Afhankelijkheden** bijwerken (vite, zod eerst) — mag Claude pas na akkoord (pakketwijziging).
4. **2FA voor beheer** staat aan in de code (21 dec 2026): zet `mfa_required` voor jezelf aan na het koppelen
   van je authenticator (`2FA-STAPPENPLAN-EIGENAAR.md`). **2FA voor iedereen**: wil je dat? Dan eerst een voorstel met databankregels die `aal2` eisen voor wie 2FA aanzette.
5. **CAPTCHA** (Turnstile) bij aanmelden/registreren: vraagt een Cloudflare-sleutel én een kleine codewijziging (+
   CSP-uitzondering). Niet aanzetten in Supabase vóór de code er is, anders kan niemand nog aanmelden.
6. Externe **penetratietest** vóór publieke lancering (G).

## Niet getest (eerlijk)
Live databank en live instellingen; echte Cloudflare-/Lovable-headers op het echte domein; echte Supabase-Auth-rem;
DoS/belastingtest; penetratietest door een derde; echte toestellen (iOS/Android, Capacitor); de echte AI- en
mailproviders.
