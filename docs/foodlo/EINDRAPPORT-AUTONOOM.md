# Eindrapport autonome missie Foodlo V2 (M1–M5)

Stand 2 dec 2026, branch `claude/sleepy-euler-eghoc3`. **PR #1 is samengevoegd in `v2/dev`** (merge 0298850, met
GO van de eigenaar en groene CI) — niet in `main`, geen productie-uitrol. Het vervolgwerk (M5) staat in draft PR #2
naar `v2/dev`. Alles is getest tegen de nep-databank (`npm run demo`) en PGlite. **Er is geen enkele echte externe
dienst getest**: geen echte Supabase, geen AI-sleutel, geen betaalprovider, geen echte winkel, weer, e-mail of push.

## 1. Wat gebouwd is
| Module | Wat de gebruiker merkt | Bewezen in demo | Productie |
|---|---|---|---|
| M1 Kernketen nieuwe gebruiker | Catalogus van 66 recepten, planner uit drie bronnen, "Je eerste week", lijst volgt het menu | ja (E2E) | werkt zonder migratie; makers na 0008 |
| M2 Allergieën op al je toestellen | Account eerst, toestel als terugval, toestemming vóór overzetten, samenvoegen bij gelijktijdig bewaren | ja (2 browsers) | **na 0009/0010 op staging** (GO), servercheck lid met account na 0028 (geen akkoord) |
| M3 Vraag Foodlo | Eén ingang met schermcontext, regels zonder AI, "Doe maar" + ongedaan maken, geheugen | ja | taalhulp na AI-sleutel (staging) |
| M4 Foodlo Capture | PDF, Word, meerdere foto's, inspreken, links zonder AI, deelmenu, kookstand met je stem | ja (nabootsing) | echte sites/AI/toestellen niet getest |
| M5 Afronding | Eén terugknop met bestemming, "Oplossen" op de weekkaart, keukenmaten op de lijst, eerlijke voorraadtekst, Gezin bij 200 %, stap ↔ vlees, demodata, migratierepetitie, security | ja | app-code werkt meteen; migraties wachten op staging |

## 2. Wat getest is (echte aantallen, 2 dec 2026)
- **Typecheck** `tsc --noEmit`: 0 fouten. **Unit** `vitest`: 124 bestanden, **1593/1593** groen (M5 nieuw:
  keukenmaat 5, stap-ingredienten 4, inpakken 3). **Build** `npm run -s build`: exit 0. **lint-ratchet**
  (origin/v2/dev): 0 ✗.
- **PGlite** `tests/rls/alles.mjs`: **43/43** zoals verwacht (exit 0), waarvan nieuw `migratie-repetitie.mjs`
  (4 bundels, 48 controles, exit 0) en `rls-beheer.mjs` met alle voorstellen (0 afwijkingen).
- **E2E regressie telefoon + desktop** (29 specs, 310 tests): de eerste run haalde 266 tests vóór de container
  herstartte; 7 mislukt: 1 door de herstart (nep-databank weg), 6 echt:
  - 3× `slimme-planner`/`nieuwe-gebruiker` op "Stel je week samen": een knop schoof onder de vaste knop onderaan
    (WCAG 2.4.11) → `scroll-margin` op die pagina, daarna **6/6**;
  - `gebruik-eerst` en `veiligheid` (Wat kan ik koken?): gevolg van de frietjes in de demodata; het eerste bleek
    een echte fout (BUG-227: inkorten vóór "Gebruik eerst") → opgelost; het tweede: test zet frietaardappelen in
    de voorraad → **2/2**;
  - `capture-bronnen` kookstand met je stem: faalde **ook zonder mijn wijzigingen** (voorlezen in de testbrowser
    eindigt nooit) → test bootst voorlezen nu na (BUG-228) → **2/2**.
  - Hertest van de 4 specs met fouten: 56/60, na de twee correcties alles groen; de 44 niet gelopen desktop-tests
    apart: **49/49**.
