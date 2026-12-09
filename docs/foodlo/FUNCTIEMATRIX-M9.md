# Functiematrix M9 — wat bestaat er echt, en hoe zeker is dat?

**Datum:** 8 december 2026 · **Code:** `claude/sleepy-euler-eghoc3` op 18589f4 (= v2/dev)
**Bron van de status:** de code, de migraties en de tests — niet de oudere documenten. Waar een document iets
anders zegt, wint de code (afwijkingen staan in §4).
**Samenvatting masterprompt:** alleen de samenvatting `MASTER-M9.md` was beschikbaar (de volledige tekst van
§3–§14 niet). De matrix volgt daarom de modules en de kringloop uit die samenvatting, plus alle 30+ modules uit
eerdere opdrachten en de PRODUCTMATRIX.

## Statussen
| Code | Betekenis |
|---|---|
| **A** | Volledig gebouwd en aantoonbaar werkend: op bestaande productietabellen (of alleen op het toestel), met unit- en E2E-test |
| **B** | Gebouwd, onvoldoende getest (alleen unit, of alleen gezien) |
| **C** | Gedeeltelijk gebouwd |
| **D** | Alleen testmodus of mock (testadapter, verzonnen gegevens) |
| **E** | Alleen ontwerp of document |
| **F** | Ontbreekt |
| **G** | Geblokkeerd (extern, beslissing of toestemming) |

**Kolom "Prod."**: werkt het ook in productie? *ja* · *na 00xx* = de app-code is klaar, maar de tabel bestaat in
productie pas na dat (niet uitgevoerde) migratievoorstel; tot dan toont de app "wordt binnenkort geactiveerd" of
valt ze terug op het toestel (`useModuleBeschikbaar`) · *nee* = testmodus of niet aangesloten.

**Basismeting 8 dec (echte exitcodes):** `tsc` 0 fouten (exit 0) · `vitest` 132 bestanden / 1655 tests groen
(exit 0) · PGlite `tests/rls/alles.mjs` 45/45 zoals verwacht (exit 0) · gerichte E2E fase7-agenten + budget + weekmenu-lijst (telefoon + desktop): 20 geslaagd (exit 0).

---

## 1. De kringloop (MASTER-M9) — waar breekt hij?
```
ontdekken → bewaren → organiseren → weekmenu → budget → boodschappen → supermarkt kiezen → producten vergelijken
   A          A          A/B           A          C          A              C (lokaal)          F
→ mandje → online bestellen → voorraad bijwerken → koken → beoordelen → leren
     D            G                 A                A         A (prod: deels na 0015/0006)   B
```
- **Sterk:** recept → plannen → lijst (automatisch, met ongedaan maken) → winkelmodus → voorraad → kookstand → sterren.
- **Zwak:** alles **na** de lijst richting winkel: geen echte prijzen, geen winkelkeuze op het account, geen
  vergelijking tussen winkels, mandje alleen testmodus, geen officiële checkout (extern geblokkeerd, zie
  `SUPERMARKT-INTEGRATIES.md`).
- **Consistentie die al klopt:** portie → ingrediënten (`porties.ts`, `ingredient/behoefte.ts`) → lijst
  (`lijst-sync.ts`) → kost (`budget.ts`, één bron: `kosten-een-bron.test`) → mandje (leest dezelfde lijstregels).
  Voorraad → niet opnieuw kopen (`behoefte.ts`, alleen geregistreerde voorraad telt). Allergie hard overal
  (`veiligheid.ts`, servercheck `maaltijd_veilig_voor`).
- **Consistentie die niet klopt:** weekbudget op twee plekken (toestel + planprofiel 0013), winkellijst op drie
  plekken (`WINKELS` in `samenwerking/verdelen.ts`, `WINKELS_MET_INDELING` in `supermarkt/indeling.ts`,
  `loyalty_stores`), afdelingsvolgorde per toestel (BUG-087), prijs zonder bron/tijdstip-label.

---

## 2. Functies per module
Kolommen: **Functie · St. · Prod. · Implementatie (pad) · Tabellen/migratie · Extern · Tests · Bewezen · Nog te doen**

