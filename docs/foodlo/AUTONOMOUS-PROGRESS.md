# Autonome voltooiingsmissie Foodlo V2 — voortgang

Branch `claude/sleepy-euler-eghoc3`. **PR #1 is samengevoegd in `v2/dev`** (merge 0298850, GO eigenaar, CI groen;
niet in `main`, geen productie). Vervolgwerk in draft PR #2 naar `v2/dev`. Alles getest tegen de nep-databank
(`npm run demo`); geen migratie uitgevoerd, geen echte sleutels, betalingen of AI.

## Modules
| Onderdeel | Stand | Commits |
|---|---|---|
| **M1 — Kernketen nieuwe gebruiker** | **Af** (2026-12-01/02) | 06580fa, 942fb5b, 96b05de, 8c4cbcf + afronding |
| **M2 — Allergieën persistent en gesynchroniseerd** | **Af in app-code** (2026-12-02); actief na 0009/0010 (+0028) op staging | zie commits M2 |
| **M3 — Eén intelligentielaag "Vraag Foodlo"** | **Af in app-code** (2026-12-02); taalhulp wacht op staging-sleutel | dc4e9e3, 59b12f8 + afronding |
| **M4 — Foodlo Capture volledig en eerlijk** | **Af in app-code** (2026-12-02); echte sites/AI/toestellen wachten op staging | zie commits M4 (lokaal) |
| **M5 — Audit-ID's, modules, productieklaarheid** | **Af** (2026-12-02); migraties wachten op staging | 2455046 + M5 deel 2/3 |

### M1 in het kort
- **Startcatalogus (A-018)**: 66 eigen recepten, statisch in de app (`src/lib/startcatalogus-data.ts`),
  zichtbaar in Ontdek naast `inspiration_recipes`. Labels glutenvrij/notenvrij/snel/budget berekend.
- **Planner uit drie bronnen (A-001)**: kookboek (+3 voorrang), gevolgde makers (+1, na 0008),
  catalogus. Zelfde harde filters; kopie naar het kookboek bij bewaren (ongedaan maken haalt ze weg).
  Mee-eter met account zonder leesbare voorkeuren → die dag alleen eigen recepten.
- **Seizoen/weer en variatie (A-009)**: koude gerechten −6 in de winter of ≤ 10 °C; eiwit/keuken niet
  twee dagen na elkaar; hoogstens twee soepen/salades; "Ander voorstel" geeft echt een andere week.
- **Lijst volgt het menu (beslissing 5, A-027)**: automatisch met ongedaan maken; instelling "eerst vragen".
- **Namen (beslissing 3, A-031)**: "Recepten" in de onderbalk, "Mijn kookprofiel". Voorraad = tab in Recepten.
- **Je eerste week (A-039/A-040)**: welkom → 5 schermen → voorstel (7 dagen vanaf vandaag) → bewaren →
  lijst → Vandaag. Gasten per dag in "Stel je week samen".
- **Dubbel gezinslid (A-036)**: duidelijke melding; koppelen via voorstel 0027 (RLS, akkoord nodig).


### M2 in het kort
- **Eén gegevenslaag voor je gezondheidsprofiel (A-035)**: account eerst (`persoonlijke_voeding`, 0009),
  toestel als terugval, offline kopie van wat op je account staat (alleen allergeencodes + dieet, gewist
  bij afmelden). Label "Op al je toestellen" / "Alleen op dit toestel (wacht op activatie)" in
  "Mijn allergieën" en Instellingen.
- **Nooit stil overschrijven**: eerste overzet alleen na toestemming; staat er op een toestel meer dan op
  het account, dan kies je. Gelijktijdig bewaren op twee toestellen → samengevoegd (unie) met melding;
  toestemming intussen ingetrokken → opnieuw vragen. Bewaren op het account zet het toestel gelijk
  (weghalen werkt nu echt, BUG-216).
- **Tweede toestel volgt meteen**: opnieuw laden bij terugkeren naar de app en elke 2 min; de schermen
  tekenen opnieuw zodra je allergieën veranderen (BUG-215), met melding.
- **Planner**: "Wie eet mee?" telde je eigen allergie niet mee (A-051/BUG-214, veiligheid) — opgelost.
- **Servercheck (A-052)**: `maaltijd_veilig_voor` kende de allergie van een gezinslid met account niet.
  Voorstel **0028** sluit dat (alleen waar/onwaar, nooit waarom) + serverklok voor `bijgewerkt_op`.