- **Nieuw** `m5-afronding.spec` (7 tests): telefoon + desktop **14/14**; de lijsttest (A-028) faalde één keer
  (raced met het laden van de lijst) → wacht nu op de lijst, daarna 6/6 herhaald.
- **kwaliteit-20** op telefoon, desktop, mobiel-360, tablet-768 en groot-duidelijk: **100/100**.
- **Toegankelijkheid** `a11y-m5-alle.spec` (34 gebruikersschermen, licht en Extra duidelijk 200 %, op 390 px en
  1280 px) + `navigatie`: **12/12**, 0 serious/critical. Eerste run vond 2 echte problemen (opgelost): op desktop bij
  200 % scrolde elke pagina opzij (menu naast Nieuw/Meer, BUG-229) en de vergelijkingstabel op /premium was niet
  met het toetsenbord te scrollen (BUG-230).
- **Schermen** `npm run schermen` vóór (commit 5d85667, aparte worktree) en na: 30 beelden, galerij in
  `docs/foodloapp-v2/schermen/actueel/README.md` (voor-beelden in `schermen/voor-m5`). Zelf bekeken op 390 px licht
  en Extra duidelijk (150 % in de rondgang, 200 % apart): Gezin brak letter per letter (opgelost).
- **Prestaties:** alleen bundelgrootte (geen Lighthouse beschikbaar): 3,48 MB JS in totaal, 1,0 MB gzip, per route
  gesplitst; grootste stukken 478 kB (gedeelde bibliotheek), 293 kB (ingang), 202 kB (planner); CSS 166 kB.
- **Afhankelijkheden:** `bun audit` 5 × high (zie SECURITY-REVIEW-V2), niets aangepast.
- **Niet getest:** echte Supabase/staging, echte AI, echte sites, echte toestellen (Android/iOS, TextDetector,
  spraak), WebKit/Safari, schermlezers (VoiceOver/TalkBack), Lighthouse.

## 3. Audit-ID's (59)
VERIFIED 41 · FIXED 7 · OPEN 2 · GRIJS 9 (details: `AUDIT-BEVINDINGEN.json`, veld `m5`).
- **OPEN (app):** A-010 (restjesdag en variatie over weken), A-056 (gedeelde foto via het deelmenu).
- **FIXED, bewijs ontbreekt nog:** A-008, A-029 (geen aparte test), A-011 (toestel met TextDetector), A-016
  (Android), A-035 (staging), A-045 (deels), A-058 (tekst privacyverklaring door de eigenaar).
- **GRIJS (extern/akkoord):** A-012, A-034 (staging/AI-sleutel), A-036 (0027 op staging), A-046 (beslissing
  premium), A-047 (0008/0021), A-048 (betaalprovider), A-052 (0028), A-054 (privacy-review), A-057 (meting).
- **Nieuw in M5:** A-059 (0002 brak latere voorstellen; opgelost in het voorstel, VERIFIED op PGlite).

