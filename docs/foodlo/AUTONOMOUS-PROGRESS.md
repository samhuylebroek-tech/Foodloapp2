# Autonome voltooiingsmissie Foodlo V2 — voortgang

Branch `claude/sleepy-euler-eghoc3` (draft-PR #1, nooit mergen). Alles getest tegen de nep-databank
(`npm run demo`); geen migratie uitgevoerd, geen echte sleutels, betalingen of AI.

## Modules
| Onderdeel | Stand | Commits |
|---|---|---|
| **M1 — Kernketen nieuwe gebruiker** | **Af** (2026-12-01/02) | 06580fa, 942fb5b, 96b05de, 8c4cbcf + afronding |
| **M2 — Allergieën persistent en gesynchroniseerd** | **Af in app-code** (2026-12-02); actief na 0009/0010 (+0028) op staging | zie commits M2 |
| **M3 — Eén intelligentielaag "Vraag Foodlo"** | **Af in app-code** (2026-12-02); taalhulp wacht op staging-sleutel | dc4e9e3, 59b12f8 + afronding |
| **M4 — Foodlo Capture volledig en eerlijk** | **Af in app-code** (2026-12-02); echte sites/AI/toestellen wachten op staging | zie commits M4 (lokaal) |
| M5 | Open | — |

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
- Ideeën uit de tabel `inspiration_recipes` tellen (nog) niet mee als plannerkandidaat; alleen de statische catalogus.
- Lijstinstelling, aanvulschakelaar en kennismaking staan op het toestel (geen migratie).
- Telefoonbrede volledige E2E-run niet herhaald in M1 (alleen gerichte specs); WebKit niet beschikbaar.
- M2: een venster dat open staat sluit als je allergieën intussen op een ander toestel veranderen
  (bewust: veiligheid boven gemak). De nep-databank kent geen realtime: synchronisatie = opnieuw laden
  bij terugkeer/elke 2 min. Echte twee-toestellen-test op staging nog niet gedaan.
- M2: kopregel "toestemming van …" kan bij 200 % nog midden in een woord afbreken (smal kader naast het slot).
- M3: `voorAI` is streng (A-054): vragen met "pasta", "brood" e.d. bereiken een taalmodel nooit.
- M3: het gesprek leeft per sessie (niet bewaard na herladen); vervolgvragen werken binnen één bezoek.
- M3: recept aanpassen op een recept uit de Foodlo-keuken vraagt eerst te bewaren; makerrecepten gaan wel (kopie).
- M4: meerdere foto's kosten één keer "foto lezen" (A-057); gedeelde foto komt niet mee via het deelmenu (A-056);
  spraak in Chrome gaat via Google (A-058, privacy-review). Gescande PDF's worden niet op het toestel gelezen.
