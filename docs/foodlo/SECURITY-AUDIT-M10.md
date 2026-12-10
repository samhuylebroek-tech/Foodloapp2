# Security-audit M10 (DEEL 11) — 10 december 2026

Branch `claude/sleepy-euler-eghoc3`. **Bewijs ≠ claim:** alles hieronder is getest op PGlite (PostgreSQL in
WebAssembly, repo-migraties + voorstellen), de nep-Supabase (`tests/e2e/fake-supabase.mjs`), unit-tests en de
lokale build. Niets hiervan bewijst de **live** databank of de live configuratie van Lovable/Supabase: die heeft
Claude niet gezien (geen toegang, bewust). Het live schema vergelijken kan nu met
`scripts/staging/schema-vergelijk.mjs` zodra de eigenaar een dump aanlevert
(`docs/foodloapp-v2/migratie-voorstel/SCHEMA-VERGELIJKEN.md`).

Vorige audits: `docs/foodloapp-v2/SECURITY-AUDIT.md`, `SECURITY-RELEASE.md`, `docs/foodlo/SECURITY-REVIEW-V2.md`,
`docs/foodloapp-v2/AVG-AUDIT.md`. Nieuwe negatieve tests in deze ronde: `tests/security/security-m10e.test.ts`
(9 tests), `tests/staging/staging-migratie.mjs` (12 nieuwe gevallen), `tests/staging/schema-vergelijk.mjs` (24).

## Samenvatting
| Domein | Bevinding | Bewijs (test) | Restrisico | Status |
|---|---|---|---|---|
| Authenticatie | Supabase Auth; beheer vraagt een tweede stap (aal2) op de server; wachtwoordregels | `admin-mfa-server.test`, `auth-fouten.test`, `wachtwoord.test`, `aanmelden.spec`, `eigenaar-beveiliging.spec` | 2FA staat live pas aan na de stappen van de eigenaar (`2FA-STAPPENPLAN-EIGENAAR.md`) | B (live niet gezien) |
| Autorisatie serverfuncties | **145 serverfuncties: 143 met `requireSupabaseAuth`**, 2 bewust publiek (`translateTexts`: rem + cache + taalcode; `vapidSleutel`: publieke sleutel) | `security-m10e.test` §2 (faalt bij elke nieuwe functie zonder aanmelding) | — | A |
| Autorisatie beheer | Elke beheerfunctie (admin, bcc, monitoring, moderatie, meldingen-admin, finance, user-intelligence; > 90 handlers) roept `bewaker`/`poort` (rol + tweede stap) aan; 1 verklaarde uitzondering (`mijnAdminProfiel`: alleen jezelf) | `security-m10e.test` §3, `admin-rechten.test`, `beheer-rechten.spec` | — | A |
| Serverroutes | Cron (`/api/public/meldingen/run`) controleert het geheim in elke methode; deel-ontvanger (`/api/delen`) bewaart niets, raakt de databank niet, grootte begrensd | `security-m10e.test` §4, `delen.test` | — | A |
| RLS (eigen gegevens) | Recepten, gezin, privacy, beheer; lekken BUG-097/105/106/119 alleen dicht met 0002/0002a/0004 | `rls-recepten.mjs`, `rls-gezin.mjs`, `rls-gezin-privacy.mjs`, `rls-beheer.mjs` (alles.mjs 55/55) | Live: 0002a staat er volgens de eigenaar (11 nov); 0002/0004 niet → H | H |
| RLS (voorstellen 0001–0036) | RLS aan op alle 54 nieuwe tabellen, geen schrijfpolicy voor anon, alle definer-functies met vaste search_path | `migratie-repetitie.mjs --bundel volledige-reeks` | Niet uitgevoerd (H) | A (PGlite) / H |
| SECURITY DEFINER | 84 functies, 283 aanvallen (anoniem, ander gezin, partner, maker) geweigerd of leeg, niets veranderd | `definer-negatief-e03.mjs` 16/16 | **BUG-266 herbeoordeeld → Middel** (zie onder) | H |
| Negatieve tests: andermans gegevens | B, partner en maker proberen privérecept, allergieën, lijst, winkel, prijs, volgrelatie van A te lezen: niets | `acceptatie-08.mjs`, `partner-sweep-m10d.mjs` (98/98, elke tabel met een uuid-kolom), `scenario-08-privacy.spec`, `m10d-partners.spec` | — | A (PGlite + demo) |
| Secrets in de browser | Build-uitvoer gescand (379 browserbestanden + 438 serverbestanden): **geen geheimen**; de scan vindt geplante service_role-JWT, sb_secret, Anthropic-sleutel en `SUPABASE_SERVICE_ROLE_KEY:"…"` en toont ze nooit volledig | `node scripts/sleutel-scan.mjs .output/public .output/server` (exit 0), `security-m10e.test` §1 | De cloudbuild heeft geen echte omgevingswaarden; een build met echte waarden opnieuw scannen vóór lancering (checklist) | A (lokaal) |
| VITE_-geheimen | Geen `VITE_*SECRET/SERVICE_ROLE/PRIVATE/API_KEY/TOKEN` in de broncode | `security-m10e.test` §5 | — | A |
| Secrets in de repo | `.env*` genegeerd; staging-script en schema-tool tonen nooit een token of functiebody; staging weigert een ref uit `SUPABASE_URL`/`DATABASE_URL` | `staging-migratie.mjs` (token nergens in uitvoer/rapport/logboek), `schema-vergelijk.mjs` | — | A |
| Server-side validatie | Zod-grenzen op serverfuncties; URL-controle (`veilige-url`), CSV-injectie | `zod-grenzen.test`, `veilige-url.test`, `csv-veilig.test` | — | A |
| Gevoelige data in logs | **BUG-279 gevonden en opgelost**: factuurfout logde de hele rij; foutlog (`app_errors`) ging ongefilterd. Nu `schoonFouttekst` | `security-m10e.test` §6 (faalt op de oude code) | Logs van Supabase/Lovable zelf (verzoeken) niet gezien | A (code) |
| Privacy/AVG: AI | Geen gezondheid/allergie/namen naar externe AI; allergie/dieet hard in `veiligheid.ts` | `uitgaand-privacy.test`, `register.test`, `privacy.test`, `veiligheid*.test` | Echt model niet getest (G) | A (code) |
| Export | Alle registerregels in de export (ook 0001-tabellen sinds BUG-281), niets van anderen | `avg-export.test`, `avg-export.spec` | — | A |
| Verwijdering | Account verwijderen laat niets achter (alle voorstellen incl. 0001/0036), gezin overgedragen/opgeheven, facturen anoniem | `account-verwijderen.mjs` 17/17, `account-verwijderen.spec` | Bucket `product-fotos` pas nodig na 0001 (BUG-281 rest) | A (PGlite) |
| Bewaring | Termijnen telemetrie/inhoud als voorstel | `bewaartermijnen.mjs`, `bewaartermijnen-inhoud.mjs` | Termijnen = beslissing eigenaar; 0003/0003b niet uitgevoerd | H |
| Auditlogs | Beheerhandelingen in `admin_audit_log`, alleen invoegen (0022 blokkeert TRUNCATE) | `bcc-testmodus.mjs`, `bcc.test` | 0022 niet uitgevoerd | H |
| Rate limiting / kosten | Kostenrem per IP/uur en per gebruiker, AI-plafond per dag (0024), uitnodigingen max. 20 open (0032) | `kostrem.test`, `ai-gebruik-mandjes.mjs`, `gezin-uitnodigen-0032.mjs` | In-memory rem per serverinstantie (niet gedeeld tussen instanties) | B |
| Misbruik | Meldingen/moderatie, blokkeren, verbergen na meldingen, likes niet zichtbaar wie | `makers-community.mjs`, `makers-abonnement.mjs`, `likes-0033.mjs`, `moderatie`-specs | Moderatieproces (mensen) = eigenaar | B |
| Externe integraties | Winkelproviders via `haalJson` (time-out, 429, max. 50 producten, logboek zonder persoonsgegevens); geen scraping; betalen alleen testmodus | `contract-server.test`, `provider.test`, `betaalpoort.test` | Geen echte partner (G) | D/G |
| Partnerrechten | Partner leest geen enkele klantrij | `partner-sweep-m10d.mjs` (lekkende policy → exit 1) | 0011 niet uitgevoerd | A (PGlite) / H |
| Makerrechten | Maker ziet alleen eigen totalen (< 5 = "minder dan 5"), nooit wie | `maker-statistiek-0031.mjs`, `acceptatie-08.mjs` | — | A (PGlite) |
| Gezinsrechten | Kijker schrijft niets (0018/0025), wie kookt volgt planner_edit (0034), uitnodigen | `gezinslijst-kijker.mjs`, `privacy-0025.mjs`, `wie-kookt-0034.mjs`, `gezin-uitnodigen-0032.mjs` | **Live: BUG-163/164 open tot 0018/0025** | H |
| Productiedata in staging | Staging-script weigert productieref, prod/live-namen, ref uit de omgeving; vereist leeg project of bevestiging | `staging-migratie.mjs`, `staging-opbouwen.mjs` | Staging bestaat nog niet | H |