### 2.1 Supermarkt, prijzen en budget (prioriteit 3 — diepgaand)
| Functie | St. | Prod. | Implementatie | Tabellen / migratie | Extern | Tests | Bewezen | Nog te doen |
|---|---|---|---|---|---|---|---|---|
| Afdelingen en wandeling door de winkel | A | ja | `winkel-afdelingen.ts`, `categorie.ts`, Lijst | — (toestel) | — | volgorde.test, lijst.spec | ja (demo + unit) | — |
| Volgorde van je winkel (zelf instellen) | A | ja (per toestel) | `winkelvolgorde.ts`, `WinkelvolgordeSheet.tsx` | localStorage | — | volgorde.test, lijst.spec | ja | Delen met gezin/over toestellen (BUG-087, 0001 `stores`) |
| Voorbeeldindeling per keten (Colruyt, Delhaize, AH, Aldi, Lidl) | B | ja | `supermarkt/indeling.ts` | — | — | lijst-slimmer.test, fase7-agenten.spec | gelabeld "voorbeeldindeling, geen plattegrond" | Geen echte plattegronden (bestaan niet publiek) |
| "In welke winkel?" (keuze in Lijst slimmer) | C | ja | `LijstSlimmer.tsx` (standaard: favoriete klantenkaart) | `loyalty_cards` | — | fase7-agenten.spec | ja, maar keuze **niet bewaard** | Voorkeurswinkel(s) op het account (0001) |
| Winkel per lijstregel ("Colruyt", "Bakker") | B | na 0017 (anders toestel) | `samenwerking/verdelen.ts`, `useLijstVerdeling` | `lijst_toewijzingen` (0017) | — | verdelen.test, samenwerking.spec | demo | Zelfde winkellijst als indeling/klantenkaarten (één bron) |
| Provider-interface `SupermarktProvider` | B | — | `supermarkt/provider.ts` (Lokaal + Test) | — | — | provider.test | unit | Schermen (Lijst/winkelmodus) gebruiken de interface nog niet rechtstreeks |
| Productkoppeling lijst → producten | D | nee | `supermarkt/mandje.ts` `koppelLijst` + `TestSupermarktProvider` (12 verzonnen producten) | — | **winkel-API (G)** | mandje.test, fase7-agenten.spec | testmodus, gelabeld | Echte productbron (G); open productdata (OFF) voor naam/merk/allergenen zonder prijs |
| Verpakkingen rekenen ("2 × 500 g") | B | ja | `mandje.ts` `aantalVoor`, `ingredient/verpakking.ts` (gangbare verpakkingen) | — | — | mandje.test, ingredient.test | unit | Echte verpakkingen per product (na productbron) |
| Niet gevonden apart tonen | D | nee | `mandje.ts`, `mandje.tsx` | — | — | fase7-agenten.spec | testmodus | — |
| Mandje (testmandje, "TEST-…") | D | nee (bewaren na 0024) | `routes/mandje.tsx`, `stuurMandje` | `winkel_mandjes` (0024) | — | mandje.test, fase7-agenten.spec, ai-gebruik-mandjes.mjs | testmodus overal gelabeld | Mandje openen/bewerken/verwijderen, geschiedenis; kiest zonder `?lijst` de **eerste** lijst i.p.v. de actieve |
| Online bestellen via officiële checkout | G | nee | — | — | Colruyt/Delhaize/AH/Carrefour: geen publieke API | — | — | Partnerakkoord; tot dan export + link naar webwinkel (Z1/Z2) |
| Bestelling bevestigd → "geplaatst" | F | — | — | — | winkel | — | — | Alleen met echte bevestiging (MASTER-M9) |
| Supermarkten vergelijken (prijsverschil, ontbrekend, levering, beste keuze) | F | — | — | — | prijsbron | — | — | Eerlijke vergelijking met eigen/gemelde prijzen (Z9), daarna partners |
| Levering/afhalen kiezen | F | — | — | — | winkel | — | — | Alleen informatief (link) tot partner |
| Export van de lijst (tekst/delen/afdrukken) | C | ja | `csv-download.ts` bestaat (beheer); lijst delen met gezin bestaat | — | — | — | — | "Deel/kopieer mijn lijst" en "Open de webwinkel" voor consumenten (Z1/Z2) |
| Richtprijzen (schatting) | A | ja | `budget.ts` `SCHATTING` (±150 trefwoorden) | — | — | budget.test, kosten-een-bron.test, budget.spec | ja, altijd "schatting" | Datum/versie van de tabel tonen |
| Prijslabels (geverifieerd / ouder / richtprijs / geschat / onbekend) | C | ja | `PrijsBron.soort` = "schatting" / "testgegevens" / "echt"; "zonder prijs" geteld | — | — | budget.test, mandje.test | "onbekend" telt nooit mee (ja) | Vijf labels uit MASTER-M9 met **bron + tijdstip**; type `Prijs` heeft geen datum |
| Eigen prijs invullen (kasticket/schap) | F | — | — | nieuw (voorstel) | — | — | — | Z5 |
| Gemelde prijzen (Open Prices) | F | — | — | — | Open Prices (ODbL) | — | — | Z8, alleen als "oudere prijs" |
| Kost per gerecht (schaalt met personen) | A | ja | `budget.ts` `schatGerecht`, `ReceptKost.tsx` | — | — | budget.test, budget.spec | ja | — |
| Kost per week en per lijst | A | ja | `schatWeek`, `schatLijst`, `WeekBudget.tsx`, Lijst | — | — | budget.test, budget.spec, kosten-een-bron.test | ja | — |
| Weekbudget instellen + waarschuwing | A | ja (toestel) / account na 0013 | `useWeekbudget`, `BudgetInstelling.tsx` | localStorage + `planprofiel` (0013) | — | budget.spec, planprofiel.mjs | ja | Eén bron van waarheid na 0013 (nu dubbel geschreven) |
| Budgetgeschiedenis per week | B | na 0014 | `budget-geschiedenis.ts`, `useBudgetGeschiedenis` | `budget_weken` (0014) | — | budget-geschiedenis.test, budget-weken.mjs | unit + PGlite | E2E op het scherm |
| Goedkope week / "Maak mijn week goedkoper" | A | ja | `planner/engine.ts`, assistent `acties.ts` | — | — | planner.test, slimme-planner.spec, week-assistent.spec | ja (richtprijzen) | Met echte prijzen pas na prijsbron |
| Goedkopere alternatieven op de lijst | A | ja | `lijst-slimmer.ts` (allergie-getoetst) | `shopping_items` | — | lijst-slimmer.test, fase7-agenten.spec | ja | — |
| Budgetcoach (uitleg, trend, tips) | C | — | delen in WeekBudget + suggesties | 0014 | — | suggesties.test | deels | Coachende uitleg per week (M9-D) |
| Klantenkaarten (scannen, tonen aan de kassa) | A | ja | `kaarten.*`, `KaartScanner.tsx`, `Barcode.tsx` | `loyalty_cards`, `loyalty_stores` | — | (bestaand, Lovable) | productie | Koppelen aan voorkeurswinkel |
| Productinfo/allergenen via streepjescode | F | — | (scanner bestaat voor kaarten) | — | Open Food Facts | — | — | Z7, nooit enige veiligheidsbron |

