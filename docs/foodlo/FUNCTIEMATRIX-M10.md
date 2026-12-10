# Functiematrix M10 — wat bestaat er echt, hoe zeker, en wat nog?

**Datum:** 10 december 2026 · **Code:** `claude/sleepy-euler-eghoc3` op 869fe02 (= v2/dev na PR #5) + M10-A-commit
**Bron van de status:** de code, de migraties en de tests van vandaag — niet de oudere documenten. Waar M9 iets
anders zei, wint de code (correcties in §1).
**Masterplan:** alleen de samenvatting `MASTER-M10.md` was beschikbaar, niet de volledige tekst van DEEL 3–8.
De groepering hieronder volgt daarom de opsomming in de opdracht: **DEEL 3 A–G** = recepten, ontdek, planner,
voorraad, kookstand, gezin, account/privacy (fase M10-B) · **DEEL 4 A–H** = productcatalogus, matching met
verpakkingen, budget per winkel, budgetmenu, goedkoopste menu's, meerdere winkels met levering/minimum,
providerarchitectuur + contracttests, overdrachtflow (fase M10-C) · **DEEL 5** AI · **DEEL 6** creators/community ·
**DEEL 7** partners · **DEEL 8** mobiel/toegankelijkheid. Ontbreekt er een eis uit de volledige tekst, dan hoort
die als nieuwe rij bij het juiste deel (aanname, niet gecontroleerd).

## Statussen en kolommen
| Code | Betekenis |
|---|---|
| **A** | Afgewerkt en bewezen (unit + E2E of PGlite; in de demo, en in productie waar Prod. = ja) |
| **B** | Gebouwd, onvoldoende getest (alleen unit, alleen testpagina's, of niet op een echt toestel) |
| **C** | Gedeeltelijk gebouwd |
| **D** | Alleen testmodus (testprovider, verzonnen gegevens, overal gelabeld) |
| **E** | Alleen ontwerp of document |
| **F** | Ontbreekt |
| **G** | Extern geblokkeerd (winkel, betaalprovider, toestel, licentie, sleutel) |
| **H** | Wacht op toestemming van de eigenaar (beslissing, niet techniek) |

- **St.** gaat over de code en het bewijs. Of het in productie werkt, staat apart in **Prod.**: *ja* · *na 00xx* =
  app-code klaar, maar de tabel bestaat in productie pas na dat niet-uitgevoerde voorstel (tot dan
  `useModuleBeschikbaar`: "wordt binnenkort geactiveerd" of terugval op het toestel) — dat is altijd ook **H**
  (migraties vragen toestemming) · *nee* = testmodus of niet aangesloten · *—* = niet van toepassing.
- **Prio:** P0 veiligheid/correctheid · P1 kernstroom · P2 belangrijk · P3 verfijning.
- **Afh.:** waar het op wacht (migratie, ander item, extern).
- **Acceptatietest:** bestaand bestand, of "te schrijven: …".
- **Bewijs ≠ claim:** een E2E bewijst het gedrag tegen de nep-Supabase; PGlite bewijst de SQL op een lokale
  PostgreSQL; niets hier bewijst productie of een echte winkel.

## 0. Basismeting 10 december 2026 (echte exitcodes, op 869fe02)
| Controle | Commando | Uitkomst | Exit |
|---|---|---|---|
| Types | `npx tsc --noEmit -p .` | 0 fouten | 0 |
| Unit | `npx vitest run` | 147 bestanden, 1774 tests geslaagd (15,3 s) | 0 |
| Build | `npx vite build` | geslaagd | 0 |
| Lint-ratchet | `node scripts/lint-ratchet.mjs origin/v2/dev` | "Geen gewijzigde bronbestanden" (0 ✗) | 0 |
| Databankregels | `node tests/rls/alles.mjs` zonder `PGLITE_DIR` | stopt: "Zet PGLITE_DIR" (8/48) — omgevingsfout, geen regressie | 1 |
| Databankregels | `PGLITE_DIR=<pglite> node tests/rls/alles.mjs` | 48/48 zoals verwacht | 0 |
| E2E rook | `playwright test kernflow scenario-01-nieuwe-gebruiker --project=telefoon` | 1 geslaagd (scenario-01; kernflow is op `telefoon` uitgesloten in de config) | 0 |
| E2E rook | `playwright test kernflow --project=mobiel-360` | 21 geslaagd (1,8 min) | 0 |
| **Na M10-A-wijzigingen** | `PGLITE_DIR=… node tests/rls/alles.mjs` | **49/49** (nieuw: `gezin-uitnodigen-0032.mjs` 131/131; migratierepetitie "volledig" neemt 0032 mee, down = beginstand) | 0 |
| | `playwright test scenario-05 gezin-leden scenario-08 --project=telefoon --project=desktop` (na aanpassing nep-RPC's) | 16 geslaagd (2,3 min) | 0 |

## 1. Correcties op M9 (de code zegt iets anders)
| M9 zei | Werkelijkheid (M10-A) | Gevolg |
|---|---|---|
| `zoek_gebruiker`, `nodig_gezinslid`, `accepteer_gezin` "staan niet in de repo-migraties" (G-05, scenario 5) | Ze staan in **`drizzle/migrations`** (0007 → 0011 → 0012 voor zoeken, 0024 voor uitnodigen/aanvaarden, rechten in 0014/0027). PGlite laadt die map. Alleen `supabase/migrations` heeft ze niet. Live definitie blijft onbekend (BUG-011) | BUG-264; voorstel **0032** maakt ze reproduceerbaar en strenger; nabootsing gelijkgetrokken |
| Kop van 0029: 0001 liep nooit "omdat `in_groep` niet bestaat" | `in_groep(_user,_group)` bestaat (drizzle 0007/0024); 0001 loopt foutloos op PGlite. Echte valkuil: 0001 en 0029 maken allebei `stores` | BUG-265; regel "nooit 0001 én 0029" (§5) |
| §3: C 11, E 2, F 8, G 2, totaal 111 | Script over §2 van M9 telt nu G = 4 en A = 51, B = 35, D = 11 (§2.1b werd na de telling toegevoegd); C/E/F kloppen (11/2/8 = de **21** open punten) | §6 hieronder gebruikt de 21 zoals gevraagd |
| §3: "29 rijen hangen af van een migratie" | Na M9-D/E kwamen 0029–0031 erbij; in deze matrix: zie de telling in §8 | — |

---

## 2. DEEL 3 — Productafwerking (fase M10-B)

> **M10-C-aanvulling (10 dec 2026).** De volledige tekst van DEEL 3–8 (`MASTERPLAN-VOLLEDIG.md`) is nu nagelopen.
> Elke eis die nog geen eigen rij had, staat hieronder met het label *(M10-C)*. De status van die nieuwe rijen
> komt uit een zoektocht in de code (bestand gevonden of niet), **niet** uit een nieuwe test per rij — waar
> "B" staat, is dat dus een voorlopige inschatting die de fase van dat deel (M10-B/D/E) nog moet bewijzen.
> Letters DEEL 4: deze matrix gebruikt 4A–4H anders dan het masterplan. Omzetting: masterplan **B** = 4A,
> **C** = 4B, **D** = 4C + 4D, **E** = 4E, **F** = 4H, **G** = 4F, **H** = 4G; masterplan **A** (onderzoek per
> winkel) staat in `SUPERMARKT-INTEGRATIES.md`.

### 3A Recepten
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Handmatig invoeren, stap voor stap, voorbeeld | A | P1 | — | `RecipeForm.tsx`, `recepten.nieuw.tsx` | receptinvoer.spec, recept-beheer.spec | ja | AFGEWERKT EN BEWEZEN |
| Tekst plakken (zonder AI) + nakijken | A | P1 | — | `recept-tekst.ts`, `nakijken.ts`, `NakijkHulp.tsx` | recept-tekst.test, receptinvoer.spec, scenario-01 | ja | AFGEWERKT EN BEWEZEN |
| Link (JSON-LD, microdata, zonder AI) | B | P1 | echte sites op staging | `import.server.ts`, `capture/microdata.ts` | links.test, capture-bronnen.spec (testpagina's); te schrijven: staging-rooktest met 10 echte receptsites | ja | ONVOLDOENDE GETEST |
| Foto's (meerdere), tekst lezen op het toestel | B | P2 | echte toestellen (G) | `capture/foto.ts` (TextDetector) | foto.test, capture-bronnen.spec | ja (waar de browser het kan) | ONVOLDOENDE GETEST |
| Foto → recept met AI | G | P2 | AI-staging-sleutel | `ai.functions.ts` | recept-foto-test.test (testmodus) | nee | EXTERN GEBLOKKEERD |
| PDF en Word op het toestel | A | P2 | — | `capture/pdf-tekst.ts`, `docx-tekst.ts` | bestanden.test, capture-bronnen.spec | ja | AFGEWERKT EN BEWEZEN |
| Gescande PDF (beeld) | C | P3 | — | doorverwijzing naar foto-route | te schrijven: scan-PDF → "maak een foto"-uitleg | ja | NOG TE ONTWIKKELEN |
| YouTube | B | P2 | echte links (G) | `video-link.ts`, `link-zonder-ai.ts` | video-tijden.test, receptimport.test, recepten-alle-bronnen.test | ja | ONVOLDOENDE GETEST |
| TikTok | B | P2 | idem | `link-zonder-ai.ts` | links.test, capture-bronnen.spec | ja | ONVOLDOENDE GETEST |
| Instagram | B | P2 | idem | `link-zonder-ai.ts` | links.test, capture-bronnen.spec | ja | ONVOLDOENDE GETEST |
| Facebook | B | P3 | idem | `link-zonder-ai.ts` (bijschrift opkuisen) | recepten-alle-bronnen.test, receptimport.test (geen E2E) | ja | ONVOLDOENDE GETEST |
| Pinterest | B | P3 | idem | `link-zonder-ai.ts` | recepten-alle-bronnen.test (geen E2E) | ja | ONVOLDOENDE GETEST |
| Recept van een maker bewaren | A | P2 | 0008 | `makers*.ts`, `ReceptMakerDeel.tsx` | scenario-06, creator-m9.spec | na 0008 | WACHT OP TOESTEMMING |
| Nakijken vóór bewaren (niets stil overschreven) | A | P0 | — | `nakijken.ts`, `NakijkHulp.tsx` | receptinvoer.spec, scenario-01 | ja | AFGEWERKT EN BEWEZEN |
| Eenheden, Belgische maten | A | P2 | — | `ingredient/eenheden.ts`, `ingredienten.ts` | eenheden.test, ingredienten.test | ja | AFGEWERKT EN BEWEZEN |
| Porties schalen | A | P1 | — | `porties.ts` | porties.test, kringloop-m9.spec | ja | AFGEWERKT EN BEWEZEN |
| Stappen + hoeveelheden per stap | A | P2 | — | `stap-ingredienten.ts`, `recept-stappen.ts` | stap-ingredienten.test, recept-stappen.spec | ja | AFGEWERKT EN BEWEZEN |
| Foto en bron (link) bij het recept | A | P2 | — | `photos.ts`, `FotoKiezer.tsx`, `source_url` | recept-beheer.spec, receptinvoer.spec | ja | AFGEWERKT EN BEWEZEN |
| Duplicaten herkennen | A | P2 | — | `nakijken.ts` (dubbel), `inspiratie.ts` (zelfde titel) | recept-tekst.test, receptinvoer.spec | ja | AFGEWERKT EN BEWEZEN |
| Versies + dupliceren | A | P2 | — | `recept-versies.ts`, `recepten.$id_.bewerken.tsx` | recept-versies.test, receptversies.spec | ja | AFGEWERKT EN BEWEZEN |
| Collecties | B | P2 | 0008 | `collecties.ts`, `verzamelingen.$id.tsx` | collecties.test, m7-restpunten.spec | na 0008 | ONVOLDOENDE GETEST |
| Favorieten, filters, bibliotheek | A | P1 | — | `gerechten.tsx`, `zichtbare-eigenaren.ts` | recepten-bronnen.spec, recepten-zichtbaarheid.spec | ja | AFGEWERKT EN BEWEZEN |
| Apparatuur/vereisten zelf aanpassen | C | P3 | 0013 | `ReceptApparatuur.tsx` | te schrijven: E2E vereisten bewaren na 0013 | na 0013 | NOG TE ONTWIKKELEN |
| Voedingswaarden | A | P3 | — | `Voedingswaarden.tsx`, `voeding.ts` | voeding.test | ja | AFGEWERKT EN BEWEZEN |
| Deelmenu → Foodlo (share target) | B | P2 | Android-toestel (G) | `routes/api/delen.ts`, `capture/delen.ts` | delen.test, scenario-09 | ja (Android-PWA) | ONVOLDOENDE GETEST |
| Inspreken | B | P3 | privacytekst (A-058) | `capture/spraak.ts` | spraak.test, capture-bronnen.spec | ja | ONVOLDOENDE GETEST |

### 3B Ontdek
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Ontdek, thema's, seizoen | A | P2 | — | `inspiratie.*`, `themas.ts`, `seizoen-producten.ts` | themas.test, seizoen-ontdek.spec | ja | AFGEWERKT EN BEWEZEN |
| Startcatalogus (66 recepten) | A | P1 | beeldrecht foto's (H) | `startcatalogus-data.ts` | startcatalogus.test, veiligheid.spec | ja | AFGEWERKT EN BEWEZEN |
| Zoeken (tikfouten, echte resultaten) | A | P1 | — | `zoeken.ts` | zoeken.test | ja | AFGEWERKT EN BEWEZEN |
| Makers ontdekken, Volgend-feed | A | P2 | 0008 | `makers.index.tsx`, `VolgendFeed.tsx` | scenario-06, makers.spec | na 0008 | WACHT OP TOESTEMMING |
| Gesponsorde plek (gelabeld) | A | P2 | 0011/0022 | `GesponsordPlek.tsx` | m9e-gesponsord.spec, partner-portaal.spec | na 0011/0022 | WACHT OP TOESTEMMING |
| Allergie/dieet filtert alles hard | A | P0 | — | `veiligheid.ts` | veiligheid.test, veiligheid.spec | ja | AFGEWERKT EN BEWEZEN |
| "Vind ik leuk" (apart, met moderatie, telling alleen als totaal) | A (demo + PGlite) *(M10-B)* | P2 | voorstel **0033** (niet uitgevoerd, H) | `lib/likes.ts`, `makers/VindIkLeuk.tsx`, `migratie-voorstel/0033_likes.*` | likes.test (3), PGlite likes-0033 (36/36) + definer-negatief-e03, m10b-likes.spec (telefoon/360/390/desktop); zonder tabel: niets, pagina werkt | na 0033 | WACHT OP TOESTEMMING |
| Snelle gerechten (filter op tijd) *(M10-C)* | B | P2 | — | `ReceptKiezer.tsx`, `inspiratie.ts` | te schrijven: E2E filter "snel" op Ontdek | ja | ONVOLDOENDE GETEST |
| Vegetarisch en veganistisch *(M10-C)* | B | P1 | — | `dieet.ts`, `kennismaking.ts`, `inspiratie.ts` | dieet.test, veiligheid.test (geen eigen Ontdek-E2E vegan) | ja | ONVOLDOENDE GETEST |
| Budgetgerechten op Ontdek *(M10-C)* | B | P2 | — | `routes/budget.tsx` (Goedkope recepten), themas | scenario-02 | ja | ONVOLDOENDE GETEST |
| Persoonlijke aanbevelingen *(M10-C)* | B | P2 | — | `planner/engine.ts`, `VanavondVoorstellen.tsx` | planner.test | ja | ONVOLDOENDE GETEST |
| Nieuwe en populaire recepten *(M10-C)* | A | P3 | 0033 + 0035 | **M10-D:** "Populair" op Ontdek (`populair.ts`, `PopulairRij.tsx`): rpc `populaire_recepten` (≥ 5 likes, nooit wie), harde filter allergie/dieet (veiligheid.ts) met uitleg; zonder functie geen rij. "Nieuw" = Volgend-feed | populair.test, m10d-populair.spec (telefoon/360/390/desktop), likes-populair-0035.mjs | na 0033/0035 | WACHT OP TOESTEMMING |

### 3C Planner
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Week plannen uit 3 bronnen | A | P1 | makers na 0008 | `planner/engine.ts`, `bronnen.ts` | planner.test, bronnen.test, nieuwe-gebruiker-volledig.spec | ja | AFGEWERKT EN BEWEZEN |
| Je eerste week (allergieveilig) | A | P1 | — | `eerste-week.ts` | eerste-week.test, scenario-01 | ja | AFGEWERKT EN BEWEZEN |
| Variatie, seizoen, weer (testadapter) | A / D | P2 | weerlicentie (G) | `variatie-weken`, `weer-seizoen.ts`, `weer-bron.ts` | variatie-weken.test, weer-bron.test | ja (weer: nee) | EXTERN GEBLOKKEERD |
| Meerdere weken ("plan ook de week erna") | A | P2 | — | `week-samenstellen.tsx` | m9c-meer-weken.spec | ja | AFGEWERKT EN BEWEZEN |
| Mee-eters per maaltijd (allergie per lid) | A | P0 | 0010 | `maaltijd-eters.ts` | maaltijd-eters.test, mee-eters-veilig.spec | na 0010 | WACHT OP TOESTEMMING |
| Planprofiel op het account | B | P2 | 0013 | `planner/profiel.ts` | planprofiel.mjs | na 0013 | ONVOLDOENDE GETEST |
| Laat Foodlo kiezen / Vul aan | A | P2 | — | `laat-kiezen.ts`, `VulAan.tsx` | laat-kiezen.test, week-vul-aan.spec | ja | AFGEWERKT EN BEWEZEN |
| Restjes inplannen | B | P2 | 0019 | `intelligentie/restjes*.ts` | restjes.test, restjes.spec, scenario-07 | na 0019 | ONVOLDOENDE GETEST |
| Ontbijt, lunch, avondeten *(M10-C)* | A *(M10-B)* | P2 | — | `meal_type`, `week-samenstellen.tsx` (+ Ontbijt/+ Middageten), `budget-overzicht.ts` | budget-overzicht.test, m10b-planner.spec "ontbijt naast het avondeten" (meal_type = ontbijt in de databank) | ja | AFGEWERKT EN BEWEZEN |
| Tijd en kookervaring, apparatuur *(M10-C)* | B | P2 | 0013 | `KeukenProfiel.tsx`, `planner/engine.ts` | planner.test | na 0013 | ONVOLDOENDE GETEST |
| Restjesdagen *(M10-C)* | B | P2 | 0019 | `SlimmePlanner.tsx`, `intelligentie/restjes.ts` | restjes.test | na 0019 | ONVOLDOENDE GETEST |
| Budget en voorraad als signaal *(M10-C)* | A | P2 | — | `planner/engine.ts` (M10-B: `houdBinnenBudget` = harde grens in de planner, eerlijk "lukt niet"), `budgetmenu.ts` | planner.test (+4 M10-B), budgetmenu.test, scenario-11, m10b-planner.spec (onhaalbaar + krap budget) | ja | AFGEWERKT EN BEWEZEN |
| Gerechten vervangen + ongedaan maken *(M10-C)* | A *(M10-B)* | P1 | — | `kringloop-db.ts` (`herstel`), `WeekmenuVoorstel.tsx`, `SlimmePlanner.tsx` ("Zet terug" per wissel, budgetstap terugzetten) | kringloop-m9.spec, m10b-planner.spec ("Zet terug", "Zet terug zoals het was"), m10b-budget-plannen.spec (Ongedaan maken) | ja | AFGEWERKT EN BEWEZEN |

### 3D Voorraad
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Voorraad (3 niveaus, zoeken) | A | P1 | — | `voorraad.tsx`, `voorraad-match.ts` | voorraad-match.test, voorraad.spec | ja | AFGEWERKT EN BEWEZEN |
| Plek (koelkast/diepvries/kast) | B | P3 | 0020 | `voorraad-plek.ts` | voorraad-plek.test, PGlite voorraad-plek.mjs | na 0020 | ONVOLDOENDE GETEST |
| Houdbaarheid / Gebruik eerst | A (demo) *(M10-B)* | P2 | 0007 | `gebruik-eerst.ts` | gebruik-eerst.test, houdbaarheid.spec, m10b-eerst-op.spec ("Al 5 dagen in huis" = richtwaarde, "Gebruik eerst") | na 0007 | WACHT OP TOESTEMMING |
| Niet opnieuw kopen wat je hebt | A | P1 | — | `ingredient/behoefte.ts` | kringloop-m9.spec, scenario-07 | ja | AFGEWERKT EN BEWEZEN |
| Klaar met winkelen → voorraad | A | P1 | — | `intelligentie/na-winkelen.ts` | na-winkelen.test, scenario-07 | ja | AFGEWERKT EN BEWEZEN |
| Aftrekken na koken | A | P2 | — | `koken/voorraad-aftrek.ts` | kwaliteit-20.spec nr. 10 | ja | AFGEWERKT EN BEWEZEN |
| Toevoegen via streepjescode / kasticket | F | P3 | OFF-akkoord (G) voor productinfo | (scanner bestaat voor klantenkaarten) | te schrijven: barcode → product (testadapter) | — | NOG TE ONTWIKKELEN |
| Hoeveelheden en eenheden in de voorraad *(M10-C)* | B | P2 | — | `voorraad.tsx`, `ingredient/eenheden.ts` | voorraad.spec | ja | ONVOLDOENDE GETEST |
| Bijna-op-signalen *(M10-C)* | A (demo) *(M10-B)* | P2 | 0020 | `voorraad-plek.ts`, `useAppMeldingen.ts`, `voorraad.tsx` | voorraad-plek.test, m10b-eerst-op.spec ("Bijna op" → één tik op de lijst, niet dubbel, ongedaan maken) | na 0020 | WACHT OP TOESTEMMING |
| Verbruik en voedselverspilling *(M10-C)* | C | P3 | — | `RestjesLijst.tsx`, `intelligentie/voorstel.ts` (geen verspillingsmeting) | te schrijven: verspilling-unit + E2E | ja | NOG TE ONTWIKKELEN |
| Automatisch "eerst op" voorstellen *(M10-C)* | A (demo) *(M10-B)* | P2 | 0007 | `gebruik-eerst.ts`, `GebruikEerstKaart.tsx` | gebruik-eerst.test, m10b-eerst-op.spec (aan + uit met "slimme voorstellen") | na 0007 | WACHT OP TOESTEMMING |

### 3E Kookstand
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Stappen, ingrediënten per stap, terug | A | P1 | — | `kookstand.ts`, `recepten.$id.tsx` | kookstand.test, kookstand.spec | ja | AFGEWERKT EN BEWEZEN |
| Timers | A | P2 | — | `KookTimers.tsx` | kookstand.spec | ja | AFGEWERKT EN BEWEZEN |
| Scherm blijft aan | B *(M10-B: getest, nog geen echt toestel)* | P3 | echte toestellen (G) | `native-scherm.ts` `houdSchermAan`/`laatSchermWeerSlapen` | native-scherm.test (5, nagebootste wakeLock + KeepAwake), m10b-koken-scherm.spec (met Wake Lock: aangevraagd + vrijgegeven; zonder: tip) | ja | ONVOLDOENDE GETEST |
| Stem (voorlezen/bedienen) | B *(M10-B: terugval bewezen)* | P3 | echte microfoon (G) | `capture/spraak.ts`, `SpraakBediening` | spraak.test, m10b-koken-scherm.spec (knop alleen met spraakherkenning; zonder: knoppen werken) | ja | ONVOLDOENDE GETEST |
| Waarschuwing mee-eter met allergie/dieet | A | P0 | 0010 | `veiligheid.ts`, `maaltijd-eters.ts` | scenario-05, mee-eters-veilig.spec | na 0010 | WACHT OP TOESTEMMING |
| Na het koken: sterren, notitie, "niet nu" | A / B | P2 | kookmomenten 0015 | `koken/kookmomenten.ts` | koken.test, na-het-koken.spec, kookmomenten.mjs | sterren ja; rest na 0015 | ONVOLDOENDE GETEST |
| Voortgang en hervatten *(M10-C)* | A *(M10-B)* | P2 | — | `NuKaart.tsx`, `KookTimers.tsx`, kookstand | kookstand.spec ("Verder koken bij stap 3" na herladen; bestond al, in M10-B opnieuw gedraaid) | ja | AFGEWERKT EN BEWEZEN |
| Porties in de kookstand *(M10-C)* | A | P2 | — | `porties.ts` | porties.test, kookstand.spec | ja | AFGEWERKT EN BEWEZEN |
| Restjes registreren, voorraad bijwerken mét bevestiging *(M10-C)* | B | P2 | 0019 | `koken/voorraad-aftrek.ts`, `RestjesVoorstel.tsx` | kwaliteit-20.spec nr. 10 | na 0019 | ONVOLDOENDE GETEST |

### 3F Gezin
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Gezin maken, link/QR, overdragen | A | P1 | — | `gezin.tsx`, `gezin.functions.ts` | rls-gezin.mjs, gezin-leden.spec | ja | AFGEWERKT EN BEWEZEN |
| Bestaande gebruiker zoeken en uitnodigen, aanvaarden/weigeren | A (demo + PGlite) | P1 | live definitie vergelijken (H) | `gezin.tsx`, `vrienden.index.tsx`, `gezin.functions.ts`; SQL: drizzle 0012/0024 + voorstel **0032** | scenario-05, PGlite `gezin-uitnodigen-0032.mjs` | ja (huidige versie); strengere versie na 0032 | AFGEWERKT EN BEWEZEN |
| Gedeeld weekmenu en gezinslijst | A | P1 | — | drizzle 0024, `lijst-sync.ts` | scenario-05, samenwerking.spec | ja | AFGEWERKT EN BEWEZEN |
| Lid met alleen-kijken (lijst) | C | P0 | 0018 + 0025 (BUG-163/164) | 0018/0025 | gezinslijst-kijker.mjs, privacy-0025.mjs | na 0018/0025 | NOG TE ONTWIKKELEN |
| Leden zonder account, allergie per lid | B | P0 | 0010 | `maaltijd-eters.ts`, `voeding-db.ts` | huishouden-voeding.mjs, mee-eters-veilig.spec | na 0010 | ONVOLDOENDE GETEST |
| Lid koppelen aan account | B | P2 | 0027 | `gezin-dubbel.ts` | gezin-dubbel.test, lid-koppelen-0027.mjs | na 0027 | ONVOLDOENDE GETEST |
| Taken ("wie haalt wat"), conflicten, activiteit, meldingen | B | P2 | 0017 | `samenwerking/*` | conflict.test, verdelen.test, scenario-05 | na 0017 | ONVOLDOENDE GETEST |
| Realtime zonder herladen | C | P3 | — | Supabase realtime (gezinslijst) | te schrijven: twee-toestellen-spec met realtime op staging | ja (deels) | NOG TE ONTWIKKELEN |
| Rechten per lid *(M10-C)* | C | P0 | 0018/0025 | `gezin.tsx`, rollen | rls-gezin.mjs | na 0018/0025 | NOG TE ONTWIKKELEN |
| Wie kookt / wie winkelt *(M10-C)* | A | P2 | 0017 + 0034 | "wie haalt wat" per lijstitem (samenwerking.spec); **M10-D:** "wie kookt" per maaltijd (`wie-kookt.ts`, `useWieKookt`, `KokKeuze` in "Wie eet mee?", "Kookt: X" op de weekkaart), met "Ongedaan maken"; zonder kolom op dit toestel | wie-kookt.test, m10d-wie-kookt.spec (4 projecten), wie-kookt-0034.mjs (rechten via trigger) | ja (toestel) · na 0034 (account) | AFGEWERKT EN BEWEZEN |
| Conflictafhandeling *(M10-C)* | A (demo) *(M10-B)* | P2 | 0017 | `samenwerking/conflict.ts` | conflict.test, samenwerking.spec "tegelijk dezelfde dag veranderen" (keuze, Zet de mijne + ongedaan, Houd die van Jan; nooit stil overschreven) | na 0017 | WACHT OP TOESTEMMING |

### 3G Account en privacy
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Registreren, aanmelden, wachtwoord herstellen | A | P1 | — | `aanmelden.tsx`, `wachtwoord-herstellen.tsx` | aanmelden.spec, wachtwoord-herstellen.spec, scenario-01 | ja | AFGEWERKT EN BEWEZEN |
| Sociale login | B | P3 | echte provider (G) | `integrations/lovable`, `aanmelden.tsx` | (niet getest) | ja | ONVOLDOENDE GETEST |
| Tweestapsverificatie beheer (aal2) | C | P0 | servervariabele `FOODLO_MFA_AFDWINGEN` (H) | `mfa-beleid.ts`, `admin.functions.ts` | admin-mfa-server.test, eigenaar-beveiliging.spec | ja (afdwingen uit) | NOG TE ONTWIKKELEN |
| Export (AVG) | A | P1 | — | `avg-export.server.ts` (M10-B: + eigen likes, na 0033) | avg-export.test (+ alleen eigen like), avg-export.spec | ja | AFGEWERKT EN BEWEZEN |
| Account verwijderen | A | P0 | — | `account-opruimen.server.ts` | account-verwijderen.spec, account-verwijderen.mjs | ja | AFGEWERKT EN BEWEZEN |
| Toestemmingen, sessies | B | P1 | 0025 | `privacy/*` | toestemmingen.test, sessies.test, privacy-0025.mjs | na 0025 | ONVOLDOENDE GETEST |
| Gegevensregister (welke tabel, waarom) | A | P1 | — | `privacy/gegevens-register.ts` | gegevens-register.test, account-verwijderen.mjs | ja | AFGEWERKT EN BEWEZEN |
| Bewaartermijnen | E / B | P1 | 0003/0003b | voorstellen | bewaartermijnen*.mjs | na 0003/0003b | NOG TE ONTWIKKELEN |
| E-mail (welkom, meldingen) | C | P2 | aanbieder kiezen (H) | `mail.server.ts`, `email-templates` | (geen) | ja (Lovable) | NOG TE ONTWIKKELEN |
| Web push | B | P3 | — | `webpush.server.ts` | webpush.server.test | ja | ONVOLDOENDE GETEST |
| Vertalingen | C | P3 | professioneel nalezen (H) | `vertaal.functions.ts` (machinevertaling) | (geen) | ja | NOG TE ONTWIKKELEN |
| Profiel en instellingen, voedingsvoorkeuren, allergieën *(M10-C)* | A | P0 | — | `instellingen*.tsx`, `kennismaking.ts`, `veiligheid.ts` | veiligheid.test, scenario-01 | ja | AFGEWERKT EN BEWEZEN |
| Privacy-instellingen *(M10-C)* | B | P1 | 0025 | `privacy/*` | toestemmingen.test | na 0025 | ONVOLDOENDE GETEST |
| Synchronisatie tussen toestellen *(M10-C)* | C | P2 | 0013/0030 | account waar de tabel bestaat, anders op het toestel (`useWeekbudget`, `useEigenPrijzen`) | budget-bron.test | na 0013/0030 | NOG TE ONTWIKKELEN |

---

## 3. DEEL 4 — Supermarkt (fase M10-C)

### 4A Productcatalogus
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Eigen ingrediëntenlijst (catalogus voor de lijst) | A | P2 | — | `catalogus.ts`, `CatalogusSheet.tsx` | catalogus.test, lijst.spec | ja | AFGEWERKT EN BEWEZEN |
| Productcatalogus met echte winkelproducten | D | P1 | winkelpartner (G) | `TestSupermarktProvider` (12 verzonnen producten) | matching.test, scenario-03 | nee | EXTERN GEBLOKKEERD |
| Productinfo via Open Food Facts | G | P3 | akkoord + jurist (ODbL) | `adapters/open-food-facts.ts` (uit) | adapters.test (fixtures) | nee | EXTERN GEBLOKKEERD |
| Catalogusmodel (merk, huismerk, verpakking, prijs per eenheid, promotie, allergenen, bron, laatste controle; actueel/oud/richt/eigen/schatting) *(M10-C)* | B | P1 | echte productbron (G) | `supermarkt/catalogus-model.ts` | catalogus-model.test (6) | nee (geen echte bron) | ONVOLDOENDE GETEST |
| Eigen producten/merken/sjablonen (0001) | E | P3 | 0001 zonder `stores` | voorstel 0001 | te schrijven: PGlite 0001-sjablonen | — | NOG TE ONTWIKKELEN |

### 4B Matching met verpakkingen
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Juiste verpakking, aantallen, overschot, prijs per verpakking en per gebruikte hoeveelheid, totaal; alternatieven (300 g tomaten, 1 l melk, 250 g kip, 2 uien) *(M10-C)* | B | P1 | echte verpakkingen (G) | `matching.ts` `kiesVerpakking`/`alternatievenVoor`/`matchTotaal` | matching-m10.test (13), BUG-268 | nee (testassortiment) | ONVOLDOENDE GETEST |
| Lijstregel → product (synoniemen, voorkeur, per kilo) | D | P1 | productbron (G) | `supermarkt/matching.ts`, `mandje.ts` | matching.test, scenario-03, m10e-scenario-acceptatie (scenario 6: lijst → keuze → mandjeregels in de databank) | nee | EXTERN GEBLOKKEERD |
| Verpakkingen rekenen ("2 × 500 g"), overschot | B | P2 | echte verpakkingen per product | `ingredient/verpakking.ts`, `mandje.ts` `aantalVoor` | mandje.test, ingredient.test, m10e-scenario-acceptatie (scenario 6) | ja (gangbare verpakkingen) | ONVOLDOENDE GETEST |
| Niet gevonden apart tonen | D | P1 | — | `mandje.tsx` | scenario-10 | nee | EXTERN GEBLOKKEERD |

### 4C Budget per winkel
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Prijslabels met bron en tijdstip | A | P0 | — | `prijzen/herkomst.ts`, `PrijsLabel.tsx` | herkomst.test, scenario-02/03/04, m10e-scenario-acceptatie (scenario 21: na 100 dagen "Oudere prijs") | ja | AFGEWERKT EN BEWEZEN |
| Eigen prijs per winkel ("Wat kostte dit?") | B | P1 | 0030 | `prijzen/eigen.ts`, `useEigenPrijzen` | eigen.test, scenario-04/10 | na 0030 | ONVOLDOENDE GETEST |
| Weekbudget (één bron, keuze bij verschil) | A | P1 | account na 0013 | `budget-bron.ts`, `BudgetKeuze` | budget-bron.test, scenario-10 | ja (toestel) | AFGEWERKT EN BEWEZEN |
| Budgetoverzicht, echt uitgegeven, vorige weken | B | P2 | 0014/0030 | `routes/budget.tsx`, `budget-overzicht.ts` | budget-overzicht.test, scenario-02, m9c-budgetgeschiedenis.spec | ja (richtprijzen) | ONVOLDOENDE GETEST |
| Budget **per winkel** (zelfde menu, elke winkel apart) | B | P2 | eigen/gemelde prijzen | `budgetmenu.ts`, `vergelijk.ts` | budgetmenu.test, scenario-11 | na 0030 | ONVOLDOENDE GETEST |

### 4D Budgetmenu
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| "Maak mijn week goedkoper" (richtprijzen, allergie hard) | A | P1 | — | `planner/engine.ts`, assistent `acties.ts` | planner.test, week-assistent.spec, scenario-02 | ja | AFGEWERKT EN BEWEZEN |
| Menu binnen een opgegeven budget samenstellen (week/dag/maaltijd/persoon, harde grens, "lukt niet" eerlijk) | A | P1 | — | `prijzen/budgetmenu.ts`, `BudgetMenuGenerator.tsx` op /budget | budgetmenu.test (13), scenario-11 (telefoon/desktop/mobiel-390) | ja (richt/eigen/test, gelabeld) | AFGEWERKT EN BEWEZEN |

### 4E Goedkoopste menu's
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Goedkope recepten met filters | B | P2 | — | `routes/budget.tsx` | scenario-02 | ja (richtprijzen) | ONVOLDOENDE GETEST |
| Goedkoopste week per winkel (eigen prijzen, ≥ 70 % per winkel, nooit test naast echt) | B | P2 | eigen prijzen 0030; echte winkelprijzen (G) | `budgetmenu.ts` `goedkoopsteMenuPerWinkel`, /budget | budgetmenu.test, scenario-11 (sectie getoond; winnaar hangt af van dekking) | na 0030 | ONVOLDOENDE GETEST |

### 4F Meerdere winkels, levering, minimum
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Voorkeurswinkel, levering, minimum (zelf ingevuld) | B | P2 | 0029 | `useMijnWinkels`, `mijn-winkels.ts` | scenario-04, winkels-prijzen.mjs | na 0029 | ONVOLDOENDE GETEST |
| Winkels vergelijken (eerlijk, ≥ 70 %) | B | P1 | 0029/0030 | `prijzen/vergelijk.ts`, `vergelijken.tsx` | vergelijk.test, scenario-04 | na 0030 | ONVOLDOENDE GETEST |
| Aanpakken naast elkaar: alles bij één, voorkeur, goedkoopste, per product, per afdeling, met levering/minimum *(M10-C)* | A | P2 | 0029 voor levering op het account | `prijzen/winkel-strategie.ts`, `WinkelStrategieen.tsx` op /vergelijken | winkel-strategie.test (4), scenario-12 (3 projecten) | na 0029 | WACHT OP TOESTEMMING |
| Lijst verdelen over winkels (met ongedaan maken) | B | P2 | 0017 | `samenwerking/verdelen.ts`, `vergelijken.tsx` | verdelen.test, scenario-04 | na 0017 | ONVOLDOENDE GETEST |
| Afdelingsvolgorde gedeeld in het gezin | B | P2 | 0029 | `useGedeeldeVolgorde` | winkels-prijzen.mjs | na 0029 | ONVOLDOENDE GETEST |
| Echte leveringskosten/tijdsloten van de winkel | G | P3 | winkelpartner | — | — | nee | EXTERN GEBLOKKEERD |

### 4G Providerarchitectuur + contracttests
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| `SupermarktProvider` (lokaal + test), schermen via `kiesSupermarkt()` | A | P1 | — | `supermarkt/provider.ts` | provider.test, lijst-specs | ja | AFGEWERKT EN BEWEZEN |
| Adaptercontract (OFF, Open Prices, winkels) | B | P2 | — | `adapters/contract.ts`, `adapters/*.ts` (uit) | adapters.test (fixtures) | nee | ONVOLDOENDE GETEST |
| Contracttests tegen een nagebootste partner-API (fouten, time-out, 429, gedeeltelijk, logging zonder persoonsgegevens) | A | P1 | — | `adapters/contract.ts` `haalJson` | contract-server.test (echte lokale HTTP-server) | — | AFGEWERKT EN BEWEZEN |
| Echte partner server-side | G | P1 | contract | — | — | nee | EXTERN GEBLOKKEERD |

### 4H Overdrachtflow
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Kopiëren, delen, afdrukken, "Open de webwinkel" | A | P1 | — | `LijstOverdragen.tsx`, `overdracht.ts`, `MeenemenSheet.tsx` | overdracht.test, scenario-03, scenario-09 | ja | AFGEWERKT EN BEWEZEN |
| Zoeklinks per product | C | P3 | zoek-URL's nakijken (`zoekNagekeken: false`) | `supermarkt/winkels.ts` | te schrijven: per winkel gecontroleerd met datum | ja (gemarkeerd) | NOG TE ONTWIKKELEN |
| Jumbo-link waarschuwt "Nederlandse webshop" | A | P3 | — | `supermarkt/winkels.ts`, `LijstOverdragen.tsx` | winkels.test, scenario-12 | ja | AFGEWERKT EN BEWEZEN |
| Testmandje (nooit "besteld") + geschiedenis | D | P1 | 0024 | `routes/mandje.tsx`, `mandje-geschiedenis.ts` | scenario-03/10, fase7-agenten.spec | nee | EXTERN GEBLOKKEERD |
| Bestelstatus: "bevestigd" onmogelijk in deze build (`BEVESTIGING_MOGELIJK = false`) *(M10-C)* | A | P0 | — | `supermarkt/bestelstatus.ts` | bestelstatus.test, scenario-12, m10e-scenario-acceptatie (scenario 23, ook met vervalste status) | ja | AFGEWERKT EN BEWEZEN |
| Officiële checkout + bevestiging "geplaatst" | G | P1 | winkelpartner | — | — | nee | EXTERN GEBLOKKEERD |

---

## 4. DEEL 5–8

### DEEL 5 — AI (fase M10-D)
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Vraag Foodlo, intentlaag zonder AI (terugval) | A | P1 | — | `assistent/intentie.ts`, `acties.ts` | intentie.test, vraag-foodlo.spec | ja | AFGEWERKT EN BEWEZEN |
| Taalmodel-adapter + kostrem + dagbudget | D | P2 | AI-staging-sleutel (G) | `assistent/taalmodel.ts`, `kostrem.ts` | vraag-foodlo.test (nagebootst), kostrem.test | nee | EXTERN GEBLOKKEERD |
| Privacylaag (geen gezondheid/allergie naar externe AI) | A | P0 | — | `ai/privacy.ts` (`voorAI`) | privacy.test, weer-privacy.test | ja | AFGEWERKT EN BEWEZEN |
| Cache / hergebruik | B | P2 | — | `ai/vraag-cache.ts`, credit-engine (drizzle 0002) | credits.server.test | ja | ONVOLDOENDE GETEST |
| Credits, gratis limiet | A | P1 | — | `credits.*` | credits.server.test | ja | AFGEWERKT EN BEWEZEN |
| Gebruik meten per gebruiker/dag | B | P2 | 0024 | `ai/gebruik-log.ts`, `instellingen_.ai-gebruik.tsx` | gebruik-log.test, ai-gebruik-mandjes.mjs | na 0024 | ONVOLDOENDE GETEST |
| Toestemming voor AI | B | P1 | 0025 | `privacy/ai-toestemming.ts` | toestemmingen.test | na 0025 | ONVOLDOENDE GETEST |
| Beheer: AI-kosten en -acties zien | A | P2 | — | `beheer.ai*.tsx`, `beheer.kosten.tsx` | beheer-rechten.spec | ja | AFGEWERKT EN BEWEZEN |
| AI-architectuurdocument up-to-date | A | P2 | — | `docs/foodlo/AI_ARCHITECTURE.md` (sectie "M10-D — Echte stand"), `ai/register.ts` (15 taken) | register.test (bron ↔ register), uitgaand-privacy.test | — | AFGEWERKT EN BEWEZEN |
| Elke AI-uitvoer door veiligheid.ts vóór tonen *(M10-D, BUG-274)* | A | P0 | — | `filterAntwoordVoorEters`, `ideeTitelToegelaten`, `toetsVervangers` | register.test (bronscan + gedrag), uitgaand-privacy.test (payload zonder gezondheid/namen, time-out) | ja | AFGEWERKT EN BEWEZEN |
| Allergie nooit door AI beslist | A | P0 | — | `veiligheid.ts` (deterministisch) | veiligheid.test, dode-code.test | ja | AFGEWERKT EN BEWEZEN |
| Ingrediënt vervangen, porties aanpassen, kookvragen, recept uitleggen *(M10-C)* | B | P2 | — | `assistent/intentie.ts`, `acties.ts` | intentie.test | ja | ONVOLDOENDE GETEST |
| Budget optimaliseren via de assistent *(M10-C)* | A | P1 | — | `acties.ts` ("maak goedkoper"), `budgetmenu.ts` | planner.test, budgetmenu.test | ja | AFGEWERKT EN BEWEZEN |
| Rate limiting, maandlimieten, foutafhandeling *(M10-C)* | B | P1 | — | `kostrem.ts`, credits | credits.server.test | ja | ONVOLDOENDE GETEST |

### DEEL 6 — Creators en community (fase M10-D)
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Makerprofiel, foto, omslag, sociale links | A | P2 | 0008/0031 | `maker.tsx`, `makers-links.ts`, `maker-foto.ts` | makers-m9.test, creator-m9.spec | na 0008/0031 | WACHT OP TOESTEMMING |
| Publiceren + moderatie (goedkeuren/afwijzen met reden) | A | P1 | 0008/0021 | `moderatie.functions.ts` | scenario-06, moderatie.spec | na 0008/0021 | WACHT OP TOESTEMMING |
| Volgen + Volgend-feed | A | P2 | 0008 | `makers-feed.ts` | makers-feed.test, scenario-06 | na 0008 | WACHT OP TOESTEMMING |
| Statistiek voor de maker (< 5 = "minder dan 5") | A | P2 | 0031 | `makers-statistiek.ts` | makers-m9.test, maker-statistiek-0031.mjs | na 0031 | WACHT OP TOESTEMMING |
| Video met tijdcodes (link) | B | P3 | eigen video-opslag (E) | `video-tijden.ts` | video-tijden.test | na 0008 | ONVOLDOENDE GETEST |
| Community: "gemaakt"-foto, reacties, melden, blokkeren | B | P2 | 0021, opslagbucket | `ReceptCommunity.tsx` | community.spec, moderatie.spec | na 0021 | ONVOLDOENDE GETEST |
| Likes ("vind ik leuk") | A | P2 | voorstel 0033 | `likes.ts`, `VindIkLeuk.tsx` | likes.test, m10b-likes.spec, likes-0033.mjs | na 0033 | WACHT OP TOESTEMMING |
| Makerabonnement (testmodus) | D | P2 | betaalprovider + jurist (G) | `betalen/maker-abonnement*` | maker-abonnement.test, makers-abonnement.mjs | nee | EXTERN GEBLOKKEERD |
| Uitbetalingen, platformfee, omzetdeling | D | P2 | provider/KYC (G) | `betalen/fee.ts`, `beheer.uitbetalingen.tsx` | bcc.test, fase5-bcc.spec | na 0022 (testmodus) | EXTERN GEBLOKKEERD |
| Affiliate voor makers | D | P3 | beslissing (H) + jurist + netwerk (G) | `betalen/promoties.ts` (https, `rel=sponsored`, label "(test)", geen persoonsgegevens in de URL, commissieverdeling) — geen scherm | promoties.test; ontwerp in BETAALPROVIDER-EISEN.md | nee | EXTERN GEBLOKKEERD |
| Kortingscodes | D | P3 | beslissing (H) + provider (G) | `betalen/promoties.ts` (`pasKortingToe`: geldigheid, maximum, nooit < € 0, verdeling na korting) — geen scherm, geen opslag | promoties.test; ontwerp in BETAALPROVIDER-EISEN.md | nee | EXTERN GEBLOKKEERD |
| Specialisaties en bio *(M10-C)* | B | P3 | 0008 | `makers.ts`, `MakersRij.tsx` | makers-m9.test | na 0008 | ONVOLDOENDE GETEST |
| Reacties, delen *(M10-C)* | B | P2 | 0021 | `ReceptCommunity.tsx`, `ReceptDelen.tsx` | community.spec | na 0021 | ONVOLDOENDE GETEST |
| Bereik, weergaven, engagement *(M10-C)* | C | P3 | 0031 | `makers-statistiek.ts` (alleen totalen, < 5 verborgen) | maker-statistiek-0031.mjs | na 0031 | NOG TE ONTWIKKELEN |
| Merksamenwerkingen / gesponsorde recepten (label blijft bij kopie en delen) *(M10-C)* | A | P0 | 0011/0022 | `sponsor-herkomst.ts`, `GesponsordPlek.tsx` | sponsor-herkomst.test, m10-gesponsord-kopie.spec | na 0011/0022 | WACHT OP TOESTEMMING |
| Exclusieve recepten *(M10-C)* | D | P2 | betaalprovider (G) | `MakerAbonneren.tsx`, `MakerOnderdelen.tsx` | maker-abonnement.test | nee | EXTERN GEBLOKKEERD |
| Verificatie van makers *(M10-C)* | C | P2 | beslissing (H): criteria | badge (`MakerOnderdelen.tsx`), databank laat alleen beheer verifiëren (`bewaak_creator`, 0008) — **geen beheerscherm om te verifiëren** | makers.spec (badge), makers-community.mjs ("X maakt zichzelf niet geverifieerd") | na 0008 | NOG TE ONTWIKKELEN |

### DEEL 7 — Partners (fase M10-D)
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| Partnerportaal (profiel, team, producten, campagnes, rapportage) | D | P2 | 0011/0022 | `routes/partner.*` | partner-portaal.spec, partners.test | na 0011 (testmodus) | EXTERN GEBLOKKEERD |
| Gesponsord-label overal (Ontdek, recept, planner, lijst, winkelmodus) | A | P0 | 0011/0022 | `GesponsordPlek.tsx` | m9e-gesponsord.spec | na 0011/0022 | WACHT OP TOESTEMMING |
| Gesponsord-label blijft bij **kopiëren en delen** | A | P0 | — | `sponsor-herkomst.ts` (systeemtag op de kopie) | sponsor-herkomst.test, m10-gesponsord-kopie.spec | ja | AFGEWERKT EN BEWEZEN |
| **Consumentenscherm** voor toegestane partnerproducten | A | P2 | 0011 | **M10-D:** `/partners/<id>` (`partners.$id.tsx`): alleen geverifieerde partner + lopende campagne, label "Gesponsord · In samenwerking met …", allergie → geen producten (uitleg), dieet hard, "Zet op mijn lijst" pas na bevestiging, geen tracking; link "Meer van …" in de gesponsorde plek | partners-pagina.test, veiligheid-samenstelling.test (BUG-276), m10d-partners.spec (4 projecten) | na 0011 | WACHT OP TOESTEMMING |
| Sponsoring beïnvloedt veiligheid/rangschikking niet | A | P0 | — | `partners.ts`, `veiligheid.ts` | partners.test | ja | AFGEWERKT EN BEWEZEN |
| Merken en producten (partnerkant) *(M10-C)* | D | P2 | 0011 | `partners-db.ts` | partner-portaal.spec | na 0011 | EXTERN GEBLOKKEERD |
| Teamleden en rechten *(M10-C)* | D | P2 | 0011/0022 | `partners.ts`, `TeamUitnodigingen.tsx` | partners.test | na 0011/0022 | EXTERN GEBLOKKEERD |
| Facturatie en abonnementen *(M10-C)* | E | P3 | betaalprovider + jurist (G/H) | alleen ontwerp | — | — | NOG TE ONTWIKKELEN |
| Partners nooit toegang tot privégegevens *(M10-C)* | A | P0 | — | RLS, `partners-db.ts` | definer-negatief-e03.mjs, partners.test, **partner-sweep-m10d.mjs** (elke tabel, 20 met klantrijen, + negatieve controle), **m10d-partners.spec** (partner@foodlo.be, strikte leesregels: portaal + rechtstreekse REST leeg) | ja | AFGEWERKT EN BEWEZEN |

### DEEL 8 — Mobiel en toegankelijkheid (fase M10-E, doorlopend)
| Functie | St. | Prio | Afh. | Module | Acceptatietest | Prod. | Eindstatus (M10-E) |
|---|---|---|---|---|---|---|---|
| PWA, installeren, offline lijst, herstel | A | P1 | — | `installeren.tsx`, `offline-cache.ts` | scenario-09, m7-offline.spec, offline.spec | ja | AFGEWERKT EN BEWEZEN |
| WCAG 2.2 AA (axe), 200 %, Extra duidelijk, 44 px, geen horizontale scroll | A | P0 | — | designsysteem | a11y-m9.spec, a11y-m7-wcag22.spec, mobiel-breedtes.spec, a11y-m10e-hoofdroutes.spec (alle gebruikersroutes, M10-E) | ja | AFGEWERKT EN BEWEZEN |
| Echte schermlezer (VoiceOver/TalkBack) | G | P1 | toestellen (BUG-086) | — | handmatig protocol | — | EXTERN GEBLOKKEERD |
| Android (Capacitor) | C | P3 | toesteltest (G) | `android/` | — | — | NOG TE ONTWIKKELEN |
| iOS | F | P3 | beslissing app-shell (H) | geen `ios/` | — | — | NOG TE ONTWIKKELEN |
| Bundelgrootte | A | P2 | — | `scripts/bundelmeting.mjs` | bundelmeting (236,9 kB gzip in M9) | ja | AFGEWERKT EN BEWEZEN |
| Camera en foto's *(M10-C)* | B | P2 | echte toestellen (G) | `capture/foto.ts`, `KaartScanner.tsx` | foto.test | ja | ONVOLDOENDE GETEST |
| Delen naar Foodlo *(M10-C)* | B | P2 | Android (G) | `routes/api/delen.ts` | delen.test, scenario-09 | ja | ONVOLDOENDE GETEST |
| Push *(M10-C)* | B | P3 | — | `webpush.server.ts` | webpush.server.test | ja | ONVOLDOENDE GETEST |
| Wat nodig is voor echte iOS/Android-builds *(M10-C)* | E | P3 | beslissing (H) | `android/`; iOS ontbreekt | — · MOBILE_ARCHITECTURE.md §5 (M10-E) | — | EXTERN GEBLOKKEERD |
| Focus, foutmeldingen, formulieren *(M10-C)* | A | P0 | — | designsysteem | a11y-m9.spec, scenario-02/11 (foute invoer → melding) | ja | AFGEWERKT EN BEWEZEN |
| Prestaties en schermformaten *(M10-C)* | A | P2 | — | bundelmeting, projecten 360/390/768 | playwright-projecten | ja | AFGEWERKT EN BEWEZEN |

---

### Eindstatus na M10-E (10 dec 2026)
De kolom **Eindstatus (M10-E)** zet elke rij om naar de 6 statussen van het masterplan, met een vaste regel (script,
geen gevoel): zwakste letter telt · **A** + Prod. *ja* of *—* → AFGEWERKT EN BEWEZEN (demo/PGlite, niet productie) ·
**A** + Prod. *na 00xx* → WACHT OP TOESTEMMING (code klaar, tabel pas na een niet-uitgevoerd voorstel) · **A** + Prod.
*nee* → EXTERN GEBLOKKEERD · **B** → ONVOLDOENDE GETEST · **C/E/F** → NOG TE ONTWIKKELEN · **D/G** → EXTERN
GEBLOKKEERD · **H** → WACHT OP TOESTEMMING. Eén uitzondering met de hand: "Wat nodig is voor echte
iOS/Android-builds" is nu gedocumenteerd (MOBILE_ARCHITECTURE §5) maar vraagt een Android SDK, een Mac en
accounts → EXTERN GEBLOKKEERD. **AFGEWERKT EN OP STAGING GEVALIDEERD komt nergens voor**: er is nog geen staging-run.

| Eindstatus | Rijen |
|---|---|
| AFGEWERKT EN BEWEZEN | 66 |
| AFGEWERKT EN OP STAGING GEVALIDEERD | 0 |
| ONVOLDOENDE GETEST | 56 |
| EXTERN GEBLOKKEERD | 21 |
| WACHT OP TOESTEMMING | 20 |
| NOG TE ONTWIKKELEN | 19 |
| **Totaal** | **182** |

M10-E voegde bewijs toe zonder letters te veranderen: scenario's 6, 21, 23, 24 (`m10e-scenario-acceptatie`), de
axe-sweep over alle gebruikersroutes (`a11y-m10e-hoofdroutes`), en de volledige reeks voorstellen heen-terug-heen op
PGlite (0001–0036, BUG-280). Mapping van de 25 scenario's: `ACCEPTATIE-M10.md`.

## 5. Migratievoorstellen 0001–0032 (niets uitgevoerd)
> **M10-E:** er is nu ook **0036** (winkelkoppelingen, afgesplitst uit 0001 zodat 0029 de enige eigenaar van `stores`
> is; BUG-280). Volgorde, risico's en terugdraaien per voorstel: `docs/foodloapp-v2/migratie-voorstel/VOLGORDE.md`.
Map: `docs/foodloapp-v2/migratie-voorstel/`. **0005 ontbreekt bewust** (gereserveerd; 0004b werd 0009).
Repo-migraties: `supabase/migrations` (13 bestanden, Lovable-tijdstempels) **en** `drizzle/migrations` (0000–0049,
Lovable-geschiedenis met o.a. gezin, gezinslijst, `in_groep`, zoeken). PGlite laadt eerst supabase, dan drizzle;
de echte volgorde in productie is onbekend (BUG-011).

| Nr | Wat | Nieuwe tabellen / functies | Hangt af van | PGlite-test |
|---|---|---|---|---|
| 0001 | Boodschappen v2 | stores, shopping_templates(+items), product_voorkeuren | drizzle 0024 (`in_groep`) | geen eigen test; loopt foutloos (M10-A). **Nooit samen met 0029** (beide `stores`) |
| 0002 | Rollen en RLS (BUG-097) | `is_admin` | 0002a; raakt 0008/0011/0012/0021 | rls-beheer.mjs |
| 0002a | Basislijn recepten/foto's (BUG-105/106) | — | — | rls-recepten.mjs |
| 0003 / 0003b | Bewaartermijnen telemetrie / inhoud | `ruim_*_op` | — | bewaartermijnen*.mjs |
| 0004 | Profielinstellingen privé (BUG-119) | `eigen_weekmenu` | — | rls-gezin-privacy.mjs |
| 0006 | Aanbeveling-feedback | aanbeveling_feedback | — | intelligentie-voorstellen.mjs |
| 0007 | Voorraad houdbaarheid | kolommen pantry_items | — | intelligentie-voorstellen.mjs |
| 0008 | Creators en community | creators, follows, recipe_publicaties, collections, … | — | makers-community.mjs |
| 0009 | Persoonlijke voeding (GO staging) | persoonlijke_voeding | — | huishouden-voeding.mjs |
| 0010 | Huishoudleden (GO staging) | huishouden_leden, lid_voeding, maaltijd_eters, allergeen_woorden; `maaltijd_veilig_voor` | 0009 | huishouden-voeding.mjs |
| 0011 | Partners | partners, campagnes, gesponsorde_items, … | 0008 | partners-premium.mjs |
| 0012 | Premium/betalingen (testmodus) | abonnementen, entitlements, facturen, betaal_events | 0011 | partners-premium.mjs |
| 0013 | Planprofiel | planprofiel, recept_vereisten | — | planprofiel.mjs |
| 0014 | Budgetweken | budget_weken | — | budget-weken.mjs |
| 0015 | Kookmomenten | kookmomenten | drizzle 0030/0036 | kookmomenten.mjs |
| 0016 | Suggestie-instellingen | suggestie_instellingen | — | suggesties.mjs |
| 0017 | Samenwerking | lijst_toewijzingen, app_meldingen, gezin_activiteit, … | 0016 | samenwerking.mjs |
| 0018 | Gezinslijst kijker (BUG-163) | functies | drizzle 0024 | gezinslijst-kijker.mjs |
| 0019 | Restjes | restjes | — | restjes.mjs |
| 0020 | Voorraadplek | kolom pantry_items | — | voorraad-plek.mjs |
| 0021 | Makers abonnement + community | maker_plannen, maker_abonnementen, gebruiker_blokkades, … | 0008, 0017 | makers-abonnement.mjs |
| 0022 | BCC testmodus | maker_uitbetalingen, beheer_uitnodigingen | 0008, 0011, 0012, 0021 | bcc-testmodus.mjs |
| 0023 | Premiumbeheer | plannen | 0011, 0012, 0022 | premium-beheer.mjs |
| 0024 | AI-gebruik + mandjes | ai_gebruik_dag/totaal, winkel_mandjes | — | ai-gebruik-mandjes.mjs |
| 0025 | Privacy, toestemmingen, rechten (BUG-164) | toestemmingen; `groep_recht` | 0014, 0024 | privacy-0025.mjs |
| 0026 | Allergeenwoorden samengesteld | — | 0010 | allergeen-woorden-0026.mjs |
| 0027 | Lid koppelen (GO staging) | lid_koppelingen | 0010 | lid-koppelen-0027.mjs |
| 0028 | Voeding-sync | functies | 0009, 0010, 0026, 0027 | voeding-sync-0028.mjs |
| 0029 | Winkels | stores | (vervangt `stores` uit 0001); 0030 apart | winkels-prijzen.mjs |
| 0030 | Prijswaarnemingen | prijs_waarnemingen, budget_weken.werkelijk | 0014 | winkels-prijzen.mjs |
| 0031 | Makerprofiel + statistiek | maker_weergaven, kolommen creators | 0008, 0015 | maker-statistiek-0031.mjs |
| **0032** | **Gezin uitnodigen (M10-A)** | herdefinieert `zoek_gebruiker`, `nodig_gezinslid`, `accepteer_gezin` (SECURITY DEFINER, `search_path = ''`) | drizzle 0012/0014/0024/0027 | **gezin-uitnodigen-0032.mjs** (131/131) |

Bundels in `tests/rls/migratie-repetitie.mjs`: staging-go (0009, 0010, 0027), staging-aanbevolen (+0026, 0028),
volledig (0008 → laatste, nu incl. 0032), alle-voorstellen (+0002, 0004, 0006, 0007). **0001, 0002a, 0003, 0003b
zitten in geen repetitiebundel** (0002a wel als basis); 0026–0028 niet in `ALLE_VOORSTELLEN` van `alles.mjs`.
Volgende vrije nummer: **0033**.

### 5.1 De gezinsuitnodigingsfuncties (punt 6 van de opdracht)
| Functie | Waar aangeroepen | Parameters → resultaat | Rechten | Foutteksten die de app leest |
|---|---|---|---|---|
| `zoek_gebruiker` | `gezin.tsx:199`, `vrienden.index.tsx:174` (pas vanaf 2 tekens) | `_term text` → `TABLE(id, display_name, handle)`, max. 10, nooit jezelf; naam, volledige naam, @naam (deel), exact e-mail | authenticated, service_role; niet anon/PUBLIC | geen (fout → "zoeken mislukt") |
| `nodig_gezinslid` | `gezin.functions.ts:91` (servercode, na controle dat het gezin leesbaar is) | `_group uuid, _user uuid` → `uuid` (gezin) | authenticated | moet **"al uitgenodigd"** bevatten bij een dubbele → "bestaat"; al het andere → "mislukt" |
| `accepteer_gezin` | `gezin.functions.ts:141` | `_group uuid` → `uuid` | authenticated | geen (fout → `ok: false`) |
| (weigeren) | `gezin.functions.ts` | gewone DELETE op eigen rij met status `uitgenodigd` | RLS drizzle | — |

Definities: types.ts (alleen de vorm), drizzle 0007/0011/0012/0014 (zoeken) en 0024/0027 (uitnodigen). **Live
definitie onbekend → vóór staging: `pg_get_functiondef` ophalen en vergelijken met drizzle en 0032.**
0032 maakt strenger: lege vaste `search_path`, NULL geweigerd, gelijktijdige dubbele uitnodiging → nette melding,
max. 20 open uitnodigingen per gezin, zoekterm max. 100 tekens. **Niet** veranderd (beslissing eigenaar):
elk actief lid mag uitnodigen; zoeken op 2 letters vindt elke gebruiker en een exact e-mailadres bevestigt dat er
een account is (enumeratie) — zie open vraag O-03 in het werkregister.

---

## 6. De 21 open ontwikkelpunten uit M9 (11 × C, 2 × E, 8 × F) — elk apart
Telling gecontroleerd met een script over §2 van FUNCTIEMATRIX-M9: C = 11, E = 2, F = 8 → **21**. Zeven ervan zijn in
M9-C/D/E al opgelost of verder gebracht (§2.1b/§6/§7 van M9); ze blijven hier staan met hun nieuwe stand.

| ID | Naam (M9-status) | Stand 10 dec | Waarom (nog) open | Plan | Fase | Acceptatietest |
|---|---|---|---|---|---|---|
| OP-01 | "In welke winkel?" in Lijst slimmer (C) | **B** | Voorkeurswinkel bestaat (`useMijnWinkels`), maar op het account pas na 0029; Lijst slimmer leest hem nog niet als standaard | Lijst slimmer + winkelmodus starten met de voorkeurswinkel | M10-C | te schrijven: lijst-slimmer.test "voorkeurswinkel = standaard", E2E |
| OP-02 | 2FA beheer (C) | **C** | Afdwingen staat uit (`FOODLO_MFA_AFDWINGEN`); aanzetten = eigenaar (noodroute nodig) | Noodroute documenteren, staging-test met aal2 | M10-E (H) | admin-mfa-server.test + te schrijven: staging-rooktest aal2 |
| OP-03 | Android (Capacitor) (C) | **C** | Project bestaat, nooit op toestel getest | Toesteltest-protocol, build in CI | M10-E (G) | te schrijven: handmatig protocol PRAKTIJKTEST-TOESTELLEN |
| OP-04 | Apparatuur zelf aanpassen (C) | **C** | Wacht op tabel `recept_vereisten` (0013) | Niets aan app-code; E2E na 0013 op staging | M10-B (H) | te schrijven: E2E vereisten na 0013 |
| OP-05 | Budgetcoach (C) | **B** | `/budget` doet uitleg, posten, goedkoper, vorige weken en (M10-C) een menu binnen een harde budgetgrens (`budgetmenu.ts`); **M10-B:** de planner-engine kent de grens (`houdBinnenBudget`, knop "Houd me binnen mijn budget") en /budget zet het menu in het weekmenu; nog geen coachende trend over weken | Trend over weken | M10-C/B | budget-overzicht.test, planner.test (budgetgrens, 4), m10b-planner.spec, m10b-budget-plannen.spec |
| OP-06 | E-mail (C) | **C** | Via Supabase/Lovable; eigen aanbieder (Resend-variabele bestaat) niet gekozen | Keuze eigenaar; sjablonen testen | M10-E (H) | te schrijven: mail.server.test (sjablonen, geen persoonsgegevens in logs) |
| OP-07 | Lijst exporteren (C) | **A** | Opgelost in M9-D (D-07) | — | — | overdracht.test, scenario-03 |
| OP-08 | Gezinslijst alleen-kijken (C) | **C** | BUG-163/164 in productie open tot 0018/0025 (RLS = toestemming) | Staging-GO vragen voor 0018 + 0025 | M10-E (H) | gezinslijst-kijker.mjs, privacy-0025.mjs |
| OP-09 | Makerstatistieken (C) | **A** (na 0031) | Opgelost in M9-E (E-01) | — | — | makers-m9.test, maker-statistiek-0031.mjs |
| OP-10 | Prijslabels (C) | **A** | Opgelost in M9-D (D-01/D-02) | — | — | herkomst.test, scenario-02 |
| OP-11 | Vertalingen (C) | **C** | Machinevertaling; geen statische, nagelezen kern-UI-teksten | Teksten-catalogus + nalezen | M10-B (H voor nalezer) | te schrijven: test "kern-UI zonder AI-vertaling" |
| OP-12 | Sjablonen, merk/variant, productfoto (E) | **E** | Voorstel 0001, nooit gebouwd; botst met 0029 op `stores` | 0001 opsplitsen (zonder `stores`), dan sjablonen bouwen | M10-C | te schrijven: PGlite 0001b + E2E sjabloon toevoegen |
| OP-13 | Staging en live testversie (E) | **E / H** | Geen staging-project, accounts van de eigenaar nodig | Dry-run-tool + schemavergelijking zonder accounts | M10-E | staging-opbouwen.mjs (nep), te schrijven: schemavergelijkingstool |
| OP-14 | Bestelling bevestigd → "geplaatst" (F) | **G** | Kan alleen met een echte winkelbevestiging. M10-C: statusmachine klaar (`bestelstatus.ts`, `BEVESTIGING_MOGELIJK = false`) | Partnerbevestiging aansluiten zodra er een officiële API is | M10-C (G) | scenario-10 (nooit "besteld") + te schrijven: contracttest bevestiging |
| OP-15 | Eigen prijs invullen (F) | **B** (na 0030) | Gebouwd in M9-D (D-09); nog niet in de winkelmodus | "Wat kostte dit?" in de winkelmodus | M10-C | eigen.test + te schrijven: winkelmodus-E2E |
| OP-16 | Gemelde prijzen Open Prices (F) | **G** | Netwerk + ODbL-akkoord; BE-dekking dun/onbekend | Dekking meten na akkoord | M10-C (G) | adapters.test (fixtures) |
| OP-17 | Levering/afhalen kiezen (F) | **C** | Eigen ingevulde leveringskost/minimum na 0029; echte tijdsloten = G | Informatief tonen per winkel | M10-C | scenario-04 + te schrijven: levering in vergelijk |
| OP-18 | Meerdere weken plannen (F) | **A** | Opgelost in M9-C (C-07) | — | — | m9c-meer-weken.spec |
| OP-19 | Productinfo via streepjescode (F) | **G** | OFF-akkoord + jurist; scanner bestaat | Testadapter + barcode-flow achter vlag | M10-C (G) | adapters.test + te schrijven: barcode-E2E met testadapter |
| OP-20 | Supermarkten vergelijken (F) | **B** (na 0029/0030) | Gebouwd in M9-D (D-10); bewijs alleen in de demo | Staging na GO | M10-C/E | vergelijk.test, scenario-04 |
| OP-21 | iOS (F) | **F / H** | Beslissing app-shell (#22) | Beslissing vragen; tot dan PWA | M10-E (H) | — |

**Wat §6/§7 van M9 ook open liet (apart, niet in de 21):**
| ID | Naam | Stand | Plan | Fase | Acceptatietest |
|---|---|---|---|---|---|
| OP-22 | C-08 `boodschappen.tsx` opsplitsen (3300 regels) | niet gedaan | Aparte ronde, per deel, zonder gedragswijziging | M10-B | lijst.spec, winkelmodus.spec, kwaliteit-20 ongewijzigd groen |
| OP-23 | C-03 dode code (`NieuweSuggesties`, `InstallatieTip`, `haalWeer`) | gedocumenteerd, blijft | Beslissing eigenaar | H | dode-code.test |
| OP-24 | Gesponsord-label verloren bij kopiëren | F | Label meegeven aan de kopie (bron-id) + bij delen | M10-D | te schrijven |
| OP-25 | Likes | F | Masterplan beslist: implementeren (0033) | M10-D | te schrijven |
| OP-26 | Consumentenscherm partnerproducten | F | Masterplan beslist: bouwen | M10-D | te schrijven |
| OP-27 | E-05 makerabonnement/premium/uitbetalingen echt | G | Architectuur + testmodus blijven; nooit actief | M10-D (G) | bestaande testmodus-specs |
| OP-28 | F-05 iOS, toestellen, schermlezer | G | Protocol | M10-E | handmatig |

---

## 7. Inventaris
- **Routes:** 119 bestanden in `src/routes` (incl. `api/delen.ts`, `api/public/meldingen.run.ts`,
  `lovable/email/transactional/preview.ts`); ±45 beheerschermen (`beheer.*`), 9 partnerschermen (`partner.*`).
- **Modules `src/lib`:** 412 bestanden (incl. tests); submappen `ai`, `assistent`, `betalen`, `capture`, `gezondheid`, `hulp`,
  `ingredient`, `intelligentie`, `koken`, `planner`, `prijzen`, `privacy`, `samenwerking`, `supermarkt`
  (+`adapters`). 30 hooks in `src/hooks`, 25 componentmappen.
- **Tests:** 147 unit-bestanden (1774 tests), 118 E2E-specs, 33 PGlite-scripts in `tests/rls` (zonder `databank.mjs`/`alles.mjs`; + 2 in
  `tests/staging`), `alles.mjs` draait 49 gevallen.
- **Integraties/adapters:** Supabase (auth, db, opslag, realtime), Lovable AI (`LOVABLE_API_KEY`), AI-staging-adapter
  (`FOODLO_AI_STAGING_*`, uit zonder sleutel), web push (VAPID), e-mail (Resend-variabele + Lovable-sjablonen),
  supermarkt: `LokaleSupermarktProvider`, `TestSupermarktProvider`, adapters OFF/Open Prices/winkels (uit),
  betalen: `test-provider.ts` (enige provider), weer: `TestWeerAdapter` (`haalWeer()` = dode code).
- **Vlaggen/serverinstellingen:** `FOODLO_MFA_AFDWINGEN` (standaard uit), `FOODLO_AI_ASSISTENT_LOVABLE`,
  `FOODLO_AI_STAGING_{URL,KEY,MODEL,DAGBUDGET_EUR,PER_GEBRUIKER,PRIJS_IN/UIT_PER_MTOK}`, `VITE_HULP_CONCEPTEN`,
  `VITE_FOODLO_APP_URL`/`MARKETING_URL`; plus `useModuleBeschikbaar` (33 bestanden) als "vlag per tabel".
  (Alleen namen gelezen in de code; geen `.env*`-bestand geopend.)

## 8. Tellingen (rijen in DEEL 3–8 hierboven, geteld met een script)
Gemengde statussen tellen als de zwakste ("A / B" → B, "A / D" → D, "E / B" → E).

**Herteld na M10-C** (46 nieuwe rijen uit de volledige DEEL 3–8, plus statuswijzigingen in DEEL 4). Ter vergelijking
de M10-A-telling: A 58 · B 37 · C 13 · D 9 · E 2 · F 10 · G 6 · totaal 135.

**Bijgewerkt na M10-B** (10 dec 2026, met de hand op de gewijzigde rijen): 8 rijen naar A op basis van een test
(Vind ik leuk F → A demo + PGlite; ontbijt/lunch, vervangen + ongedaan, houdbaarheid, bijna-op, "eerst op",
hervatten, conflict: B → A). Scherm aan en stem blijven B (getest met nagebootste API's, geen echt toestel).
Nieuw: A 79 · B 56 · C 16 · D 12 · E 4 · F 8 · G 6 · totaal 181; "na 00xx" 55 rijen (+0033).
Hieronder de telling na M10-C.

**Bijgewerkt na M10-D** (10 dec 2026, met de hand op de gewijzigde rijen): F → A: populair (3B), likes, label bij
kopie, consumentenscherm partners (4) · C → A: wie kookt (3F), AI-architectuurdocument (2) · F → D: affiliate,
kortingscodes (2) · nieuw: "elke AI-uitvoer door veiligheid.ts" (A). **Nieuw: A 78 · B 63 · C 14 · D 14 · E 4 · F 3 ·
G 6 · totaal 182.** De tabel hieronder is de telling na M10-C (ter vergelijking).

| Status | Aantal | Eindrapport-categorie |
|---|---|---|
| A | 71 | AFGEWERKT EN BEWEZEN (demo/PGlite; productie alleen waar Prod. = ja) |
| B | 63 | ONVOLDOENDE GETEST (of gebouwd en wachtend op een migratie → ook WACHT OP MIJN TOESTEMMING) |
| C | 16 | NOG TE ONTWIKKELEN |
| D | 12 | EXTERN GEBLOKKEERD (testmodus tot partner/provider) |
| E | 4 | NOG TE ONTWIKKELEN |
| F | 9 | NOG TE ONTWIKKELEN |
| G | 6 | EXTERN GEBLOKKEERD |
| H | 0 als hoofdstatus | WACHT OP MIJN TOESTEMMING — staat in Prod./Afh.: **54 rijen** werken in productie pas "na 00xx" |
| **Totaal** | **181** | |
