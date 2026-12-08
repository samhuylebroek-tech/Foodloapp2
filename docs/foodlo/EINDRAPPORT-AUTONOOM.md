# Eindrapport autonome missie Foodlo V2 (M1–M7)

Stand 3 dec 2026 (M6), branch `claude/sleepy-euler-eghoc3`. **PR #1 is samengevoegd in `v2/dev`** (merge 0298850, met
GO van de eigenaar en groene CI) — niet in `main`, geen productie-uitrol. Het vervolgwerk (M5 en M6) staat in draft PR #2
naar `v2/dev`. Alles is getest tegen de nep-databank (`npm run demo`) en PGlite. **Er is geen enkele echte externe
dienst getest**: geen echte Supabase, geen AI-sleutel, geen betaalprovider, geen echte winkel, weer, e-mail of push.

## 1. Wat gebouwd is
| Module | Wat de gebruiker merkt | Bewezen in demo | Productie |
|---|---|---|---|
| M1 Kernketen nieuwe gebruiker | Catalogus van 66 recepten, planner uit drie bronnen, "Je eerste week", lijst volgt het menu | ja (E2E) | werkt zonder migratie; makers na 0008 |
| M2 Allergieën op al je toestellen | Account eerst, toestel als terugval, toestemming vóór overzetten, samenvoegen bij gelijktijdig bewaren | ja (2 browsers) | **na 0009/0010 op staging** (GO), servercheck lid met account na 0028 (geen akkoord) |
| M3 Vraag Foodlo | Eén ingang met schermcontext, regels zonder AI, "Doe maar" + ongedaan maken, geheugen | ja | taalhulp na AI-sleutel (staging) |
| M4 Foodlo Capture | PDF, Word, meerdere foto's, inspreken, links zonder AI, deelmenu, kookstand met je stem | ja (nabootsing) | echte sites/AI/toestellen niet getest |
| M6 Alles zonder externe toegang | Variatie over drie weken en een restjesdag-voorstel, gedeelde foto komt aan via het deelmenu, kost per foto vooraf, Vraag Foodlo onthoudt het gesprek, ideeën uit Ontdek in de planner, 200 %-fixes | ja (E2E) | werkt zonder migratie; echte toestellen niet getest |
| M7 Afwerking | Bewaren wacht niet op de foto, gewone taal en 200 % op alle kernschermen, eerlijke laad-/fout-/offlinestaat, WCAG 2.2 (focus nooit onder de balken), ingang 28 kB kleiner, staging-script voor 0009/0010/0027 | ja (E2E, echt offline) | app-code werkt meteen; staging-script nooit tegen een echte dienst gedraaid |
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

## 2a. Wat getest is in M6 (echte aantallen, 3 dec 2026)
- **tsc** 0 fouten (exit 0). **vitest** 128 bestanden, **1632/1632** groen (nieuw: variatie-weken 17, gedeelde-foto 5,
  gesprek-sessie 6, demodata 4, credits +4, foto +3). **build** exit 0. **lint-ratchet** (origin/v2/dev) 0 ✗.
  **PGlite** `tests/rls/alles.mjs` **43/43** (exit 0).