## BUG-266 opnieuw beoordeeld (orakelfuncties)
Gemeten (PGlite, alle voorstellen): als buitenstaander B geeft `in_groep(A, GA)` → true, `samen_in_groep(A, A2)` → true,
`has_share(A, A2, recipes_view)` → true, `groep_recht(…)` → true, `is_actieve_gebruiker(A)` → true,
`campagne_partner(CONC)` → het partner-id. Vroeger "laag" omdat uuid's niet te raden zijn. **Dat klopt niet voor
gebruikers**: `zoek_gebruiker` geeft elke aangemelde gebruiker de id's van mensen op 2 letters van hun naam. Zo
kan iemand nagaan of twee gevonden personen in hetzelfde gezin zitten of recepten delen (relatiegegevens).
Gezins-id's en campagne-id's blijven onvindbaar zonder link. **Nieuwe ernst: Middel.** Geen lek van inhoud.
Voorgestelde mitigatie (niet gebouwd: RLS-wijziging → toestemming eigenaar): in elke orakelfunctie eisen dat één
gebruikersargument gelijk is aan `auth.uid()` (policies roepen ze zo aan, dus geen gedragsverschil voor de app),
plus `zoek_gebruiker` strenger maken (beslissing). Aanpak en test: zelfde patroon als `definer-negatief-e03.mjs`.

## Wat de eigenaar moet doen of beslissen
1. GO/NO-GO voor de RLS-voorstellen 0002, 0004, 0018, 0025 (dichten gekende lekken) — eerst op staging.
2. Beslissen over BUG-266 (mitigatie bouwen als voorstel 0037?) en over strenger zoeken (`zoek_gebruiker`).
3. Een `supabase db dump --schema-only` aanleveren voor de schemavergelijking (geen gegevens).
4. Vóór lancering: build met de echte omgevingswaarden opnieuw door `scripts/sleutel-scan.mjs` halen.

## Niet getest (eerlijk)
Live databank, live Supabase-/Lovable-instellingen (e-mailbevestiging, wachtwoordbeleid, 2FA), echte AI, echte
winkel- of betaalprovider, logboeken van Supabase/Lovable zelf, penetratietest door een derde, DoS.