- **Feedback op het account**: "Niet nu"/"Niet voor mij" naar `aanbeveling_feedback` (0006) zodra die
  bestaat; planner leert dan op alle toestellen. Sterren (recipe_ratings) en kookmomenten (0015) waren
  al account-gebonden; sterren ≥ 4 en ≤ 2 sturen de score, "Waarom" noemt "Je gaf dit N sterren".
- **Weekmenu, lijst, voorraad**: bestaande refetch + conflictkeuze (P5) + offline-wachtrij (P6) nagekeken
  over twee toestellen in E2E; geen codewijziging nodig.
- **Runbook**: `docs/foodlo/MIGRATIE-RUNBOOK.md`, sectie "Staging: 0009, 0010, 0027" (GO eigenaar,
  enkel staging; staging bestaat nog niet). Niets uitgevoerd.

### M3 in het kort
- **Eén ingang "Vraag Foodlo"** (Vandaag, Week, Lijst, recept, kookstand) met de context van het scherm; op het
  recept "Vraag het in je eigen woorden" bovenaan het bestaande paneel (tabbladen blijven).
- **Intentlaag eerst, zonder AI** (`intentie.ts`): recept aanpassen (porties, zonder allergenen/ingrediënten,
  vegetarisch), zoeken (eigen + Foodlo-keuken + makers), ideeën per dag met "Plan dit", week maken (goedkoop/snel,
  respecteert "weinig tijd op woensdag"), lijst erbij/eraf, voorraad, goedkoper alternatief, past bij het gezin,
  kookvragen, feedback; vervolgvragen ("en voor 6?", "zonder ui", "en morgen?", "plan de tweede", "doe maar").
- **Nooit stil overschrijven**: elk voorstel met verschillen + Doe maar + één Ongedaan maken; recept aanpassen
  bewaart een variant en zet de ingrediënten op de lijst; recepten buiten je kookboek worden eerst gekopieerd.
- **Geheugen**: "we eten geen koriander", "op woensdag weinig tijd" → bevestigen → bestaand voorkeurenprofiel
  (account) → "Wat Foodlo onthoudt" in Mijn kookprofiel met Wis + ongedaan. Allergieën nooit uit een gesprek.
- **Taalmodel-adapter** (`taalmodel.ts`): Lovable (standaard uit), staging via FOODLO_AI_STAGING_* (dagbudget €,
  daglimiet, cache, metering), TestTaalModel (gelabeld). Veiligheid altijd deterministisch ná het model.
  Docs: `AI_ARCHITECTURE.md` (M3), `CONFIGURATIE-HANDLEIDING.md` (AI-staging).
- **Veiligheid gevonden en opgelost**: A-053/BUG-218 (catalogus bij niet-leesbaar kind zonder account),
  A-055/BUG-217 (vraag via link vóór het gezin geladen was → kip voor vegetariër). UI: BUG-219.

### M4 in het kort
- **PDF en Word zonder AI** (`src/lib/capture/`): PDF-tekstlaag (FlateDecode via `DecompressionStream`, ToUnicode,
  objectstromen, paginavolgorde) en .docx (zip + `word/document.xml`) op het toestel → dezelfde tekstparser →
  nakijken. Scan-PDF → "Foto van recept" met eerlijke melding; .doc → "sla op als .docx of PDF".
- **Meerdere foto's** (tot 4): kiezen, volgorde (hoger/lager), weghalen, dan lezen als één recept. Op het toestel
  met `TextDetector` waar de browser het kan (gratis); anders eerlijk "niet beschikbaar" en de slimme hulp
  (één AI-oproep, verkleind tot 1600 px; demo: testmodus).
- **Inspreken** (Web Speech, nl-BE) in het plakveld, bij ingrediënten en per stap; "nieuwe regel", "punt";
  zonder spraak in de browser: uitleg i.p.v. knop. **Kookstand met je stem** (A-025): volgende/vorige/herhaal/
  timer, pas na een tik + toestemming (vermeldt dat Chrome via Google omzet), stap voorlezen.
- **Links**: microdata nieuw (zonder AI); zonder AI-sleutel of als AI faalt: paginatekst/bijschrift door de
  tekstparser; video zonder recept → link + bijschrift + "vul aan". Testpagina's als `*.foodlo.test` (alleen met
  lokale databank) uit `tests/e2e/fixtures/import`. 20 links per bron voor staging in de configuratiehandleiding.