#### 2.1b Stand na M9-D (8 december 2026) — vervangt de rijen hierboven waar ze verschillen
| Functie | St. | Prod. | Implementatie | Tabellen / migratie | Extern | Tests | Nog te doen |
|---|---|---|---|---|---|---|---|
| Eén ketenlijst (Colruyt, Delhaize, AH, Aldi, Lidl, Carrefour, Jumbo, bakker, slager, markt) | A | ja | `supermarkt/winkels.ts` | — | — | winkels.test, verdelen.test | — |
| Prijslabels met bron en tijdstip (5 soorten + testprijs) | A | ja | `prijzen/herkomst.ts`, `PrijsLabel.tsx` | — | — | herkomst.test, scenario-02/03/04 | — |
| Voorkeurswinkel, levering, minimum | B | na 0029 (anders toestel) | `useMijnWinkels`, `mijn-winkels.ts`, Vergelijken | `stores` (0029) | — | PGlite winkels-prijzen, scenario-04 | — |
| Afdelingsvolgorde gedeeld in het gezin (BUG-087) | B | na 0029 | `useGedeeldeVolgorde` | `stores.categorie_volgorde` | — | PGlite (5 rollen) | E2E met twee toestellen na 0029 |
| Lijst overdragen: kopiëren, delen, afdrukken, webwinkel openen | A | ja | `LijstOverdragen.tsx`, `overdracht.ts`, `MeenemenSheet.tsx` | — | link naar de webwinkel (geen koppeling) | overdracht.test, scenario-03/10 | Zoek-URL's per winkel nakijken (`zoekNagekeken: false`) |
| Mandje volgt de actieve lijst, voorraad, voorkeur, prijs per kilo, overschot, status, geschiedenis | D | nee (testwinkel) | `routes/mandje.tsx`, `matching.ts`, `mandje-geschiedenis.ts` | `winkel_mandjes` (0024) | — | matching.test, scenario-03/10, fase7-agenten | Echte winkel (G) |
| Eigen prijs invullen ("Wat kostte dit?") | B | na 0030 (anders toestel) | `prijzen/eigen.ts`, `useEigenPrijzen`, Vergelijken | `prijs_waarnemingen` (0030) | — | eigen.test, scenario-04/10, PGlite | In de winkelmodus invullen |
| Winkels vergelijken (eerlijk, ≥ 70 % gemeenschappelijk) | B | na 0030 | `prijzen/vergelijk.ts`, `routes/vergelijken.tsx` | 0029 + 0030 | — | vergelijk.test, scenario-04 | — |
| Weekbudget: één bron met keuze bij verschil | A | ja (toestel) / account na 0013 | `budget-bron.ts`, `useWeekbudgetStand`, `BudgetKeuze` | `planprofiel` (0013) | — | budget-bron.test, scenario-10 | — |
| Budgetoverzicht en goedkope recepten | B | ja (richtprijzen) | `routes/budget.tsx`, `budget-overzicht.ts`, `werkelijk.ts` | `budget_weken` (0014), `werkelijk` (0030) | — | budget-overzicht.test, scenario-02 | Echt uitgegeven op het account na 0030 |
| Open Food Facts / Open Prices | G | nee | `supermarkt/adapters/open-food-facts.ts` (skelet, uit) | — | OFF, Open Prices (ODbL) | adapters.test (fixtures) | Akkoord + jurist |
| Winkelpartners (Colruyt, Delhaize, Carrefour, AH, Jumbo) | G | nee | `supermarkt/adapters/winkels.ts` (skelet, uit) | — | partnercontract | adapters.test | Contract |

### 2.2 Boodschappenlijst en winkelen
| Functie | St. | Prod. | Implementatie | Tabellen | Tests | Nog te doen |
|---|---|---|---|---|---|---|
| Meerdere lijsten, toevoegen, samentellen, afdelingen | A | ja | `routes/boodschappen.tsx` (3297 regels), `ingredient/optellen.ts` | `shopping_lists/items` | lijst.spec, ingredienten-lijst.spec, lijst-b.test | Bestand opsplitsen (onderhoud) |
| Lijst volgt het weekmenu automatisch + ongedaan | A | ja | `lijst-sync.ts`, `kringloop.ts` | idem | lijst-sync.test, kringloop.spec, weekmenu-lijst.spec | — |
| Keukenmaten ("Heb je meestal al") | A | ja | `keukenmaat.ts` | — | keukenmaat.test, m5-afronding.spec | — |
| Toevoegen uit producten/weekmenu/eerder gekocht/winkelideeën | A | ja | `CatalogusSheet`, `boodschappen-geheugen.ts`, `WinkelIdeeen` | `shopping_history`, `shopping_staples` | lijst.spec | — |
| "Maak mijn lijst slimmer" (dubbels, volgorde, goedkoper, vergeten) | A | ja | `lijst-slimmer.ts`, `lijst-slimmer-db.ts` | `shopping_items` | lijst-slimmer.test, fase7-agenten.spec | — |
| Winkelmodus (afvinken per afdeling, vervangen, overslaan) | A | ja | `components/winkel/Winkelmodus.tsx` | idem | winkelmodus.spec (BUG-149 flaky) | — |
| Klaar met winkelen → voorraad | A | ja | `intelligentie/na-winkelen.ts` | `pantry_items` | na-winkelen.test, voorraad.spec | — |
| Voor morgen nog nodig (in de winkel) | A | ja | `intelligentie/voor-morgen.ts` | — | voor-morgen.test, winkel-voor-morgen.spec | — |
| Lijst verdelen (wie haalt wat, per winkel) | B | na 0017 | `samenwerking/verdelen.ts` | `lijst_toewijzingen` | verdelen.test, samenwerking.spec | — |
| Sjablonen ("Basis", "Barbecue"), merk/variant, productfoto | E | — | — | voorstel 0001 | — | Niet gebouwd; voorstel 0001 nooit in app-code gebruikt |
| Gezinslijst met alleen-kijken | C | na 0018/0025 | gezin | 0018, 0025 | gezinslijst-kijker.mjs, privacy-0025.mjs | BUG-163/164 in productie open tot 0025 |
| Offline lijst (wachtrij) | A | ja | `offline-cache.ts` | — | offline-cache.test, offline.spec, m7-offline.spec | — |

