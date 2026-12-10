# Werkregister M9 — wat moet er nog gebeuren, in welke volgorde

**Datum:** 8 december 2026 · **Code:** `claude/sleepy-euler-eghoc3` op 18589f4 (= v2/dev)
**Hoort bij:** `FUNCTIEMATRIX-M9.md` (status per functie) en `SUPERMARKT-INTEGRATIES.md` (wat winkels toelaten).
**Prioriteit (MASTER-M9):** 1 correctheid/veiligheid · 2 volledige stromen · 3 winkel + budget · 4 recepten + planner ·
5 gezin + assistent · 6 creators + partners · 7 mobiel · 8 verfijning.
**Omvang:** S ≤ ½ dag · M ≈ 1–2 dagen · L ≥ 3 dagen (één sessie, inclusief tests).
**Migratie (voorstel):** alleen een voorstel in `docs/foodloapp-v2/migratie-voorstel/` + PGlite-test; nooit
uitvoeren. Volgende vrije nummer: **0029** (0005 blijft gereserveerd).

## 0. Basismeting (8 december 2026, echte exitcodes)
| Controle | Commando | Uitkomst |
|---|---|---|
| Types | `npx tsc --noEmit -p .` | exit 0, 0 fouten |
| Unit | `npx vitest run` | exit 0 · 132 bestanden · 1655 tests geslaagd |
| Databankregels | `PGLITE_DIR=… node tests/rls/alles.mjs` | exit 0 · 45/45 zoals verwacht (2 scripts tonen bewust de bekende lekken in de repo-migraties: BUG-097/S7/S8 en BUG-105/106) |
| E2E gericht | `npx playwright test fase7-agenten budget weekmenu-lijst --project=telefoon --project=desktop` | exit 0 · 20 geslaagd (3,3 min) |
| Code-scan | scripts in deze fase | 0 TODO/FIXME/HACK · 0 lege `onClick` · alle 116 routes hebben een ingang · 2 ongebruikte componenten (`NieuweSuggesties`, `InstallatieTip`) · 1 uitgeschakelde knop zonder actie ("Extra pakket kopen", Instellingen) |
| Tabellen | `.from("…")` in code vs. migraties | 52 tabellen in productie (types.ts); 51 tabellen alleen in voorstellen; 4 voorsteltabellen worden door de app-code nergens aangesproken: `stores`, `shopping_templates`, `shopping_template_items`, `product_voorkeuren` (allemaal 0001); `allergeen_woorden` en `lid_koppelingen` alleen via databankfuncties |

### 0b. Gerichte E2E
De drie specs dekken de supermarktstroom in testmodus (koppeling, niet gevonden, testmandje), Lijst slimmer,
het weekbudget, de kost per recept en de keten weekmenu → lijst. Alle 20 tests (10 × telefoon, 10 × desktop)
geslaagd. Dit bevestigt de statussen A/D van die rijen in de functiematrix; het zegt niets over echte winkels.