- **E2E regressie** (51 specfilters), één run tegelijk:
  - telefoon: 144 groen, toen 1 rood (`nieuwe-gebruiker-volledig` "drukke week"): de demodata plant tot vier dagen
    vooruit, dus van donderdag tot zondag stond "volgende week" al deels vol (BUG-236, testfout, bestond al) →
    test wist eerst die plannen → spec **6/6**; rest van telefoon **87/87** (exit 0).
  - desktop: **298 groen, 2 rood, 1 overgeslagen** (exit 1). Rood 1: stemtest in de kookstand — een opdracht tijdens het
    voorlezen valt weg (bestaand gedrag, wedloop in de test) → test herhaalt de opdracht zoals een mens: **8/8**
    (telefoon + desktop, 4× elk). Rood 2: `recept-volgorde` bleef één keer op "Klopt alles?" → daarna **4/4** (BUG-238,
    open, niet reproduceerbaar).
  - mobiel-360 **62/62**; mobiel-390 (a11y, kernflow, kringloop, lijst, breedtes, kwaliteit, navigatie, personas,
    reis, vandaag, weekmenu-lijst, winkelmodus) **114 groen, 4 overgeslagen**; tablet-768 **72/72**; desktop personas +
    recept-volgorde (2×) **10 groen, 12 overgeslagen** (persona's per breedte); alle exit 0.
  - na de weerfix (BUG-237): `slimme-planner` + `m6-afronding` telefoon + desktop **18/18**.
- **Schermen** `npm run schermen` vóór (zelfde branch, vóór M6) en na: 8 beelden veranderd (week samenstellen,
  assistent, vandaag, week — de laatste twee alleen door de datum). Zelf bekeken op 390 px licht en Extra duidelijk;
  apart 200 % voor Mijn allergieën, kookstand, Stel je week samen en Nieuw recept. Gevonden: weertekst brak letter per
  letter bij 200 % (BUG-237, bestond al) → opgelost. Galerij: `docs/foodloapp-v2/schermen/actueel/README.md`
  (voor-beelden in `schermen/voor-m6`).
- **Niet getest:** echte Android/iOS-deelmenu (alleen Chromium met echte service worker), echte credits-databank,
  WebKit/Safari, schermlezers.

## 2b. Wat getest is in M7 (echte aantallen, 8 dec 2026)
Commits (lokaal op `claude/sleepy-euler-eghoc3`, bovenop `v2/dev` 1d79382): 53779cf (BUG-238), 3df85ae (rondgang,
200 %), c0c80aa + 73ecf9d (laad/fout/offline, BUG-239), 70ebdf6 (WCAG 2.2), 9c998ab (staging-script), f382999 + 789c798
(bundelgrootte), f4326d6 (BUG-240), d4e9ed4 (schermen), b015d36 (BUG-241).
- **tsc** 0 fouten (exit 0). **vitest** 132 bestanden, **1651/1651** groen (nieuw: laadtoestand 5, hoofdletter,
  button, staging-veiligheid 7, variatie BUG-241 1). **build** exit 0. **lint-ratchet** (origin/v2/dev) exit 0, 0 ✗.
  **PGlite** `tests/rls/alles.mjs` **44/44** (exit 0; nieuw: staging-script tegen een nep-Management API, 18 controles).
- **E2E volledige suite**, één run tegelijk (poorten 4339/54439):
  - telefoon: eerste run **332 groen, 1 rood, 19 overgeslagen** (exit 1). Rood: A-010 "vorige weken komen niet meteen
    terug". Bestond al op `v2/dev` (3 van 10 herhalingen) → BUG-241 opgelost → A-010 **10/10**, planner-specs telefoon +
    desktop **46/46**. Tweede volledige run na de fix: **333 groen, 19 overgeslagen** (exit 0).
  - desktop **432 groen, 59 overgeslagen** (exit 0, vóór de BUG-241-fix; de planner-specs zijn na de fix opnieuw groen).
  - mobiel-360 **62/62**; mobiel-390 **122 groen, 74 overgeslagen**; tablet-768 **72 groen, 1 overgeslagen**;
    groot-duidelijk **20/20**; alle exit 0. (Overgeslagen = tests die alleen voor een andere breedte gelden.)
  - Gerichte runs: `m7-offline` 14/14 (echt offline met `context.setOffline`), `a11y-m7-wcag22` 14/14,
    `m7-restpunten` (BUG-240) 2/2 en rood op de oude code, `recept-volgorde` 40/40 (BUG-238).
- **Schermen** `npm run schermen` vóór (start M7) en na, 390 px licht en Extra duidelijk 200 %: 32 beelden veranderd,
  zelf bekeken. Galerij: `docs/foodloapp-v2/schermen/actueel/README.md`.
- **Prestaties**: `docs/foodlo/PRESTATIES.md` (ingang 264,7 → 236,3 kB gzip; elk scherm 22–28 kB minder bij eerste bezoek).
- **Niet getest:** het staging-script tegen een echte Supabase (geen toegang, geen akkoord), echte toestellen,
  WebKit/Safari, schermlezers (alleen axe en toetsenbord), echte trage netwerken (alleen nagebootst).
- **Let op (nep-databank):** de nep-Supabase heeft geen RLS; een nieuwe gebruiker ziet daar gegevens van de demogebruiker.
  Dat is een eigenschap van de testopstelling, geen fout in de app; RLS is apart getest met PGlite.

## 3. Audit-ID's (59)
**M6: VERIFIED 47 · FIXED 4 · OPEN 0 · GRIJS 8** (was VERIFIED 41 · FIXED 7 · OPEN 2 · GRIJS 9; details:
`AUDIT-BEVINDINGEN.json`, veld `m6`).
- **Nieuw VERIFIED in M6:** A-010 (variatie en restjesdag), A-056 (gedeelde foto), A-057 (kost per foto), A-008
  (lege vakken, ook desktop), A-029 (één lijst = geen kiezer), A-045 (demodata).
- **FIXED (bewijs vraagt externe toegang):** A-011 (toestel met TextDetector), A-016 (Android), A-035 (staging),
  A-058 (tekst privacyverklaring door de eigenaar).
- **GRIJS (extern/akkoord):** A-012, A-034 (staging/AI-sleutel), A-036 (0027 op staging), A-046 (premium), A-047
  (0008/0021), A-048 (betaalprovider), A-052 (0028), A-054 (privacy-review).

## 3a. Beslissingen voor Sam
1. **Privacyfilter voor AI (A-054):** de filter is nu streng ("pasta", "brood" bereiken nooit een taalmodel). Versoepelen
   vraagt een privacy-review en jouw akkoord.
2. **zod en bun.lock:** zod 3 heeft een "high"-melding; bijwerken verandert `bun.lock`. Mag dat?
3. **Lovable-AI:** `FOODLO_AI_ASSISTENT_LOVABLE` blijft uit. Aanzetten = gegevens naar de Lovable-gateway.
4. **Migraties:** GO voor 0009/0010/0027 alleen op staging, zodra er een staging-Supabase + back-up is. Geen akkoord
   voor 0026, 0028, 0006, 0008, 0013, 0015–0019, 0021, 0025 en de rest.
5. **Premium (A-046):** nog niets achter een betaalmuur; keuze van wat premium wordt en welke betaalprovider (A-048).
6. **Prijs per foto en daglimiet (A-057):** nu kost elke foto één keer "foto lezen" en telt elke foto mee voor de
   daglimiet. Wil je een korting vanaf de tweede foto of een hogere limiet?
7. **Privacyverklaring (A-058):** tekst over spraak in Chrome (gaat via Google) nalezen en goedkeuren.
8. **Gedeelde foto (A-056):** blijft hoogstens 10 minuten op het toestel. Goed zo?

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