### 2.3 Recepten en Capture
| Functie | St. | Prod. | Implementatie | Tests | Nog te doen |
|---|---|---|---|---|---|
| Handmatig, stap voor stap, voorbeeld | A | ja | `RecipeForm.tsx`, `recepten.nieuw.tsx` | receptinvoer.spec, recept-beheer.spec | — |
| Tekst plakken (zonder AI), dubbel herkennen | A | ja | `recept-tekst.ts`, `nakijken.ts` | recept-tekst.test, receptinvoer.spec | — |
| PDF / Word op het toestel | A | ja | `capture/pdf-tekst.ts`, `docx-tekst.ts` | bestanden.test, capture-bronnen.spec | Scan-PDF → foto-route |
| Meerdere foto's, OCR op toestel (TextDetector) | B | ja (waar browser het kan) | `capture/foto.ts` | foto.test, capture-bronnen.spec | Echte toestellen (G) |
| Foto/gerecht herkennen met AI | G | nee (sleutel) | `ai.functions.ts` | recept-foto-test.test (testmodus) | Staging-AI-sleutel |
| Link (JSON-LD, microdata, zonder AI) | B | ja | `import.server.ts`, `capture/microdata.ts` | links.test, capture-bronnen.spec (testpagina's) | Echte sites op staging (A-012) |
| Sociale media (bijschrift, video-link) | B | ja | `video-link.ts`, `link-zonder-ai.ts` | links.test | Echte links (G) |
| Inspreken (Web Speech) | B | ja | `capture/spraak.ts` | spraak.test, capture-bronnen.spec | Privacytekst Google (A-058) |
| Deelmenu (share_target) | B | ja (Android-PWA) | `routes/api/delen.ts`, `capture/delen.ts` | delen.test, gedeelde-foto.test | Android-toestel (G) |
| Bewerken, versies, dupliceren | A | ja | `recept-versies.ts`, `recepten.$id_.bewerken.tsx` | recept-versies.test, receptversies.spec | — |
| Hoeveelheden per stap | A | ja | `stap-ingredienten.ts`, `StapIngredienten.tsx` | stap-ingredienten.test, recept-stappen.spec | — |
| Belgische maten, porties schalen | A | ja | `ingredienten.ts`, `porties.ts` | ingredienten.test, porties.test | — |
| Voedingswaarden per recept | B | ja | `Voedingswaarden.tsx` | (geen eigen test gevonden) | Unit-test op `berekenVoeding` |
| Apparatuur/vereisten per recept (zelf aanpassen) | C | na 0013 (`recept_vereisten`) | `ReceptApparatuur.tsx` ("Zelf aanpassen wordt binnenkort geactiveerd") | — | Werkt al volgens het patroon (keuzes alleen als de tabel bestaat, anders uitleg); niets te doen tot 0013 |
| Bibliotheek, filters, favorieten | A | ja | `gerechten.tsx` | recepten-bronnen.spec | — |
| Collecties | B | na 0008 | `collecties.ts`, `verzamelingen.$id.tsx` | collecties.test, m7-restpunten.spec | — |

### 2.4 Ontdekken en planner
| Functie | St. | Prod. | Implementatie | Tests | Nog te doen |
|---|---|---|---|---|---|
| Ontdek, thema's, seizoen | A | ja | `inspiratie.*`, `themas.ts`, `seizoen-producten.ts` | themas.test, seizoen-ontdek.spec | — |
| Startcatalogus 66 recepten | A | ja (statisch) | `startcatalogus-data.ts` | startcatalogus.test, veiligheid.spec | Beeldrecht foto's |
| Planner uit 3 bronnen (eigen, catalogus, makers) | A | ja (makers na 0008) | `planner/engine.ts`, `bronnen.ts` | bronnen.test, planner.test, nieuwe-gebruiker-volledig.spec | — |
| Variatie over weken, seizoen/weer | A | ja | `variatie-weken`, `weer-seizoen.ts` | variatie-weken.test, m6-afronding.spec | — |
| Je eerste week | A | ja | `eerste-week.ts` | eerste-week.test, nieuwe-gebruiker-volledig.spec | — |
| Planprofiel (tijd, voorkeuren) op account | B | na 0013 | `planner/profiel.ts`, `usePlanProfiel` | planprofiel.mjs | — |
| Weekmenu bewerken, eetmomenten, mee-eters | A | ja (mee-eters na 0010) | `planner.tsx`, `maaltijd-eters.ts` | maaltijd-eters.test, mee-eters-veilig.spec | — |
| Meerdere weken in één keer plannen | F | — | — | — | Uit audit §5 |

### 2.5 Koken, voorraad, restjes
| Functie | St. | Prod. | Implementatie | Tests | Nog te doen |
|---|---|---|---|---|---|
| Kookstand (stappen, timers, scherm aan, stem) | A | ja | `kookstand.ts`, `KookTimers.tsx`, `capture/spraak.ts` | kookstand.test, kookstand.spec, spraak.test | — |
| Na het koken (sterren, niet nu, notitie) | A / B | sterren ja; kookmomenten na 0015 | `koken/kookmomenten.ts` | koken.test, na-het-koken.spec, kookmomenten.mjs | — |
| Voorraad (3 niveaus, plek, zoeken) | A | ja (plek na 0020) | `voorraad.tsx`, `voorraad-match.ts` | voorraad-match.test, voorraad.spec | — |
| Voorraad aftrekken na koken | A | ja | `koken/voorraad-aftrek.ts` | koken.test, kwaliteit-20.spec (test 10) | — |
| Restjes op het account | B | na 0019 (anders toestel) | `intelligentie/restjes*.ts` | restjes.test, restjes-db.test, restjes.spec | — |
| Houdbaarheid / Gebruik eerst | B | na 0007 | `gebruik-eerst.ts` | gebruik-eerst.test, houdbaarheid.spec | — |

### 2.6 Assistent en intelligentie
| Functie | St. | Prod. | Implementatie | Tests | Nog te doen |
|---|---|---|---|---|---|
| "Vraag Foodlo" één ingang, schermcontext | A | ja | `assistent/vraag-foodlo`, `VraagFoodlo.tsx` | vraag-foodlo.test, vraag-foodlo.spec | — |
| Intentlaag zonder AI (aanpassen, zoeken, week, lijst, kost) | A | ja | `assistent/intentie.ts`, `acties.ts` | intentie.test, acties.test | Budget/winkel-intents na M9-D |
| Taalmodel-adapter + kostrem | D | nee (sleutel) | `assistent/taalmodel.ts`, `kostrem.ts` | vraag-foodlo.test (nagebootst) | Staging-sleutel (G) |
| Geheugen ("we eten geen koriander") | A | ja (account via profiel) | `assistent/opslaan.ts` | vraag-foodlo.spec | — |
| Proactieve suggesties | B | na 0016 | `suggesties.ts` | suggesties.test, suggesties.spec | — |
| Privacylaag voor AI | A | ja | `ai/privacy.ts` (`voorAI`) | privacy.test | A-054 (te streng filter) |
| Leren uit feedback (niet nu / niet voor mij) | B | na 0006 | `intelligentie/feedback-db.ts` | feedback-sync.test | — |

### 2.7 Veiligheid, gezin, samenwerking
| Functie | St. | Prod. | Implementatie | Tests | Nog te doen |
|---|---|---|---|---|---|
| Allergie/dieet harde regels overal | A | ja (regels) | `veiligheid.ts`, `allergenen.ts`, `dieet.ts` | veiligheid.test, allergenen.test, veiligheid.spec | Samengestelde woorden in DB na 0026 |
| Allergieën op het account (sync) | B | na 0009/0010/0028 | `voeding-db.ts`, `gezondheid/voeding-sync.ts` | voeding-sync.test, twee-toestellen.spec, voeding-sync-0028.mjs | Staging GO 0009/0010 (G) |
| Gezin, uitnodigen, overdragen | A | ja | `gezin.tsx`, `gezin.functions.ts` | rls-gezin.mjs, gezin-leden.spec | — |
| Leden met allergie per lid, mee-eters | B | na 0010 | `maaltijd-eters.ts` | huishouden-voeding.mjs, mee-eters-veilig.spec | — |
| Lid koppelen aan account | B | na 0027 | `gezin-dubbel.ts` | gezin-dubbel.test, lid-koppelen-0027.mjs | — |
| Conflictmelding, activiteit, meldingen in de app | B | na 0017 | `samenwerking/*` | conflict.test, samenwerking.spec | — |
| Vrienden en recepten delen | A | ja | `vrienden.*`, `deel-rechten.ts` | deel-rechten.test | — |

### 2.8 Creators, community, partners, commercieel
| Functie | St. | Prod. | Implementatie | Tests | Nog te doen |
|---|---|---|---|---|---|
| Makerprofiel, publiceren, volgen, feed | B | na 0008 | `makers*.ts`, `maker.tsx`, `makers.*` | makers.test, makers-feed.test, makers.spec, makers-community.mjs | — |
| Video met tijdcodes | B | na 0008 | `video-tijden.ts` | video-tijden.test | Echte video-opslag (E) |
| Community (gemaakt-foto, reacties, melden, blokkeren) | B | na 0021 | `community.test`, `ReceptCommunity.tsx` | community.spec, moderatie.spec | Opslag `community-fotos` bucket |
| Makerstatistieken | C | na 0008/0021 | `MakerAbonnees.tsx` | makers.spec | Statistieken voor makers zelf |
| Moderatie (beheer) | B | na 0021 | `moderatie.functions.ts` | moderatie.spec | — |
| Makerabonnement | D | nee | `betalen/maker-abonnement*` | maker-abonnement.test, makers-abonnement.mjs | Betaalprovider + jurist (G) |
| Premium, entitlements, facturen | D | nee | `betalen/*` | fase6.test, betalen.test, premium.spec | Beslissing eigenaar (G) |
| Betaalprovider-abstractie | D | nee | `betalen/provider.ts`, `test-provider.ts` | betalen.test | Keuze provider (G) |
| AI-credits, gratis limiet | A | ja | `credits.*` | credits.server.test | Extra credits kopen (knop uitgeschakeld) |
| Partnerportaal | D | na 0011, testmodus | `partner.*` | partners.test, partner-portaal.spec | — |
| Gesponsorde inhoud (gelabeld) | B | na 0011/0022 | `GesponsordPlek.tsx` | partner-portaal.spec | — |
| Business Control Center (omzet, uitbetalingen, campagnes) | D | na 0022 | `bcc.*`, `beheer.*` | bcc.test, fase5-bcc.spec | — |
| Control Center (beheer, ±45 schermen) | A | ja | `beheer.*`, `admin.functions.ts` | beheer-rechten.spec, admin-rechten.test | BUG-095/096/097 (latent) |

### 2.9 Account, privacy, platform
| Functie | St. | Prod. | Implementatie | Tests | Nog te doen |
|---|---|---|---|---|---|
| Registreren, aanmelden, wachtwoord herstellen | A | ja | `aanmelden.tsx`, `wachtwoord-herstellen.tsx` | aanmelden.spec, wachtwoord-herstellen.spec | Sociale login niet getest (G) |
| Kennismaking, rondleiding, hulp | A | ja | `kennismaking.tsx`, `rondleiding.tsx`, `hulp.*` | kennismaking.test, onboarding-hulp.spec | Help-artikels nalezen |
| Export (AVG), account verwijderen | A | ja | `avg-export.server.ts`, `account-opruimen.server.ts` | avg-export.test, account-verwijderen.spec/.mjs | — |
| Toestemmingen, sessies | B | na 0025 | `privacy/*` | toestemmingen.test, sessies.test, privacy-0025.mjs | — |
| 2FA (beheer) | C | ja (beheer) | `mfa-beleid.ts` | eigenaar-beveiliging.spec | BUG-095 server-afdwinging |
| Web push en meldingen | B | ja | `webpush.server.ts`, `meldingen.*` | webpush.server.test | Native push (G) |
| E-mail | C | ja (Supabase/Lovable) | `mail.server.ts`, `email-templates` | — | Aanbieder kiezen |
| Weer | D | nee | `weer-bron.ts` (TestWeerAdapter); `weer.ts haalWeer()` ongebruikt | weer-bron.test | Licentie Open-Meteo (G) |
| Vertalingen | C | ja (machinevertaling) | `vertaal.functions.ts` | — | Professioneel nalezen |
| PWA, offline, installeren | A | ja | `installeren.tsx`, `offline-cache.ts` | offline.spec, m7-offline.spec | — |
| Android (Capacitor) | C | — | `android/` | — | Toesteltest (G) |
| iOS | F | — | geen `ios/` map | — | Beslissing app-shell (#22) |
| Toegankelijkheid WCAG 2.2 AA | B | ja | designsysteem | a11y-*.spec, rondgang.spec | Echte schermlezer (BUG-086, G) |
| Staging en live testversie | E | — | `scripts/staging`, `LIVE-TESTVERSIE.md` | tests/staging | Accounts van Sam (G) |

---

## 3. Aantallen per status (rijen in §2)
| Status | Aantal | Eindoverzicht MASTER-M9 |
|---|---|---|
| A | 47 | AFGEWERKT EN BEWEZEN (in de demo; in productie alleen waar "Prod. = ja") |
| B | 31 | GEBOUWD, NOG ONVOLDOENDE GETEST — of gebouwd en wachtend op een migratie (dan ook "WACHT OP MIJN TOESTEMMING") |
| C | 11 | NOG TE ONTWIKKELEN (rest) |
| D | 10 | GEBOUWD, MAAR EXTERN GEBLOKKEERD (testmodus tot externe dienst/akkoord) |
| E | 2 | NOG TE ONTWIKKELEN |
| F | 8 | NOG TE ONTWIKKELEN |
| G | 2 | GEBOUWD, MAAR EXTERN GEBLOKKEERD / WACHT OP MIJN TOESTEMMING |
| **Totaal** | **111** | |

Geteld met een script over de tabellen van §2 (een rij met "A / B" telt als B). **29** rijen hangen af van een
niet-uitgevoerd migratievoorstel (Prod. = "na 00xx").
**WACHT OP MIJN TOESTEMMING:** migraties 0001–0028 (staging GO alleen voor 0009/0010/0027), AI-staging-sleutel,
betaalprovider, weerlicentie, GS1-lidmaatschap, elke winkelsamenwerking/affiliate.

---

## 4. Waar de documenten achterlopen of afwijken van de code
| Document zegt | Code zegt |
|---|---|
| PRODUCTAUDIT-V2: "Budget op het account na 0014" | Weekbudget zelf staat in `planprofiel` (0013); `budget_weken` (0014) is alleen de geschiedenis |
| PRODUCTMATRIX L: "Supermarkt: interface, gedrag ongewijzigd" | Klopt, maar de schermen gebruiken de interface nog **niet**; alleen `/mandje` (testwinkel) doet dat |
| MIGRATIE-VOORSTEL-BOODSCHAPPEN (0001): winkels, sjablonen, merken | Nergens in app-code gebruikt (`stores`, `shopping_templates`, `shopping_template_items`, `product_voorkeuren`: 0 verwijzingen) |
| BUG-014: `NieuweSuggesties.tsx` ongebruikt | Nog steeds ongebruikt; ook `InstallatieTip.tsx` wordt nergens geïmporteerd |
| weer: "echte bron niet gebruikt" | `weer.ts` `haalWeer()` (Open-Meteo vanuit de browser) bestaat nog als dode code naast `weer-bron.ts` |

---

## 5. Eerder gevraagd → waar nu (niets verloren)
### 5.1 De 52 plannen in `.lovable/plan/` (sept. 2026, Lovable-productie)
| Plan (kort) | Waar nu | St. |
|---|---|---|
| Alles afwerken: sneller zoeken, beter controlecentrum | `zoeken.ts`, `beheer.*` | A |
| Belgische maateenheden | `ingredienten.ts` `toonBelgischeMaat` | A |
| Bestaande gebruikers betrouwbaar vinden | `beheer.gebruikers.tsx`, `user-intelligence-zoek.ts` | A |
| Boodschappen: door de winkel, vaak gekocht, afgevinkt onderaan, terugknop | `boodschappen.tsx`, `Winkelmodus.tsx`, `boodschappen-geheugen.ts` | A |
| Boodschappen herwerkt (20 en 80 jaar) | `boodschappen.tsx`, designsysteem | A |
| Boodschappen minder op "vandaag" | `boodschappen.tsx` (week als bron) | A |
| Boodschappenlijst scherper + weekmenu doorlopen | `lijst-sync.ts`, weergave "gerechten" | A |
| Control Center: gebruikers- en platformmonitoring | `beheer.ui.*`, `monitoring.functions.ts` | A |
| Demo-modus zonder account | **Bewust verwijderd** (plan "demo-modus verwijderen"); demo nu alleen voor ontwikkeling (`npm run demo`) | — (beslist) |
| Demo-modus verwijderen + weekmenu → boodschappen | idem + `kringloop.ts` | A |
| Dubbel dagmenu op beginscherm | `vandaag.ts` | A |
| Echte receptresultaten bij zoeken | `zoeken.ts`, `ai.functions.ts` | A |
| Foodlo afwerken: audit en plan / 11 punten / A tot Z testen / herontwerpen (4 plannen) | Opgevolgd in V2 (DESIGNSYSTEEM, M1–M7) | A |
| Volledige mobiele UX/UI-herwerking | `AppShell.tsx`, mobiel-*.spec | A |
| Foto van gerecht kiezen of fotograferen | `FotoKiezer.tsx` | A |
| Foto van gevonden gerecht niet mee bewaard | `photos.ts` (opgelost) | A |
| Foutmelding op /installeren | `installeren.tsx` | A |
| Gezin: écht samen koken | `gezin.tsx`, samenwerking | A/B |
| Hoeveelheden per kookstap | `stap-ingredienten.ts` | A |
| Inplannen vanuit het weekmenu / maaltijd toevoegen herwerken (2) | `planner.tsx`, `TweedeStap.tsx` | A |
| Kaart scannen op elke telefoon | `KaartScanner.tsx`, `kaart-scan.ts` | A |
| Kookmodus: geen ingrediënt missen, altijd terug | `kookstand.ts` | A |
| Kortere start, slimmere popups, gerecht zoeken | `welkom.tsx`, `Aankondigingen.tsx` | A |
| Mail bij nieuwe gebruikers + periodekeuze | `welkom-mail.functions.ts`, `beheer.*` | A |
| Negen verbeteringen uit de feedback | verspreid; `feedback.tsx` | A |
| Nieuw gerecht direct inplannen + inspiratie in weekmenu | `na-bewaren.ts`, `TweedeStap.tsx` | A |
| App op app.foodloapp.com, marketing op www | `app-url.ts` (DNS = Lovable/eigenaar) | B |
| Recept toevoegen correct afronden / rustiger / toevoegflow corrigeren / herwerken (5 plannen) | `RecipeForm.tsx`, `recepten.nieuw.tsx` | A |
| Recepten filteren: van mij of van vrienden | `gerechten.tsx`, `zichtbare-eigenaren.ts` | A |
| Recepten, kookstand en boodschappen duidelijker | designsysteem | A |
| Slim de soort van een gerecht herkennen | `soort.ts` | A |
| Slimme meldingen en herinneringen | `meldingen.*`, `webpush.server.ts`, `/api/public/meldingen/run` | B |
| User Intelligence in het Control Center | `user-intelligence.functions.ts`, `UserIntelligence.tsx` | A |
| Vier dingen terugbrengen en verbeteren | opgevolgd (zie plan) | A |
| Voedingswaarden per recept | `Voedingswaarden.tsx` | B |
| Volledig kostenoverzicht van Foodlo | `beheer.kosten.tsx`, `ai_usage` | A |
| Vrienden & gezin verbinden / uitnodigingen opkuisen (2) | `vrienden.*`, `uitnodiging.tsx` | A |
| Weekmenu → boodschappen + inspiratiebibliotheek | `kringloop.ts`, `inspiratie.*` | A |
| Weekmenu laten voorstellen + foto's | `planner/engine.ts`, `RecipePhoto.tsx` | A |
| Weekmenu verbeteren / volledig herontwerpen (2) | `planner.tsx` | A |
| Winkelideeën: nieuwe naam + keuzevenster | `WinkelIdeeen.tsx` | A |
| Zoeken: alleen echte recepten met nakijkvenster | `zoeken.ts`, nakijkscherm | A |

### 5.2 Eerdere opdrachten in Claude Code
| Opdracht | Waar nu | St. |
|---|---|---|
| P1 slimme planner (profiel, engine, weekcontext, alternatieven, budget) | `planner/*`, `week-samenstellen.tsx`; 0013 | A (prod. profiel na 0013) |
| P2 ingrediëntkern, behoefte − voorraad, één kostenbron, basisvoorraad | `ingredient/*`, `budget.ts` | A |
| P3 na het koken, receptversies, houdbaarheid | `koken/*`, `recept-versies.ts`; 0007/0015 | A/B |
| P4 assistent met acties, proactieve suggesties, Laat Foodlo kiezen | `assistent/*`, `suggesties.ts`; 0016 | A/B |
| P5 conflicten, lijst verdelen, meldingen, activiteit | `samenwerking/*`; 0017 | B |
| P6 kwaliteit-20, a11y, offline | `kwaliteit-20.spec`, a11y-*.spec, offline | A |
| Fase 3 restjes, heb-ik-al, voorraad, collecties | 0019/0020/0008 | B |
| Fase 4 makers, video, community, makerabonnement | 0008/0021 | B / D |
| Fase 5 partnerportaal + BCC (testmodus) | 0011/0022 | D |
| Fase 6 premium, entitlements, betaalprovider-abstractie | 0012/0023 | D |
| Fase 7 lijst slimmer, AI-gebruik, **supermarktstroom testmodus**, weer | `lijst-slimmer.ts`, `mandje.tsx`, `weer-bron.ts`; 0024 | A / D |
| Fase 8 toestemmingen, verwijderen, export, sessies, BUG-164 | `privacy/*`; 0025 | A/B |
| Fase 9 afwerking | bugregister | A |
| M1 kernketen nieuwe gebruiker | startcatalogus, planner, lijst-sync, eerste week | A |
| M2 allergieën persistent | `voeding-sync.ts`; 0009/0010/0028 | B (G voor productie) |
| M3 één intelligentielaag | `assistent/intentie.ts`, `taalmodel.ts` | A / D (LLM) |
| M4 Capture | `capture/*` | A/B |
| M5 audit-ID's, migratierepetitie, runbook | `tests/rls/migratie-repetitie.mjs` | A |
| M6 afwerking zonder externe toegang | A-010, A-056 | A |
| M7 kwaliteitsronde, staging-script | `scripts/staging` | A / E |
| M8 live testversie (staging opbouwen, Cloudflare-controle) | `staging-migratie.mjs --opbouwen`, `LIVE-TESTVERSIE.md` | E (wacht op accounts) |
| PRODUCTMATRIX §L (16 wensen) | Alle 16 staan hierboven of in WERKREGISTER (community, video, substituties, agents, lokale producten, overgangen, foutstaten, editorvoorbeeld, supermarkt, terugbetalingen, analytics, kosten per eenheid, vertalingen, Growth OS = apart project) | divers |
| BESLISSINGEN-EIGENAAR (1 dec, 7 beslissingen) | Uitgevoerd in M1–M5 (planner 3 bronnen, allergie sync, namen, waarschuwingen, lijst-sync, premium onderzoek, AI-staging-adapter) | A / G |

---

## 6. Stand na M9-C en M9-E (9 december 2026)
De rijen hierboven zijn de meting van 8 december. Wat sindsdien veranderde (code `claude/sleepy-euler-eghoc3`):

| ID | Wat | St. | Prod. | Bewijs |
|---|---|---|---|---|
| C-01 | Kringloop: portie → ingrediënten → lijst → kost → mandje; recept uit de week → lijst; voorraad → niet kopen; allergie nergens onveilig; gepland recept aanpassen → lijst volgt (BUG-251) | A | ja | `kringloop-m9.spec.ts` (6 tests, 5 projecten) |
| C-02 | Pakketten: geen uitgeschakelde knop meer, uitleg + twee knoppen die iets doen | A | ja | `m9c-pakket.spec.ts` |
| C-03 | Dode code **gedocumenteerd, niet verwijderd** (regel "geen functionaliteit verwijderen"): `NieuweSuggesties.tsx` en `InstallatieTip.tsx` worden nergens geïmporteerd; `haalWeer()` in `weer.ts` wordt niet gebruikt (de app gebruikt `weer-bron.ts`). Een test bewaakt dat ze ongebruikt blijven en dat de AI-functies achter aanmelding en credits staan | A (beslissing eigenaar: weghalen?) | ja | `dode-code.test.ts` |
| C-04 | Voedingswaarden getest; decimale komma (BUG-249) | A | ja | `voeding.test.ts` |
| C-05 | Voorraad aftrekken na koken: bestaande test kwaliteit-20 nr. 10 | A | ja | `kwaliteit-20.spec.ts` |
| C-06 | Budgetgeschiedenis op het scherm, ook zonder tabel (op dit toestel) | A | na 0014 (account) | `m9c-budgetgeschiedenis.spec.ts` |
| C-07 | "Plan ook de week erna" na het bewaren; de net bewaarde week telt mee voor variatie; lijst volgt beide weken | A | ja | `m9c-meer-weken.spec.ts` |
| C-08 | `boodschappen.tsx` opsplitsen | **niet gedaan** | — | Het scherm (± 3300 regels) deelt veel toestand en functies tussen de delen; opsplitsen is geen zuiver mechanische verhuizing en raakt het drukste scherm. Uitgesteld tot een aparte ronde met alleen dat werk |
| C-09 | Beheerfuncties eisen tweestapsverificatie (aal2) wanneer `FOODLO_MFA_AFDWINGEN=aan` (servervariabele; standaard uit zoals nu, kan alleen strenger) | A (uit) | na zetten variabele | `admin-mfa-server.test.ts` |
| C-10 | "Wat kost mijn week?" in Vraag Foodlo = zelfde bedrag en label als het Week-scherm | A | ja | `intentie.test.ts` |
| D-06 | Lijst, winkelmodus en Lijst slimmer lezen categorie en winkelvolgorde via de winkeladapter (`kiesSupermarkt()`) | A | ja | `provider.test.ts`, lijst-specs |
| BUG-247 | Onderbalk bij tekst 200 % past op een telefoon | A | ja | `scenario-onderbalk-200.spec.ts` |
| E-01 | Makerstatistiek voor de maker zelf: volgers, keer bekeken, bewaard, ingepland, gekookt; alleen totalen, elk aantal onder 5 als "minder dan 5"; in de demo gelabeld als testgegevens; wat (nog) niet gemeten wordt, staat er met naam | A | na 0031 (anders: volgers, bewaard en gepland zoals 0008) | `makers-m9.test.ts`, PGlite `maker-statistiek-0031.mjs` 35/35 |
| E-01b | Makerprofiel: profielfoto en omslag (eigen map in `maker-fotos`), sociale links (alleen https, max. 5, `rel="noopener nofollow"`) | A | na 0031 | `makers-m9.test.ts`, `creator-m9.spec.ts` |
| E-02 | Creator-keten in één E2E: profiel → recept publiceren met video-link → volger → statistiek → melden → moderatie; plus terugval zonder 0031 | A | na 0008/0021/0031 | `creator-m9.spec.ts` |
| E-03 | Gesponsord-label ook in het planner-voorstel, "Vul aan", op de lijst en in de winkelmodus (op de lijstregel kort: "Gesponsord", partner voor schermlezers en als tooltip) | A | na 0011/0022 | `m9e-gesponsord.spec.ts` |
| E-04 | Partnerproduct alleen als gelabeld voorstel met bevestiging; nooit bij een allergie; dieetregels gelden; allergie-, dieet- en rangschikcode kent sponsoring niet | A (functie klaar; nog geen consumentenscherm dat partnerproducten toont) | — | `partners.test.ts` |
| E-05 | Makerabonnement/premium/uitbetalingen echt | **G** | — | wacht op provider, jurist, btw |
| Scenario 8 | Alle voorstellen samen: gebruikers, gezin, partner, maker zien niets van elkaar wat niet mag | A (PGlite) | — | `tests/rls/acceptatie-08.mjs` 53/53 |

**Bekend gat:** een gekopieerd gesponsord recept (kopie in je eigen kookboek) draagt het label niet meer, omdat de
kopie een nieuw recept-id heeft. "Vind ik leuk" bestaat niet apart: community "gemaakt" + reacties (0021) met
moderatie dekken dat; een aparte like is een beslissing voor de eigenaar.

## 7. Stand na M9-F en M9-G (9 december 2026)
Details per scenario en de volledige regressie: `ACCEPTATIE-M9.md`.

| ID | Wat | St. | Prod. | Bewijs |
|---|---|---|---|---|
| Scenario 1 | Nieuwe gebruiker A–Z op een lege databank (registreren → eerste week allergieveilig → eigen recept → Week → lijst → afvinken → koken → sterren) | A | ja | `scenario-01-nieuwe-gebruiker.spec.ts` (4 projecten) |
| Scenario 5 | Gezin: uitnodigen, aannemen, gezinsmenu, taak, lijst sync, allergieveilig koken | A (demo) | ja; uitnodig-functies niet in repo-migraties (G) | `scenario-05-gezin.spec.ts` |
| Scenario 6 | Creator van beide kanten: publiceren, video, goedkeuren/afwijzen met reden, Volgen, Volgend-feed, statistiek | A (demo) | na 0008/0021/0031 | `scenario-06-creator.spec.ts` |
| Scenario 7 | Voorraad en verspilling in één keten | A | ja | `scenario-07-voorraad.spec.ts` |
| Scenario 8 | Privacy in de schermen (B ziet niets van A), naast PGlite | A | — | `scenario-08-privacy.spec.ts` (+ negatieve controle), `acceptatie-08.mjs` |
| Scenario 9 | Mobiel: PWA, offline/herstel, delen/kopiëren, share target | A (emulatie) / G (toestellen) | ja | `scenario-09-mobiel.spec.ts` |
| F-01..F-04 | Toegankelijkheid en mobiel voor de nieuwe M9-schermen; bundel | A | ja | `a11y-m9.spec.ts`, bundelmeting |
| F-05 | iOS, echte toestellen, schermlezer | G | — | — |
| BUG-254 | Focus terug na "Lijst meenemen" | A | ja | `a11y-m9.spec.ts` |
| BUG-255/257 | Makerlinks 44 px; "minder dan 5" zonder losse "5" | A | ja | `a11y-m9.spec.ts`, schermen `m9fg` |
| Testomgeving | Nep-Supabase: opt-in strikte leesregels (`/__privacy`), gezin-uitnodigfuncties nagebootst (BUG-256) | — | — | `scenario-05`, `scenario-08` |