- **Deelmenu**: `share_target` POST (tekst, url, bestanden) → `/api/delen` → juiste keuze in "Nieuw recept";
  bewaart niets. Gedeelde foto: opnieuw kiezen (A-056). Native (Capacitor): zie CAPTURE-STATUS.md.
- **Overal**: bron bewaard (url, bestandsnaam, "gedicteerd", "op je toestel"), ontbrekende velden gemarkeerd,
  dubbel-herkenning, en na bewaren eenmalig **Plan in / Zet op lijst / Kook nu**.
- Tabel 8 vragen × bron: `docs/foodlo/CAPTURE-STATUS.md`.


### M5 in het kort
- **Beslissingen eigenaar (2 dec):** GO 0009/0010/0027 **enkel op staging** met back-up en getest terugdraaiplan;
  staging bestaat nog niet → niets uitgevoerd, alles voorbereid. 0026/0028/0006 en de rest: geen akkoord.
  `FOODLO_AI_ASSISTENT_LOVABLE` blijft uit. Productie buiten scope. Sam regelt staging + AI-sleutel met kostenlimiet.
- **Migratierepetitie** (`tests/rls/migratie-repetitie.mjs`, alleen PGlite): 4 bundels, up → controles → down =
  exact de beginstand (schema + klantgegevens) → opnieuw up → RLS-tests. Vond **A-059** (0002 brak de policies van
  0008/0011/0012/0021) en een onvolledige 0002.down; beide opgelost in de voorstellen.
- **Runbook** (volgorde, afhankelijkheden van alle voorstellen, back-up, controles, terugdraaien, wie keurt goed) en
  **configuratiehandleiding** (staging-Supabase, auth, opslag, AI, weer, winkels, betalen, push, e-mail, Capacitor).
- **App:** één terugknop met bestemming (A-042), pijl bij heel grote tekst (A-021/A-043), "Oplossen" op de weekkaart
  (A-007), "Heb je meestal al" bij keukenmaten (A-028), "genoteerd" i.p.v. "in huis" zonder voorraad bijhouden
  (A-030), Gezin bij 200 % (A-050), "Snij het vlees" toont het rundvlees (A-023), frietjes en BCC-activiteit in de
  demo (A-045), privacymelding tijdens inspreken (A-058), "Gebruik eerst" viel buiten de zes (BUG-227).
- **Security:** S-14 zipbom op `/api/delen` opgelost (grens 25 MB per stroom); `bun audit`: 5 "high" (zod 3 is
  de enige die server-invoer raakt; bijwerken vraagt bun.lock → P2, na akkoord).
- **Premium:** alleen onderzoek en voorstel (`PREMIUM-ONDERZOEK.md`), niets achter een betaalmuur.
- **Eindrapport:** `EINDRAPPORT-AUTONOOM.md`.