## 1. Top 15 gaten (kern van deze audit)
| # | Gat | Prio | Fase | Waarom het telt |
|---|---|---|---|---|
| 1 | **Prijzen zonder bron en tijdstip.** Alleen "schatting" of "testgegevens"; de vijf labels van MASTER-M9 (geverifieerd/ouder/richtprijs/geschat/onbekend) bestaan niet; type `Prijs` kent geen datum of winkel | 3 (en 1: eerlijkheid) | M9-D | Zonder dit kan geen enkele vergelijking of budgetbelofte eerlijk zijn |
| 2 | **Geen voorkeurswinkel op het account**, en **drie winkellijsten** naast elkaar (`WINKELS` in `samenwerking/verdelen.ts`, `WINKELS_MET_INDELING` in `supermarkt/indeling.ts`, `loyalty_stores`) | 3 | M9-D | Dubbele bron van waarheid; "supermarkt kiezen" uit de kringloop bestaat niet echt |
| 3 | **Supermarkten vergelijken ontbreekt** (acceptatiescenario 4) | 3 | M9-D | Kernbelofte "supermarktvergelijker" |
| 4 | **Van lijst naar winkel kan in het echt niet**: mandje alleen testmodus, geen export/kopie, geen "Open de webwinkel" | 2/3 | M9-D | Scenario 3 stopt nu bij een testmandje; zonder akkoord kan wel een eerlijke overdracht (Z1/Z2) |
| 5 | **Officiële checkout bij een winkel** — geen publieke API bij Colruyt, Delhaize, Carrefour, AH, Jumbo, Lidl, Aldi | 3 | G | Extern geblokkeerd; vraagt partnerschap (zie SUPERMARKT-INTEGRATIES) |
| 6 | **Afdelingsvolgorde per toestel** (BUG-087), niet gedeeld met het gezin; voorstel 0001 (`stores`) nooit in app-code gebruikt | 3 | M9-D | Gezin winkelt met dezelfde lijst maar andere volgorde |
| 7 | **Weekbudget op twee plekken** (toestel + `planprofiel`; het account wint, het toestel is een kopie zonder keuze bij verschil), budgetcoach is beperkt tot een waarschuwing | 3 | M9-D | Een bedrag dat offline op een toestel gewijzigd werd, kan stil verdwijnen |
| 8 | **Schermen gebruiken `SupermarktProvider` niet**; Lijst/winkelmodus roepen de lokale functies rechtstreeks aan | 3 | M9-D | Een echte partner later = vier drukke schermen tegelijk aanpassen |
| 9 | **Latente beveiligingspunten in productie**: BUG-095 (2FA alleen als banner), BUG-097 (RLS beheerstabellen), BUG-163/164 (gezinslid met alleen-kijken kan schrijven tot 0025) | 1 | M9-C (+ toestemming) | Prioriteit 1; RLS-wijziging vraagt akkoord |
| 10 | **29 functies wachten op migraties** (0006–0028): in productie "wordt binnenkort geactiveerd" of alleen op het toestel; staging bestaat nog niet | 2 | G | Grootste afstand tussen demo en productie |
| 11 | **Acceptatiescenario's 1–10 niet als één reeks**; 3 en 4 kunnen vandaag niet volledig | 2 | M9-G | Geen eindbewijs voor de kringloop |
| 12 | **Mandje-details**: zonder `?lijst` neemt `/mandje` de **eerste** lijst i.p.v. de actieve (gezins)lijst; geen mandjegeschiedenis, niet terug te openen | 2 | M9-D | Kans op mandje van de verkeerde lijst |
| 13 | **Knop zonder actie**: "Extra pakket kopen (binnenkort beschikbaar)" is een uitgeschakelde knop in Instellingen › Pakketten (de andere "binnenkort"-teksten volgen het afgesproken patroon `ModuleNietBeschikbaar`) | 2 | M9-C | MASTER-M9: geen knoppen zonder actie |
| 14 | **Dode/dubbele code**: `NieuweSuggesties.tsx` (BUG-014: zou betaalde AI-foto's maken), `InstallatieTip.tsx`, `weer.ts haalWeer()` naast `weer-bron.ts` | 8 (kost-risico bij hergebruik) | M9-C | Tweede systeem ernaast; risico bij per ongeluk hergebruik |
| 15 | **Onvoldoende bewezen**: voedingswaarden zonder test, budgetgeschiedenis zonder E2E, `boodschappen.tsx` 3297 regels (onderhoudsrisico voor M9-D), iOS ontbreekt, plannen voor meerdere weken ontbreekt | 2/7 | M9-C/F | Gebouwd ≠ bewezen |

## 2. Bouwfasen en items
Kolommen per item: **Wat · Waarom · Waar · Acceptatie · Tests · Migratie · Extern · Omvang · Afhankelijk · Risico**

### M9-D — Supermarkt en budget (TOP)
| ID | Wat | Waarom | Waar | Acceptatie | Tests | Migr. | Extern | Omv. | Afh. | Risico |
|---|---|---|---|---|---|---|---|---|---|---|
| D-01 | **Prijsmodel met herkomst**: `PrijsWaarneming {bron, soort: geverifieerd\|ouder\|richtprijs\|geschat\|onbekend, tijdstip?, winkel?}` naast bestaande `Prijs`; `kostVan` geeft per regel het label door | Gat 1 | `src/lib/budget.ts`, nieuw `src/lib/prijzen/herkomst.ts` | Elke getoonde prijs heeft een label; onbekend telt nooit mee en staat nooit als actueel; ouder dan X dagen → "ouder" met datum; bestaande totalen ongewijzigd | unit (labels, verval, geen regressie `kosten-een-bron.test`), E2E budget.spec uitgebreid | nee | nee | M | — | Laag; gedrag blijft, label erbij |
| D-02 | **Prijslabel in de UI** (lijst, recept, week, mandje): klein label + uitleg "Waar komt deze prijs vandaan?" | Gat 1 | `ReceptKost.tsx`, `WeekBudget.tsx`, `boodschappen.tsx`, `mandje.tsx` | Overal zelfde woorden; 200 % en Extra duidelijk zonder afkapping; schermlezer leest label | E2E telefoon/desktop/mobiel-360, a11y | nee | nee | M | D-01 | Schermdrukte (één regel, niet per item als alles schatting is) |
| D-03 | **Eén winkelbron**: `src/lib/supermarkt/winkels.ts` met ketens (id, naam, indeling ja/nee, webwinkel-URL geverifieerd ja/nee); `WINKELS` en `WINKELS_MET_INDELING` lezen daaruit | Gat 2 | `samenwerking/verdelen.ts`, `supermarkt/indeling.ts`, `LijstSlimmer.tsx` | Zelfde lijst overal; vrije tekst blijft mogelijk; geen gedrag weg | unit (verdelen.test, lijst-slimmer.test ongewijzigd groen) | nee | nee | S | — | Laag |
| D-04 | **Voorkeurswinkel(s)** op het account (fallback toestel), standaard uit favoriete klantenkaart; gebruikt door Lijst slimmer, winkelmodus en mandje | Gat 2, 6 | `useVoorkeurWinkel` (nieuw), `planprofiel` of `stores` | Keuze blijft na herladen en op tweede toestel (na migratie); zonder tabel: toestel + label | unit, E2E twee-toestellen, PGlite | **ja**: herzie 0001 als **0029_winkels** (alleen `stores` + volgorde; sjablonen/merken apart) | nee | M | D-03 | RLS-voorstel → akkoord nodig voor productie |
| D-05 | **Afdelingsvolgorde per winkel, gedeeld in het gezin** (BUG-087) | Gat 6 | `winkelvolgorde.ts` → winkelrij | Volgorde volgt de gekozen winkel; gezinsleden zien dezelfde; lokale volgorde wordt eenmalig overgenomen, niets verloren | unit, E2E, PGlite (4 rollen) | ja (0029) | nee | M | D-04 | Gezins-RLS |
| D-06 | **Schermen via `SupermarktProvider`**: Lijst, winkelmodus, Lijst slimmer en mandje vragen de provider (lokaal = exact huidig gedrag) | Gat 8 | `provider.ts`, `boodschappen.tsx`, `Winkelmodus.tsx` | Alle bestaande lijst/winkelmodus-specs ongewijzigd groen; geen tweede systeem | provider.test (zelfde uitkomst), lijst.spec, winkelmodus.spec, fase7-agenten.spec | nee | nee | M | D-03 | Groot bestand; kleine stappen |
| D-07 | **Lijst exporteren en overdragen** (Z1/Z2): "Kopieer mijn lijst", "Deel", "Druk af", "Open de webwinkel van <winkel>" (alleen geverifieerde startpagina; tekst "je bestelt zelf bij de winkel") | Gat 4 | nieuw paneel in Lijst + `mandje.tsx` | Werkt zonder netwerk (kopiëren/afdrukken); link opent nieuw tabblad met `rel=noopener`; nooit "besteld" | unit (tekstopmaak, per afdeling), E2E (klembord nagebootst) | nee | nee | S | D-03 | Laag |
| D-08 | **Mandje verbeteren (testmodus)**: actieve lijst i.p.v. eerste; mandje bewerken na "klaar"; geschiedenis (na 0024); vervangen/verwijderen per regel; "overdragen" (D-07) i.p.v. alleen testkenmerk | Gat 12 | `routes/mandje.tsx` | Zonder `?lijst` = actieve lijst (zelfde als Lijst); TEST-label blijft overal | E2E fase7 uitgebreid, unit | nee (0024 bestaat) | nee | M | D-07 | Laag |
| D-09 | **Eigen prijs invullen** (Z5): op lijstregel of in de winkelmodus "Wat kostte dit?" → bewaard met datum + winkel; label "jouw prijs van <datum>" | Gat 1, 3 | nieuw `prijzen/eigen.ts`, winkelmodus | Prijs telt in budget met label; ouder dan 60 dagen → "ouder"; wissen kan; export/verwijderen account neemt het mee | unit, E2E, PGlite | **ja**: 0030_prijs_waarnemingen (eigen rijen; gezin leest mee) | nee | M | D-01, D-04 | AVG-register bijwerken |
| D-10 | **Vergelijken tussen winkels (eerlijk)** (Z9): zelfde lijst → per winkel: totaal van gekende prijzen, "n van m met prijs", ontbrekend, oudste prijsdatum; geen "beste keuze" als de dekking < 70 % | Gat 3 | nieuw `prijzen/vergelijk.ts` + scherm vanaf Lijst | Nooit een winnaar op basis van onbekende prijzen; uitleg in gewone taal | unit (dekking, ontbrekend), E2E scenario 4 | ja (via 0030) | nee | L | D-01, D-09 | Verwachtingen: zeg duidelijk dat het jouw/gemelde prijzen zijn |
| D-11 | **Budgetcoach**: weekoverzicht "gepland vs. budget", grootste kostenposten, 3 goedkopere ruilvoorstellen (bestaande engine), trend uit `budget_weken` | Gat 7 | `WeekBudget.tsx`, `budget-geschiedenis.ts`, assistent-intent "hoeveel geef ik uit" | Eén bron (D-12); elk voorstel met Doe maar + ongedaan; allergie hard | unit, E2E scenario 2 | nee (0013/0014 bestaan) | nee | M | D-01, D-12 | Laag |
| D-12 | **Weekbudget: één bron** — lees account als die bestaat, toestel alleen als terugval, eenmalige overzet met keuze bij verschil | Gat 7 | `useWeekbudget.ts` | Geen stil overschrijven (zoals voeding-sync); twee toestellen gelijk | unit, E2E twee-toestellen | nee | nee | S | — | Laag |
| D-13 | **Productinfo via streepjescode (Open Food Facts)** — alleen als extra info/waarschuwing, nooit enige veiligheidsbron; server-proxy met cache; bronvermelding ODbL | Productmatching zonder prijzen | `supermarkt/open-food-facts.server.ts` (adapter + TEST-adapter) | Zonder netwerk/akkoord: testadapter gelabeld; allergie blijft `veiligheid.ts` | unit (adapter, mapping allergenen), E2E met testadapter | nee | **ja**: netwerk + licentie (jurist: share-alike) → **G tot akkoord** | M | D-06 | Juridisch (ODbL) |
| D-14 | **Gemelde prijzen (Open Prices)** als "oudere prijs" | Prijsdekking | adapter zoals D-13 | Altijd met datum en plaats; nooit "actueel" | unit | nee | **ja** (G) | M | D-01, D-13 | Dekking BE onbekend |
| D-15 | **Echte winkelpartner** (prijzen, voorraad, mandje, checkout) achter `SupermarktProvider`, server-side | Gat 5 | `provider.ts` + serverfunctie | Pas na contract; testprovider blijft voor tests | contracttests tegen nagebootste API | mogelijk | **ja** (G) | L | D-06 + partnerakkoord | Contract, kosten, AVG |

#### Stand M9-D (8 december 2026, uitgevoerd op `claude/sleepy-euler-eghoc3`)
| ID | Stand | Wat er nu is | Bewijs |
|---|---|---|---|
| D-01 | **Af** | `src/lib/prijzen/herkomst.ts`: vijf soorten + bron (winkel/eigen/gemeld/richtprijs/test), 60 dagen → "Oudere prijs", testprijs altijd "Testprijs (verzonnen)"; `budget.ts` kreeg `kostMetHerkomst`/`schatLijstMetHerkomst` naast de bestaande functies (totalen ongewijzigd) | herkomst.test, kosten-een-bron.test groen |
| D-02 | **Af** | `PrijsLabel` (+ "Waar komt deze prijs vandaan?") op Lijst, Week, recept, mandje, budget, vergelijken | scenario-02/03/04, budget.spec |
| D-03 | **Af** | `src/lib/supermarkt/winkels.ts` is de enige ketenlijst; `WINKELS` en `WINKELS_MET_INDELING` lezen eruit (zelfde inhoud) | winkels.test, verdelen.test, lijst-slimmer.test |
| D-04 | **Af in app-code** (account na 0029) | `useMijnWinkels`: voorkeurswinkel, levering, minimum; zonder tabel op dit toestel met label | scenario-04 (voorkeurswinkel), PGlite winkels-prijzen.mjs |
| D-05 | **Af in app-code** (na 0029) | `useGedeeldeVolgorde`: volgorde van de voorkeurswinkel gedeeld; lokale volgorde eenmalig overgenomen, nooit stil verloren | PGlite (eigenaar, lid, kijker, uitgenodigd, buitenstaander) |
| D-06 | **Deels** | Lijst leest en bewaart de afdelingsvolgorde via `kiesSupermarkt()` (lokaal = exact hetzelfde); mandje via de testprovider. Winkelmodus en Lijst slimmer roepen de lokale functies nog rechtstreeks aan | lijst.spec, winkelmodus.spec, provider.test |
| D-07 | **Af** | `LijstOverdragen`: kopiëren, delen, afdrukken, "Open de webwinkel van …" (nieuw tabblad, `noopener`), zoeklinks per product (gemarkeerd als niet nagekeken) | overdracht.test, scenario-03 |
| D-08 | **Af** | Mandje volgt de actieve lijst (BUG-243), voorraad, voorkeur (goedkoopst, per kilo, bio …), prijs per kilo/liter en overschot, status (nooit "besteld"), geschiedenis | matching.test, mandje-geschiedenis.test, scenario-03/10, fase7-agenten.spec |
| D-09 | **Af in app-code** (account na 0030) | "Wat kostte dit?" op Vergelijken, met wissen + ongedaan maken; label "Jouw prijs van …" | eigen.test, scenario-04/10 |
| D-10 | **Af in app-code** (na 0030) | `/vergelijken`: alleen gemeenschappelijke prijzen tellen; < 70 % dekking = geen winnaar; levering/minimum; kiezen, verdelen (met ongedaan maken, BUG-244), voorkeurswinkel | vergelijk.test, scenario-04 |
| D-11 | **Af** | `/budget`: gepland vs. budget, per dag/maaltijd/persoon/moment, grootste posten, "Maak dit menu goedkoper", echt uitgegeven (toestel tot 0030), vorige weken, goedkope recepten met filters (allergie hard) | budget-overzicht.test, scenario-02 |
| D-12 | **Af** | `beslisWeekbudget`: account wint alleen als het toestel niet veranderde; bij twee verschillende bedragen kiest de gebruiker (`BudgetKeuze`) | budget-bron.test, scenario-10 |
| D-13 | **G** (skelet) | `adapters/open-food-facts.ts`: productinfo + allergenen alleen als extra waarschuwing; uit, geen netwerk | adapters.test (fixtures) |
| D-14 | **G** (skelet) | Open Prices → altijd "Gemelde prijs van …" (soort ouder) | adapters.test |
| D-15 | **G** (skelet) | `adapters/winkels.ts`: Colruyt/Collect&Go, Delhaize, Carrefour, AH, Jumbo; contract voor een partner via de Foodlo-server; uit, geen netwerk | adapters.test |

Migratievoorstellen (niet uitgevoerd): **0029_winkels** (vervangt het `stores`-deel van 0001, dat nooit liep:
`in_groep` bestaat niet) en **0030_prijs_waarnemingen** (+ `budget_weken.werkelijk`). Getest op PGlite
(`tests/rls/winkels-prijzen.mjs`, 50 controles, heen + terug + heen) en in de migratierepetitie.

### M9-C — Consumentenkringloop en consistentie
| ID | Wat | Waarom | Waar | Acceptatie | Tests | Migr. | Extern | Omv. | Afh. | Risico |
|---|---|---|---|---|---|---|---|---|---|---|
| C-01 | **Kringloop-ketentest**: portie wijzigen → ingrediënten → lijst → kost → mandje; recept uit week weg → lijst; voorraad → niet kopen; allergie → nergens onveilig | Consistentie MASTER-M9 | nieuwe `tests/e2e/kringloop-m9.spec.ts` | Eén spec bewijst elke koppeling | E2E 3 breedtes | nee | nee | M | D-08 | — |
| C-02 | **Knop zonder actie** wegwerken: "Extra pakket kopen" → uitleg + "Vraag het ons" (zoals op Credits), geen uitgeschakelde knop | Gat 13 | `instellingen.tsx` | Geen uitgeschakelde knop zonder uitleg; tekst zegt wat wél kan | E2E, a11y | nee | nee | S | — | Laag |
| C-03 | **Dode code** verwijderen of documenteren: `NieuweSuggesties.tsx` (BUG-014), `InstallatieTip.tsx`, `weer.ts haalWeer()` | Gat 14 | idem | tsc/vitest groen; geen import kwijt | tsc, vitest | nee | nee | S | — | "Geen functionaliteit verwijderen": alleen ongebruikte code; vastleggen in DECISIONS_LOG |
| C-04 | **Voedingswaarden testen** (`berekenVoeding`) | Gat 15 | nieuwe `voeding.test.ts` | Bekende recepten → verwachte waarden | unit | nee | nee | S | — | — |
| C-05 | **Voorraad aftrekken na koken**: bestaat al als kwaliteit-20 test 10; alleen opnemen in acceptatiescenario 7 | Bewijs bundelen | `tests/e2e/kwaliteit-20.spec.ts` | Scenario 7 hergebruikt de stap | E2E | nee | nee | S | — | — |
| C-06 | **Budgetgeschiedenis** E2E op het scherm | Gat 15 | `useBudgetGeschiedenis` | Week afsluiten → rij zichtbaar; zonder tabel → toestel/uitleg | E2E | nee | nee | S | — | — |
| C-07 | **Meerdere weken plannen** ("plan ook volgende week") | Audit §5 | planner | Tweede week gebruikt variatie-weken; lijst per week of samen (keuze) | unit, E2E | nee | nee | M | — | Lijstsync over weken |
| C-08 | **`boodschappen.tsx` opsplitsen** in componenten zonder gedragswijziging (vóór D-06) | Onderhoud | `src/routes/boodschappen.tsx` → `src/components/lijst/*` | Alle lijst-specs ongewijzigd groen; geen herformattering van ongeraakte code (BUG-147) | lijst.spec, winkelmodus.spec, kwaliteit-20 | nee | nee | M | — | Merge-conflicten met Lovable: klein houden |
| C-09 | **Beveiliging prio 1 voorbereiden** (BUG-095 server-afdwinging aal2 voor beheerfuncties in app-code; BUG-097/163/164 blijven voorstel 0002/0025) | Gat 9 | `admin.functions.ts`, `mfa-beleid.ts` | Beheerfunctie weigert bij aal1 als `mfa_required`; test toont het | unit, E2E eigenaar-beveiliging | nee (app-code) / ja (RLS, bestaand voorstel) | toestemming voor RLS | M | — | Eigenaar niet buitensluiten: noodroute documenteren |
| C-10 | **Ketenconsistentie budget ↔ planner ↔ assistent**: zelfde kost en label in "Vraag Foodlo" ("wat kost mijn week?") | Consistentie | `assistent/intentie.ts` | Zelfde getal als WeekBudget, met label | intentie.test, vraag-foodlo.spec | nee | nee | S | D-01 | — |

### M9-E — Creators, community, partners
| ID | Wat | Waarom | Waar | Acceptatie | Tests | Migr. | Extern | Omv. | Afh. | Risico |
|---|---|---|---|---|---|---|---|---|---|---|
| E-01 | **Statistieken voor makers zelf** (weergaven, bewaard, gekookt, volgers; geaggregeerd, geen persoonsgegevens) | Scenario 6 | `maker.tsx`, nieuw `makers-statistiek.ts` | Alleen eigen cijfers; kleine aantallen (< 5) afgerond/verborgen | unit, PGlite (maker ziet geen individuen), E2E | mogelijk (view op 0008/0021) | nee | M | — | Privacy |
| E-02 | **Creator-scenario als één E2E** (profiel → publiceren → video-link → volgers → statistieken → melden/moderatie) | Scenario 6 | `tests/e2e/creator-m9.spec.ts` | Volledige keten groen in demo | E2E | nee | nee | M | E-01 | — |
| E-03 | **Gesponsord label overal** (Ontdek, recept, kookstand, planner-voorstel, lijst als product van partner) | Geen verborgen sponsoring | `GesponsordPlek.tsx`, planner | Elke gesponsorde bron draagt het label tot in de lijst | E2E partner-portaal uitgebreid | nee | nee | S | — | Juridisch label |
| E-04 | **Partnerproducten ↔ supermarkt**: partnerproduct mag nooit stil een lijstregel vervangen; alleen als gelabeld voorstel | MASTER-M9 | `partner.producten.tsx`, `lijst-slimmer.ts` | Geen sponsoring in "goedkoper"-voorstellen zonder label | unit | nee | nee | S | D-06 | — |
| E-05 | Makerabonnement / premium / uitbetalingen echt | Verdienmodel | `betalen/*` | — | — | — | **ja** (provider, jurist, btw) | L | beslissing | **G** |

**Stand M9-C en M9-E (9 dec 2026):** C-01, C-02, C-04, C-05, C-06, C-07, C-09, C-10, D-06 (rest) en BUG-247
**af** (zie FUNCTIEMATRIX-M9 §6). C-03 **gedocumenteerd, niet verwijderd** (dode-code.test bewaakt het; weghalen =
beslissing eigenaar). C-08 **niet gedaan**: `boodschappen.tsx` deelt te veel toestand tussen de delen om het zuiver
mechanisch op te splitsen; aparte ronde. E-01 t/m E-04 **af** (E-01 volledig na voorstel 0031, niet uitgevoerd);
E-05 blijft **G**. Scenario 8 als `tests/rls/acceptatie-08.mjs` (53/53). Gevonden en opgelost: BUG-249 t/m BUG-252.

### M9-F — Mobiel, toegankelijkheid, prestaties
| ID | Wat | Waarom | Waar | Acceptatie | Tests | Migr. | Extern | Omv. | Afh. | Risico |
|---|---|---|---|---|---|---|---|---|---|---|
| F-01 | **Nieuwe M9-D-schermen** (vergelijken, prijslabel, export, voorkeurswinkel) bij 200 %, Extra duidelijk, 360 px, toetsenbord | Kwaliteitsregel | nieuwe schermen | Geen afkapping; focus zichtbaar; doelgrootte ≥ 24 px (2.5.8), knoppen min-h-14 | a11y-m7-wcag22-patroon, mobiel-breedtes, schermen | nee | nee | M | M9-D | — |
| F-02 | **Offline**: lijst exporteren/kopiëren en prijslabels werken offline; vergelijken zegt "offline, laatst bekende prijzen van <datum>" | Scenario 10 | offline-cache | Geen foutscherm offline | m7-offline-patroon | nee | nee | S | D-07, D-10 | — |
| F-03 | **PWA/deelmenu/camera** waar emuleerbaar (scenario 9) | Scenario 9 | bestaand | Gedocumenteerd wat emuleerbaar is | E2E | nee | toestellen = **G** | S | — | — |
| F-04 | **Bundelgrootte** van nieuwe modules (vergelijken lui laden) | Prestatie | `scripts/bundelmeting.mjs` | Ingang niet groter dan M7-meting + 5 kB gzip | bundelmeting | nee | nee | S | M9-D | — |
| F-05 | iOS-project, native push, echte toestellen en schermlezer | Lancering | — | — | — | — | **G** (#22, BUG-086) | L | beslissing | — |

### M9-G — Regressie en 10 acceptatiescenario's
| ID | Scenario | Vandaag mogelijk? | Wat ervoor nodig is | Test (voorstel) | Omv. |
|---|---|---|---|---|---|
| G-01 | 1 Nieuwe gebruiker | Ja (nieuwe-gebruiker-volledig.spec dekt bijna alles) | koken-stap toevoegen | `acceptatie-01-nieuw.spec.ts` | S |
| G-02 | 2 Budgetgebruiker | Deels (richtprijzen) | D-01, D-04, D-11 | `acceptatie-02-budget.spec.ts` | M |
| G-03 | 3 Online boodschappen | Deels (testmandje) | D-07, D-08; echte checkout = G | `acceptatie-03-online.spec.ts` (eindigt bij overdracht, TEST-label) | M |
| G-04 | 4 Winkel vergelijken | Nee | D-09, D-10 | `acceptatie-04-vergelijk.spec.ts` | M |
| G-05 | 5 Gezin | Ja in demo (gezin-leden, samenwerking, mee-eters-veilig) | lijst-sync tussen twee leden in één spec | `acceptatie-05-gezin.spec.ts` | M |
| G-06 | 6 Creator | Deels | E-01, E-02 | `acceptatie-06-creator.spec.ts` | M |
| G-07 | 7 Voorraad/verspilling | Ja in demo | C-05 | `acceptatie-07-voorraad.spec.ts` | S |
| G-08 | 8 Privacy A/B, gezinnen, partner, maker | Ja (PGlite rls-*.mjs + privacy.spec) | bundelen + maker/partner-isolatie in één script | `tests/rls/acceptatie-08.mjs` + E2E | M |
| G-09 | 9 Mobiel | Deels (emulatie) | F-03 | `acceptatie-09-mobiel.spec.ts` | S |
| G-10 | 10 Foutafhandeling (geen netwerk, API weg, product niet gevonden, prijs onbekend, mandje mislukt, bestelling niet bevestigd) | Deels | D-01, D-08, F-02 | `acceptatie-10-fouten.spec.ts` | M |
| G-11 | **Volledige regressie** (alle projecten, PGlite, staging-tests, lint-ratchet) + `npm run schermen` voor/na | Ja | einde van elke fase | bestaande suites | M |

## 3. Voorgesteld bouwplan (volgorde)
1. **M9-D deel 1 — fundament zonder migratie** (± 2–3 sessies): D-03 → D-01 → D-02 → D-12 → C-08 (opsplitsen,
   nodig vóór D-06) → D-06 → D-07 → D-08 → D-11. Bewijs: G-02, G-03 (tot overdracht), G-10 (deels).
2. **M9-D deel 2 — met migratievoorstellen** (± 2 sessies): 0029_winkels (D-04, D-05) en 0030_prijs_waarnemingen
   (D-09) als voorstel + PGlite; app-code met `useModuleBeschikbaar` + toestelterugval; dan D-10 (vergelijken).
   Bewijs: G-04. **D-13/D-14/D-15 blijven G** tot akkoord (netwerk, licentie, partner).
3. **M9-C — kringloop en consistentie** (± 1–2 sessies): C-01, C-10, C-02, C-03, C-04, C-05, C-06, C-09 (app-code), C-07.
   Bewijs: G-01, G-05, G-07.
4. **M9-E — creators/community/partners** (± 1 sessie): E-03, E-04, E-01, E-02. Bewijs: G-06, G-08.
5. **M9-F — mobiel/a11y/prestaties** (± 1 sessie, deels doorlopend per fase): F-01, F-02, F-04, F-03.
   Bewijs: G-09.
6. **M9-G — regressie en acceptatie** (± 1 sessie): G-01 … G-11, schermen voor/na, eindrapport met de vijf
   eindcategorieën van MASTER-M9.

**Waarom deze volgorde:** prioriteit 1 (veiligheid) zit in M9-C maar de RLS-delen wachten op toestemming; wat zonder
toestemming kan (C-09 app-code) mag naar voren als de hoofdsessie dat wil. Het fundament van M9-D (prijsherkomst,
één winkelbron, provider in de schermen) is nodig voor alles erna en vraagt geen migratie.

## 4. Wacht op toestemming of extern (G)
| Wat | Wie beslist | Blokkeert |
|---|---|---|
| Migraties 0006–0028 op staging/productie (GO alleen 0009/0010/0027, enkel staging) | Eigenaar | 29 functies in productie |
| Nieuwe voorstellen 0029/0030 uitvoeren | Eigenaar | D-04, D-05, D-09, D-10 in productie |
| RLS-herstel BUG-097/163/164 (0002, 0025) | Eigenaar | Prio-1-veiligheid in productie |
| Open Food Facts / Open Prices (netwerk + ODbL share-alike) | Eigenaar + jurist | D-13, D-14 |
| Winkelsamenwerking of affiliate | Eigenaar (juridisch bindend) | D-15, echte checkout |
| GS1-lidmaatschap | Eigenaar (kost geld) | betrouwbare GTIN-koppeling |
| AI-staging-sleutel | Eigenaar | taalmodel, foto-AI |
| Betaalprovider, btw, uitbetalingen | Eigenaar + jurist | E-05 |
| Weerlicentie | Eigenaar | echte weerbron |
| Echte toestellen, schermlezer, iOS-shell | Eigenaar | F-05 |

## 5. Risico's van dit plan
- **Verwachting "supermarktvergelijker"**: zonder winkelpartner zijn vergelijkingen gebaseerd op eigen of gemelde
  prijzen. De app moet dat elke keer zeggen; anders schaadt het vertrouwen meer dan het helpt.
- **Groot lijstbestand**: wijzigingen in `boodschappen.tsx` botsen makkelijk met Lovable-synchronisatie; daarom
  eerst opsplitsen zonder gedragswijziging (C-08), met de bestaande specs als vangnet.
- **Nieuwe tabellen** maken de afstand demo ↔ productie nog groter zolang staging er niet is.

## 6. Stand na M9-F en M9-G (9 december 2026)
Volledige uitkomsten per scenario: `ACCEPTATIE-M9.md`. Bugs: BUG-254 … BUG-258.

| ID | Stand | Bewijs |
|---|---|---|
| F-01 | **Af** — /budget, /vergelijken, makersstatistiek, vorige weken, meerdere weken, mandje/export: axe zonder ernstige fouten (licht + Extra duidelijk 200 %), geen horizontale scroll op 360/390 px, doelen ≥ 44 px, focus zichtbaar en niet bedekt. Gevonden: BUG-254, 255, 257 (opgelost) | `a11y-m9.spec.ts` (4 tests; mobiel-390 en desktop) |
| F-02 | **Af** — lijst kopiëren/meenemen offline (ook alleen toetsenbord), vergelijken zegt offline "laatst bekende prijzen" | `a11y-m9` (F-02/F-03), `scenario-10-fouten` |
| F-03 | **Af waar emuleerbaar** — manifest, iconen, service worker + offline-scherm, offline afvinken en herstel, delen (nagebootst deelmenu, kopiëren als terugval), share target. Echte toestellen/camera = G | `scenario-09-mobiel.spec.ts` (4 tests) |
| F-04 | **Af** — ingang 236,9 kB gzip (M7: 236,3 kB; grens +5 kB) | `node scripts/bundelmeting.mjs` exit 0 |
| F-05 | **G** — iOS-shell, echte toestellen, schermlezer | beslissing eigenaar |
| G-01 | **A** | `scenario-01-nieuwe-gebruiker.spec.ts` |
| G-02 | **A** (richt-/testprijzen gelabeld) | `scenario-02-budget.spec.ts` |
| G-03 | **D** tot de overdracht; officiële checkout = G | `scenario-03-online.spec.ts` |
| G-04 | **B** (app-code af; account na 0029/0030) | `scenario-04-vergelijken.spec.ts` |
| G-05 | **A** in de demo; `zoek_gebruiker`/`nodig_gezinslid`/`accepteer_gezin` alleen nagebootst (niet in de repo-migraties) | `scenario-05-gezin.spec.ts` |
| G-06 | **A** in de demo (na 0008/0021/0031); betaalde abonnementen = G | `scenario-06-creator.spec.ts`, `creator-m9.spec.ts` |
| G-07 | **A** | `scenario-07-voorraad.spec.ts` |
| G-08 | **A** — PGlite (alle voorstellen samen) + E2E in de schermen (strikte nabootsing, met negatieve controle) | `tests/rls/acceptatie-08.mjs`, `scenario-08-privacy.spec.ts` |
| G-09 | **A waar emuleerbaar**, rest G | `scenario-09-mobiel.spec.ts` |
| G-10 | **A** | `scenario-10-fouten.spec.ts` |
| G-11 | **Af** — zie `ACCEPTATIE-M9.md` §3 (echte aantallen en exitcodes) | — |

**Bugs uit de eindregressie (10 december 2026):** BUG-260 (scenario-05, test robuuster), BUG-261
(twee Playwright-runs tegelijk op dezelfde nep-databank, procesfout), **BUG-262 (app: /mandje herrenderde
eindeloos door een nieuwe lege lijst bij elke render, opgelost)**, BUG-263 (scenario-03, focus-wedloop in de
test, opgelost). Zie `docs/foodloapp-v2/BUG-REGISTER.md` en `ACCEPTATIE-M9.md` §3.