## 4. Dertig modules
| Module | Werkt (demo) | Test | Rest |
|---|---|---|---|
| Registratie/onboarding | ja | nieuwe-gebruiker-volledig, aanmelden | echte e-mailbevestiging op staging |
| Profiel | ja | fase8-privacy, audit-profiel-beheer | — |
| Gezin | ja | gezin-leden, m5-afronding | koppelen na 0027 |
| Allergie/dieet | ja | twee-toestellen, veiligheid | account na 0009/0010 |
| Mijn kookprofiel | ja | slimme-planner | planprofiel na 0013 |
| Recepten | ja | recept-beheer, kernflow | — |
| Import (links) | ja (testpagina's) | links.test, capture-bronnen | echte sites op staging |
| Capture (PDF/Word/foto/spraak) | ja | capture-bronnen | toestellen, AI-sleutel |
| Ontdek | ja | veiligheid, startcatalogus | — |
| Makers | ja | fase4-makers | na 0008 |
| Volgen/collecties | ja | fase4-makers | na 0008 |
| Planner | ja | bronnen.test, week-voorstel | — |
| Week | ja | kringloop, m5-afronding | — |
| Assistent | ja (regels) | vraag-foodlo, week-assistent | AI-sleutel |
| Voorraad | ja | voorraad-optioneel, gebruik-eerst, m5-afronding | — |
| Restjes | ja | restjes | account na 0019 |
| Lijst | ja | lijst, kringloop, m5-afronding | — |
| Auto-sync lijst ↔ menu | ja | lijst-sync.test, weekmenu-lijst | — |
| Kookstand | ja | kookstand, capture-bronnen 11 | spraak op echte toestellen |
| Kookgeschiedenis | ja | na-het-koken | account na 0015 |
| Feedback | ja | intelligentie | account na 0006 |
| Community | ja | fase4-makers | na 0008/0021 |
| Premium | testmodus, niets afgesloten | fase6-premium | onderzoek (PREMIUM-ONDERZOEK.md) |
| Partner | testmodus | partner-portaal, fase5-bcc | na 0011/0012/0022 |
| Instellingen | ja | navigatie, fase8-privacy, a11y-m5-alle | — |
| Notificaties | in de app ja; web push technisch klaar | samenwerking, webpush.server.test (unit), a11y-m5-alle | VAPID-sleutels, nooit echt verzonden |
| Account | ja | account-verwijderen (PGlite), fase8-privacy | — |
| Privacy/beveiliging | ja | fase8-privacy, rls-*.mjs | 0025 (geen akkoord) |
| Sync tussen toestellen | ja (herladen/2 min) | twee-toestellen | realtime op staging nakijken |
| Productie-infrastructuur | voorbereid | migratie-repetitie, build | staging-Supabase, sleutels |

## 5. Migraties
Niets uitgevoerd. GO van Sam voor **0009, 0010, 0027 enkel op staging**; volgorde, back-up, controles en
terugdraaien in `MIGRATIE-RUNBOOK.md`. De PGlite-repetitie (`tests/rls/migratie-repetitie.mjs`) bewijst voor de
staging-bundel: up → down geeft exact de beginstand (schema én klantgegevens), opnieuw up exact hetzelfde schema,
RLS-tests groen. Geen akkoord: 0026, 0028, 0006 en alle andere.

## 6. Configuratie die ontbreekt
Staging-Supabase (6 namen), AI-sleutel met kostenlimiet (`FOODLO_AI_STAGING_*`), VAPID-sleutels, e-mailsleutel,
keuze weerbron en betaalprovider, Android/iOS-ondertekening. Alles in `CONFIGURATIE-HANDLEIDING.md` (namen, waar,
hoe testen, kosten). `FOODLO_AI_ASSISTENT_LOVABLE` blijft uit.

## 7. Risico's
- Productie-schema kan afwijken van de repo (BUG-011): staging moet dat eerst tonen.
- zod 3 (directe afhankelijkheid) heeft een "high"-melding; bijwerken vraagt een wijziging van bun.lock (P2).
- Geen snelheidslimiet per IP op `/api/delen` (hosting/WAF).
- De nep-databank kent geen RLS en geen realtime: wat daar werkt, moet op staging opnieuw blijken.
- Geen Lighthouse-meting (niet geïnstalleerd; geen nieuwe pakketten): alleen bundelgrootte gemeten.

## 8. Stappen tot productie (niet in deze missie)
1. Staging-Supabase + back-up → runbook stap 0–6 voor 0009/0010/0027 → handmatige controle (stap 5) → A-035 VERIFIED.
2. AI-sleutel op staging → 50 vragen (A-034), 20 links per bron (A-012), kost meten.
3. Beslissingen 0026/0028 en de overige voorstellen, privacy-review (A-054/A-058), premium (A-046).
4. Afhankelijkheden bijwerken (zod 4), security-review opnieuw, toegankelijkheid met echte schermlezers.
5. Pas daarna, met akkoord van Sam: productie-back-up, migraties in dezelfde volgorde, uitrol.