## Audit-ID's
| ID | Stand | Test |
|---|---|---|
| A-001 | VERIFIED | planner/bronnen.test, nieuwe-gebruiker-volledig.spec |
| A-018 | VERIFIED | startcatalogus.test, veiligheid.spec |
| A-009 | VERIFIED | planner/bronnen.test |
| A-027 | VERIFIED | lijst-sync.test, kringloop/lijst/weekmenu-lijst.spec |
| A-031 | VERIFIED | navigatie, vandaag, voorraad, personas.spec |
| A-036 | FIXED (melding); koppelen OPEN tot 0027 | gezin-dubbel.test, E2E, lid-koppelen-0027.mjs |
| A-039 | VERIFIED | nieuwe-gebruiker-volledig.spec, verbeteringen-start.spec |
| A-040 | VERIFIED | verbeteringen-start.spec, planner/bronnen.test |
| A-049 (nieuw) | VERIFIED — voorstel wachtte niet op de gezinsleden (BUG-211, veiligheid) | nieuwe-gebruiker-volledig.spec |
| A-050 (nieuw) | OPEN — Gezin bij 200 % tekst breekt namen (BUG-213, bestond al) | — |
| **A-035** | **FIXED (app-code)**; VERIFIED pas na 0009/0010 op staging (runbook stap 5) | voeding-sync.test, twee-toestellen.spec, voeding-sync-0028.mjs |
| A-036 | FIXED (melding); koppelen OPEN tot 0027 op staging | runbook |
| A-051 (nieuw) | VERIFIED — planner negeerde je eigen allergie (BUG-214) | twee-toestellen.spec test 2 |
| **A-033** | **VERIFIED** (M3) — één assistent met schermcontext | intentie.test, vraag-foodlo.test, vraag-foodlo.spec |
| A-034 | OPEN — technisch klaar, wacht op staging-sleutel; geen echte LLM getest | vraag-foodlo.test (nagebootste API) |
| A-053 (nieuw) | VERIFIED — catalogus/maker bij niet-leesbaar lid zonder account (BUG-218) | bronnen.test, regressie 54/54 |
| A-054 (nieuw) | OPEN — voorAI laat zinnen met "pasta" e.d. helemaal weg (P2, privacy-review) | — |
| A-055 (nieuw) | VERIFIED — vraag via link vóór het gezin geladen was (BUG-217) | vraag-foodlo.spec test 2 |
| A-052 (nieuw) | OPEN tot 0028 op staging (akkoord nodig) — servercheck kende allergie van gezinslid met account niet | voeding-sync-0028.mjs 15/15 |
| **A-013** | **VERIFIED** (M4) — PDF, Word, meerdere foto's, inspreken | bestanden.test, spraak.test, foto.test, capture-bronnen.spec |
| A-011 | FIXED (M4) — OCR-terugval op het toestel (TextDetector) + meerdere foto's; VERIFIED op een toestel met TextDetector; AI-lezing wacht op sleutel | foto.test, capture-bronnen.spec 4–5 |
| A-012 | OPEN (technisch klaar) — testpagina's groen; echte sites alleen op staging (20 links per bron) | links.test, capture-bronnen.spec 8–9 |
| A-016 | FIXED (M4) — deelmenu met bestanden; VERIFIED pas op een Android-toestel | delen.test, capture-bronnen.spec 10 |
| **A-025** | **VERIFIED** (demo, spraak nagebootst) — kookstand met je stem | spraak.test, capture-bronnen.spec 11 |
| A-024 | VERIFIED (M4) — na bewaren Plan in / Zet op lijst / Kook nu | capture-bronnen.spec 1 |
| A-056 (nieuw) | OPEN — gedeelde foto komt niet mee via het deelmenu | — |
| A-057 (nieuw) | OPEN — meerdere foto's = één keer credits (unit economics) | — |
| A-058 (nieuw) | OPEN — spraak in Chrome via Google (privacy-review) | — |
| **M5 eindstand** | VERIFIED 41 · FIXED 7 · OPEN 2 · GRIJS 9 (59 ID's, zie AUDIT-BEVINDINGEN.json veld `m5`) | |
| A-007, A-021, A-023, A-028, A-030, A-042, A-043, A-050 | VERIFIED (M5) | m5-afronding.spec, keukenmaat.test, stap-ingredienten.test |
| A-045, A-058 | FIXED (M5) — deels; privacytekst door eigenaar | m5-afronding.spec |
| A-010, A-056 | OPEN | — |
| A-012, A-034, A-036, A-046, A-047, A-048, A-052, A-054, A-057 | GRIJS (extern/akkoord) | — |
| A-059 (nieuw) | VERIFIED — 0002 brak latere voorstellen (is_admin) | migratie-repetitie.mjs, rls-beheer.mjs |

## Testresultaten (echte aantallen, M1)
- tsc 0 fouten; vitest 112 bestanden / 1365 tests groen; lint-ratchet 0 ✗.
- PGlite `tests/rls/alles.mjs` 40/40 (nieuw: lid-koppelen-0027.mjs 20/20).
- E2E `nieuwe-gebruiker-volledig.spec` (keten + 4 scenario's + A-036): telefoon, desktop, mobiel-360 groen.
- Volledige E2E desktop: 378 geslaagd, 0 mislukt, 59 overgeslagen (34,1 min).
- kwaliteit-20 op 5 projecten: 95/100, test 1 aangepast (BUG-212) en daarna 5/5.
- Gerichte regressie telefoon + desktop (planner, lijst, onboarding, gezin, navigatie …): groen.
- Schermen zelf bekeken op 390 px licht en "Extra duidelijk" 200 %: horizontaal scrollen in
  "Je eerste week" gevonden en opgelost; te veel soep in de week gevonden en opgelost.

## Testresultaten (echte aantallen, M2)
- tsc 0 fouten; vitest 114 bestanden / 1391 tests groen; lint-ratchet 0 ✗.
- PGlite `tests/rls/alles.mjs` 41/41 (nieuw: voeding-sync-0028.mjs 15/15).
- E2E `twee-toestellen.spec` (6 tests): desktop 6/6, telefoon 6/6.
- Regressie desktop (gezin-leden, mee-eters-veilig, veiligheid, na-het-koken, eters-voorstellen,
  samenwerking, kookstand, privacy, fase8-privacy, slimme-planner, intelligentie, week-voorstel): 57/57.
- Slotrun na de schermcorrecties (telefoon + desktop: twee-toestellen, gezin-leden, kwaliteit-20, eters-voorstellen): 70/70, exit 0.
- Schermen zelf bekeken (390 px licht en "Extra duidelijk" 200 %): statuslabel liep uit het kader en
  allergieknoppen braken letter per letter bij 200 % → opgelost (label op eigen regel, knoppen één kolom
  bij grote tekst). Geen horizontaal scrollen.

## Testresultaten (echte aantallen, M3)
- tsc 0 fouten; vitest 116 bestanden / 1517 tests groen (nieuw: intentie.test 95 incl. 76 zinnen, vraag-foodlo.test 31).
- PGlite `tests/rls/alles.mjs` 41/41 (exit 0); geen nieuwe migratie (0029 niet nodig).
- lint-ratchet origin/v2/dev: 0 ✗ in M3-bestanden; 1 ✗ in `tests/e2e/kwaliteit-20.spec.ts` (hoofdsessie, 0784b7e).
- E2E `vraag-foodlo.spec` (5 tests): desktop 5/5, telefoon 5/5 (exit 0).
- Regressie desktop: week-assistent, assistent, verbeteringen-v2, fase7-agenten, fase3-keuken, a11y-nieuw,
  receptversies, fase8-privacy, intelligentie 47/47; eters-voorstellen, mee-eters-veilig, nieuwe-gebruiker-volledig,
  slimme-planner, veiligheid, verbeteringen-planner, week-voorstel, kwaliteit-20 54/54; na correcties 12/12.
  Telefoon: vraag-foodlo + week-assistent + assistent 14/14.
- Schermen zelf bekeken (390 px licht en Extra duidelijk 200 %): dubbele rijen bij aanpassen, titel paneel letter
  per letter, kip voor vegetariër (BUG-217) gevonden en opgelost; geen horizontaal scrollen.

## Testresultaten (echte aantallen, M4)
- tsc 0 fouten; vitest **121 bestanden / 1581 tests** groen (nieuw: bestanden.test 21, spraak.test 21, links.test 11,
  foto.test 4, delen.test 7); PGlite `alles.mjs` **41/41** (exit 0); `npm run -s build` exit 0; geen migratie nodig.
- E2E `capture-bronnen.spec` (11 tests: PDF→bewaren→plannen→lijst, Word/.doc, scan-PDF, meerdere foto's, TextDetector,
  dicteren, geen spraak, links ×2, deelmenu POST/GET, kookstand-stem) + regressie receptinvoer, verbeteringen-v2,
  recepten-bronnen, kookstand, recept-beheer, recept-stappen, recept-volgorde, kernflow: telefoon + desktop
  **107/107** (exit 0). Slotrun na de schermcorrectie: **32/32** (exit 0).
- Schermen zelf bekeken (390 px licht en Extra duidelijk 200 %): fotoknoppen liepen uit de kaart en de leesknop werd
  afgeknipt (BUG-220) → opgelost; geen horizontaal scrollen. Bestaand (niet van M4): de kookstandkop is bij 200 % heel
  hoog, waardoor "Bedien met je stem" achter de kop kan schuiven tot je verder scrolt.

## Externe integraties
| Dienst | Stand |
|---|---|
| Catalogus | Werkt (statisch) |
| Makers in de planner | Technisch klaar; actief na migratie 0008 |
| Gezinsprofielen in de onboarding | Technisch klaar; actief na 0010 (tot dan op het toestel) |
| Profiel koppelen | Voorstel 0027 (RLS); GO enkel voor staging, staging bestaat nog niet |
| Allergieën op het account (0009) | Technisch klaar en getest in demo; actief na 0009 op staging/productie |
| Servercheck gezinslid met account (0028) | Voorstel + PGlite; apart akkoord nodig |
| Feedback op het account (0006) | Technisch klaar; actief na 0006 |
| Taalhulp Vraag Foodlo (staging-LLM) | Technisch klaar (adapter, kostenrem, metering); ontbreekt: staging-sleutel + Supabase-staging. Getest alleen met TestTaalModel en nagebootste API |
| Links van echte sites/sociale media (M4) | Technisch klaar (JSON-LD, microdata, terugval zonder AI); getest met testpagina's; echte sites alleen op staging (20 links per bron, A-012) |
| Foto's lezen met AI (M4, meerdere) | Technisch klaar; demo = testmodus; wacht op AI-sleutel + credits |
| Tekst op het toestel (TextDetector) / spraak (Web Speech) | Werkt in browsers die het kennen; getest met nabootsing; echte toestellen nog niet |
| Deelmenu (share target, M4) | Technisch klaar; op een Android-toestel nog niet getest; iOS/Capacitor vraagt native werk |
| Taalhulp via Lovable-gateway | Technisch klaar, bewust uit (`FOODLO_AI_ASSISTENT_LOVABLE=aan` na akkoord eigenaar) |

## Beperkingen, schuld en risico's
- Kolomstandaard `profiles.onboarding_klaar` in productie aangenomen als `false` (niet nagekeken, N-2).
- Ideeën uit de tabel `inspiration_recipes` tellen sinds M6 mee als plannerkandidaat, alleen met hoeveelheden (≥ 60 %).
- Lijstinstelling, aanvulschakelaar en kennismaking staan op het toestel (geen migratie).
- Telefoonbrede volledige E2E-run niet herhaald in M1 (alleen gerichte specs); WebKit niet beschikbaar.
- M2: een venster dat open staat sluit als je allergieën intussen op een ander toestel veranderen
  (bewust: veiligheid boven gemak). De nep-databank kent geen realtime: synchronisatie = opnieuw laden
  bij terugkeer/elke 2 min. Echte twee-toestellen-test op staging nog niet gedaan.
- M2: kopregel "toestemming van …" brak bij 200 % midden in een woord → opgelost in M6 (BUG-233).
- M3: `voorAI` is streng (A-054): vragen met "pasta", "brood" e.d. bereiken een taalmodel nooit.
- M3: het gesprek blijft sinds M6 bewaard na herladen (sessionStorage van het tabblad, zonder voorstellen en gezondheidsberichten, gewist bij afmelden).
- M3: recept aanpassen op een recept uit de Foodlo-keuken vraagt eerst te bewaren; makerrecepten gaan wel (kopie).
- M4: sinds M6 kost elke foto één keer "foto lezen" (A-057) en komt een gedeelde foto mee via het deelmenu (A-056);
  spraak in Chrome gaat via Google (A-058, privacy-review). Gescande PDF's worden niet op het toestel gelezen.

## Testresultaten (echte aantallen, M5)
- tsc 0; vitest **124 bestanden / 1593** groen; build exit 0; lint-ratchet 0 ✗; PGlite `alles.mjs` **43/43** (exit 0),
  `migratie-repetitie.mjs` exit 0 (4 bundels).
- E2E: regressie telefoon + desktop (29 specs) — eerste run 266/310 gelopen vóór een herstart van de container, 6 echte
  fouten → opgelost (BUG-227, BUG-228 in de test, BUG-231) en hertest groen; resterende desktop-tests 49/49;
  `m5-afronding` 14/14; kwaliteit-20 op 5 projecten **100/100**; axe op 34 schermen × 2 thema's × 2 breedtes **12/12**
  na BUG-229/BUG-230. Details en eerlijke lijst van wat niet getest is: `EINDRAPPORT-AUTONOOM.md` §2.
- Schermen vóór (5d85667) / na met galerij: `docs/foodloapp-v2/schermen/actueel/README.md`.

## Eindstand externe integraties (M5)
Geen enkele externe dienst echt getest. Technisch klaar en gedocumenteerd (`CONFIGURATIE-HANDLEIDING.md`): staging-
Supabase, auth, opslag, AI-staging met kostenlimiet, web push (VAPID), e-mail. Testmodus: winkels, betalen, weer.
Wacht op Sam: staging-Supabase + back-up (dan runbook 0009 → 0010 → 0027), AI-sleutel met kostenlimiet.

## M6 (3 dec 2026) — alles wat zonder externe toegang kan
Gebouwd: variatie over drie weken + restjesdag-voorstel (A-010), gedeelde foto via het deelmenu (A-056), kost per foto
(A-057), ideeën uit Ontdek als plannerbron (alleen met hoeveelheden), Vraag Foodlo onthoudt het gesprek per tabblad,
200 %-fixes (BUG-233/234/237), desktop-weekoverzicht compact (BUG-232). Audit: **VERIFIED 47 · FIXED 4 · OPEN 0 · GRIJS 8**.

Testresultaten (echte aantallen): tsc 0; vitest **128 bestanden / 1632** groen; build exit 0; lint-ratchet 0 ✗;
PGlite **43/43**. E2E: telefoon 144 + 87 groen, 1 testfout door de weekdag (BUG-236) → spec 6/6; desktop 298 groen,
2 rood → stemtest robuuster 8/8, `recept-volgorde` 4/4 (BUG-238 open, eenmalig); mobiel-360 62/62; mobiel-390 114
groen (4 overgeslagen); tablet-768 72/72; na de weerfix 18/18. Schermen vóór/na: `schermen/voor-m6` en
`schermen/actueel/README.md`. Beslissingen voor Sam: `EINDRAPPORT-AUTONOOM.md` §3a.

## M7 (8 dec 2026) — afwerking: snelheid, toegankelijkheid, eerlijke staten
Gebouwd: Bewaren wacht niet meer op de sfeerfoto (BUG-238); rondgang als nieuwe gebruiker met gewone taal en
200 %-fixes; laad-, fout- en offlinestaat op Vandaag, Week, Recepten en Recept (BUG-239); WCAG 2.2 (2.4.11, 2.5.8,
2.5.7, 3.3.7, toetsenbordrondgang); kleinere ingang en lui laden (PRESTATIES.md); staging-script voor 0009 → 0010 → 0027
met runbook §1a (nooit tegen een echte dienst gedraaid); BUG-240 (volgorde verzameling) en BUG-241 (variatie A-010).
BUG-242 opgelost (lijstnaam, keuzelijsten en taalkeuze breken niet meer af op 360 px bij 200 %). Geen bekende open bugs.

Testresultaten (echte aantallen): tsc 0; vitest **132 bestanden / 1651** groen; build exit 0; lint-ratchet 0 ✗;
PGlite **44/44**. E2E: telefoon 333 groen (na BUG-241; eerste run 332 + 1 rood), desktop 432, mobiel-360 62,
mobiel-390 122, tablet-768 72, groot-duidelijk 20; alle exit 0. Details: `EINDRAPPORT-AUTONOOM.md` §2b.


## M8 (8 dec 2026) — klaar voor een live testversie (staging)
Gebouwd: `staging-migratie.mjs --opbouwen` bouwt een **leeg** Supabase-project in één commando volledig op
(aanvulling rol → `supabase/migrations` → brug `inspiration_*` (BUG-011) → `drizzle/migrations` → 0002a → bucket
`recipe-photos` → 6 basiscontroles → bundel 0009 → 0010 → 0027 heen/terug/heen); weigert een niet-leeg project.
Gevonden: het runbook (stap 0.2) noemde alleen `supabase/migrations` + 0002a — dat mist `drizzle/migrations`
(o.a. `groups`), de inspiratietabellen en de bucket; rechtgezet. Cloudflare: `npm run build` + `wrangler@4.166.0
deploy --dry-run` geslaagd, 1 915 KiB gzip (< 3 MB Workers Free); Worker lokaal in `wrangler dev` getest (9 pagina's
200). Gids voor Sam: `LIVE-TESTVERSIE.md` (Supabase, token via beveiligd formulier, Cloudflare, 30-puntenchecklist,
wat niet werkt). Geen app-code gewijzigd; **niets tegen een echte dienst uitgevoerd**.

Testresultaten (echte aantallen): tsc 0; vitest **132 bestanden / 1655** groen; build exit 0; lint-ratchet
(origin/v2/dev) 0 ✗; PGlite `alles.mjs` **45/45**; `tests/staging/staging-opbouwen.mjs` 23/23; wrangler dry-run exit 0
(3×). E2E niet gedraaid (geen app-code geraakt). Open, alleen met account te testen: echte Supabase (pg_cron/pg_net,
rechten op `cron` voor drizzle 0019), echte Cloudflare-deploy (compatibiliteitsdatum, 10 ms CPU op Workers Free).

## M9-D (8–9 dec 2026) — supermarkt, prijzen en budget
Gebouwd: elk bedrag met een eerlijk prijslabel (winkelprijs/jouw prijs met datum, oudere prijs, gemelde prijs,
richtprijs, schatting, prijs onbekend, testprijs); lijst meenemen naar de winkel (kopiëren, delen, afdrukken,
webwinkel openen — je bestelt zelf); testmandje volgt de actieve lijst (BUG-243) met geschiedenis; /vergelijken met
eigen prijzen en verdelen met ongedaan maken (BUG-244); /budget met één bron voor het weekbudget; 200 %-fixes
(BUG-245, BUG-246, BUG-248). Voorstellen 0029 (winkels) en 0030 (prijs_waarnemingen) met PGlite-tests, **niet
uitgevoerd**; tot dan bewaart de app dit op het toestel. Adapters voor winkels, Open Food Facts en Open Prices: skelet,
uit, zonder netwerk (G). D-06 deels (alleen afdelingsvolgorde van Lijst via de provider). BUG-247 (onderbalk 200 %) open.

Testresultaten (echte aantallen): tsc 0; vitest **143 bestanden / 1717** groen; build exit 0; PGlite `alles.mjs`
**46/46** (winkels-prijzen 50/50). Volledige E2E: telefoon 348 groen (19 overgeslagen), desktop 447 (59), mobiel-360 62,
tablet-768 87 (1), mobiel-390 136 + **1 rood** (BUG-248) → na de fix volledige mobiel-390 opnieuw **137 groen**
(74 overgeslagen), plus lijst/ingredienten-lijst/scenario-03 groen op telefoon, desktop en tablet-768.

## M9-C en M9-E (9 dec 2026) — kringloop, makers en sponsoring
Gebouwd: gepland recept aanpassen → lijst volgt (BUG-251); allergie-gat in Lijst slimmer gedicht (BUG-250, ei/melk in
Grana Padano); één lijsttotaal (BUG-252); "Wat kost mijn week?" = Week-scherm (C-10); "Plan ook de week erna" (C-07);
budgetgeschiedenis op het scherm (C-06); pakketten zonder knop zonder actie (C-02); decimale komma (BUG-249);
onderbalk en kop passen bij tekst 200 % (BUG-247); aal2 voor beheer achter `FOODLO_MFA_AFDWINGEN` (standaard uit, C-09);
lijst, winkelmodus en Lijst slimmer via de winkeladapter (D-06). Makerprofiel met foto, omslag en https-links;
makerstatistiek (alleen totalen, onder 5 = "minder dan 5", demo gelabeld); creator-keten als één E2E; gesponsord-label
tot in planner, Vul aan, lijst (kort) en winkelmodus; partnerproduct alleen als gelabeld voorstel, nooit bij allergie.
Voorstel 0031 (niet uitgevoerd) + PGlite; scenario 8 als `tests/rls/acceptatie-08.mjs`. Rondleiding: kader van de
vorige stap bleef staan en mat niet opnieuw na een verschuiving (BUG-253, opgelost). C-03 gedocumenteerd, niet
verwijderd; C-08 niet gedaan (geen zuiver mechanische splitsing). E-05 blijft G.

Testresultaten (echte aantallen): tsc 0; vitest **147 bestanden / 1774** groen; build exit 0; PGlite `alles.mjs`
**48/48** (maker-statistiek-0031 35/35, acceptatie-08 53/53); lint-ratchet (origin/v2/dev) 0 ✗. Volledige E2E: telefoon
**363 groen** (19 overgeslagen); desktop 459 groen + 1 rood (rondleiding, BUG-253) → na de fix rondleiding 8× groen op
desktop en mobiel-390 en de rondleiding-specs op desktop 15 groen; mobiel-360 **68 groen**; mobiel-390 (na de fix)
**144 groen** (76 overgeslagen); tablet-768 (na de fix) **94 groen** (3 overgeslagen). Na het korte lijstlabel:
m9e-gesponsord, creator-m9, makers, winkelmodus en navigatie opnieuw groen op telefoon (17), desktop (28), mobiel-390 (11)
en tablet-768 (11). Schermen: `docs/foodloapp-v2/schermen/m9ce/` (390 px, licht en Extra duidelijk 200 %).
