# Beslissingenlog
**Bron van waarheid voor:**
- genomen beslissingen (met datum);
- open beslissingen;
- gates G1–G8;
- tegenstrijdigheden tussen documenten.

**Put uit:**
- `docs/foodloapp-v2/BESLISSINGEN-EIGENAAR.md` (blijft geldig voor de details van #1–#33 en B1–B9);
- `V2-IMPLEMENTATION-PLAN.md` (gates).

## 1. Gates (goedkeuring van de eigenaar vereist)
| Gate | Wat |
|---|---|
| G1 | Migratie op een gedeelde of echte databank (staging met echte infrastructuur, productie) |
| G2 | Wijziging aan RLS of rechten op een echte databank |
| G3 | Push of merge naar `main` of een Lovable-branch; elke merge van een PR |
| G4 | Deploy |
| G5 | Betalingen activeren |
| G6 | Geheimen roteren |
| G7 | Een functie of dode code verwijderen |
| G8 | Gegevens corrigeren of wissen op productie. Voorheen wel gebruikt maar niet gedefinieerd; vastgelegd op 2026-11-13 (T7). |
| G9 | Externe uitgaven: betaalde diensten, accounts, licenties |

**Altijd toegestaan, zonder aparte goedkeuring:** werk op een featurebranch, lokale tests, de nep-databank, documentatie, en pushen naar de featurebranch.

## 2. Genomen beslissingen
| ID | Datum | Beslissing | Gevolg |
|---|---|---|---|
| B1, B2, B4, B7, B8, B9 | ≤ 2026-11-11 | Zie BESLISSINGEN-EIGENAAR §A | — |
| BUG-112 | 2026-11-11 | De voorraad van het gezin is zichtbaar voor actieve leden | Behouden |
| D-2026-11-12-1 | 2026-11-12 | Schermreview top 10 aanpakken (productronde 1) | PR #1 |
| D-2026-11-12-2 | 2026-11-12 | Werken op featurebranches met PR's naar `v2/dev`, nooit automatisch mergen | Zie §1 |
| **D-2026-11-13-1** | 2026-11-13 | **Optie B, gefaseerde lancering.** **F1:** persoonlijke allergieën, voorkeuren en uitsluitingen op het account; de bestaande gezinsplanning; alle consumentenfuncties; de 14 invoermanieren; de assistent. **F2:** gezinsuitbreiding (allergieën en voorkeuren per lid, uitgebreide planning, eigen verzamelingen). **F3:** het commerciële geheel. Het Growth OS blijft architecturaal mogelijk, zonder F1 te vertragen. | MASTER_PRODUCT_VISION §4, COMPLETE_PRODUCT_INVENTORY §3 |
| **D-2026-11-13-2** | 2026-11-13 | Persoonlijke allergieën en gevoelige voedingsinformatie gaan **nooit** naar externe AI-diensten; er komt een expliciete privacylaag | AI_ARCHITECTURE §2 |
| **D-2026-11-13-3** | 2026-11-13 | **Ronde 2 goedgekeurd** (12 punten, DEVELOPMENT_ROADMAP §2), inclusief de privacyfix BUG-142 en de betaalpoort op de server BUG-143 | Uitvoeren op de featurebranch |
| D-2026-11-13-4 | 2026-11-13 | 0004 eerst technisch controleren en op staging uitvoeren; **0005 niet aanmaken of uitvoeren** | DATABASE_ARCHITECTURE §3, §5 |
| D-2026-11-13-5 | 2026-11-13 | Werken op de bestaande featurebranch `claude/sleepy-euler-eghoc3` | — |
| D-2026-11-13-6 | 2026-11-13 | Het AI Marketing & Growth OS is een **volledig afzonderlijk project**, alleen als concept. Het wordt niet in Foodlo gebouwd en code en documentatie worden niet vermengd. | INDUSTRY_AND_GROWTH_FUTURE beschrijft alleen de grens |
| D-2026-11-13-7 | 2026-11-13 | De volledige voorgeschiedenis telt. Elke eerder besproken wens blijft traceerbaar. Fasering bepaalt wanneer iets gebouwd wordt, niet of het blijft. | PRODUCTMATRIX §L (aanvullende wensen) |
| **D-2026-12-01-E** | 2026-12-01 | Productbeslissingen 1–7 van de eigenaar (planner uit eigen + catalogus + makers; allergieën persistent; "Recepten" en "Mijn kookprofiel"; waarschuwingen blijven; lijst volgt het menu automatisch; premium eerst onderzoeken; echte AI alleen in staging) | Uitgevoerd in M1 (1, 3, 5) en volgende onderdelen |
| D-2026-12-01-M1a | 2026-12-01 | Startcatalogus = **statisch bestand in de app** (`src/lib/startcatalogus-data.ts`, 66 eigen recepten), naast de tabel `inspiration_recipes`; bij gelijke titel wint de tabel. Labels glutenvrij/notenvrij/snel/budget worden berekend, niet met de hand gezet | Werkt in productie zonder migratie; geen AI-foto's (ontworpen omslag, N-3) |
| D-2026-12-01-M1b | 2026-12-01 | Een gekozen catalogus- of makerrecept wordt bij "Bewaar dit menu" als **kopie** in het kookboek gezet (geen verwijzing): lijst, kost, kookstand en feedback werken dan met een gewoon recept. Ongedaan maken haalt de kopieën weer weg. Exclusieve makerrecepten tellen niet mee | `planner/bronnen-db.ts` |
| D-2026-12-01-M1c | 2026-12-01 | Eigen recepten krijgen +3 voorrang, gevolgde makers +1, catalogus 0. "Vul aan met nieuwe recepten" staat standaard aan en is per toestel uit te zetten | `engine.ts` (`BRON_VOORRANG`) |
| D-2026-12-01-M1d | 2026-12-01 | Veiligheid boven volledigheid: eet iemand mee met een eigen account wiens voorkeuren je niet mag lezen, dan stelt Foodlo die dag geen recept buiten je kookboek voor (de server kan dat nog niet beoordelen) | `onzekerBuitenKookboek` |
| D-2026-12-01-M1e | 2026-12-01 | Lijst volgt het menu: "automatisch" is standaard, "eerst vragen" is een keuze op het toestel (geen migratie). Voorraad telt alleen mee als je ze bijhoudt | `lijst-sync.ts` |
| D-2026-12-01-M1f | 2026-12-01 | Onboarding "Je eerste week" na welkom, 5 schermen. Vóór migratie 0010 gelden de allergieën en het strengste dieet van **iedereen samen** op het toestel (veilig, niets op het account). Nieuwe accounts in de nep-databank starten met `onboarding_klaar = false`, zoals productie | `eerste-week.ts`; aanname: kolomstandaard in productie is `false` (niet nagekeken in het live schema, N-2) |
| D-2026-12-01-M1g | 2026-12-01 | A-036: koppelen van een gezinsprofiel aan een account kan niet in app-code (RLS 0010 verbiedt het terecht). Tot voorstel 0027: duidelijke melding "waarschijnlijk dezelfde persoon", de allergieën van het profiel blijven gelden | 0027 = RLS-voorstel, vraagt akkoord (G2) |
| D-2026-12-01-M1h | 2026-12-01 | Voorraad blijft bereikbaar als tweede tab binnen "Recepten" (zoals voorheen binnen "Keuken"), via "Nieuw › Iets in de voorraad" en vanaf Lijst na het winkelen | Geen extra tab in de onderbalk |
| **D-2026-12-21-1** | 2026-12-21 | Alle databankvoorstellen 0001–0038 mogen uitgevoerd worden op een **aparte testomgeving (staging)**, met eerst een back-up. Niet op productie. | Uitvoering door de eigenaar of na zijn startsein; productie blijft gate G1/G2 |
| **D-2026-12-21-2** | 2026-12-21 | **Enkel de beheerder van het gezin** mag iemand uitnodigen (niet elk lid). | Voorstel 0032 (`nodig_gezinslid` weigert andere leden), serverfunctie `nodigUitGezin` controleert het nu al, `/gezin` toont niet-beheerders alleen de uitleg. Tests: `gezin-uitnodigen-0032.mjs`, `scenario-05-gezin.spec` |
| **D-2026-12-21-3** | 2026-12-21 | **Tweestapsverificatie verplicht voor beheer: direct.** | `MFA_AFDWINGEN = true` (`src/lib/mfa-beleid.ts`). Alleen beheerders met `mfa_required = true` moeten aal2 hebben (niemand buitengesloten vóór de factor is ingesteld). Gewone gebruikers: niet verplicht (toegankelijkheid) |

## 3. Open beslissingen
Op volgorde van wat de lancering het meest blokkeert. De nummers #1–#33 komen uit BESLISSINGEN-EIGENAAR.

| ID | Beslissing | Mijn advies | Blokkeert |
|---|---|---|---|
| **#1** | Staging aanmaken (een apart Lovable-project) | Ja, zonder echte gegevens | migraties, toesteltest, lancering |
| **#24/#25** | Ontwikkelaarsaccounts Apple en Google (organisatie of persoon) | Nu starten: een D-U-N-S-nummer kan tot 30 dagen duren | stores |
| **#22** | Website in de app, of de app meeleveren | Starten met de website in de app, plus een offline-scherm en native push; tegelijk een proef met de meegeleverde app (MOBILE_ARCHITECTURE §3) | iOS, stores |
| **#27** | Jurist: privacyverklaring, voorwaarden, storeteksten | Ja | stores |
| **#26** | Echte toesteltest: welke toestellen, wie test | 2 iPhones en 2 Android-toestellen | lancering |
| **N-1** | Opzet van 0004b: persoonlijke voeding op het account (DATABASE_ARCHITECTURE §4) | Akkoord op de opzet. Het migratiebestand komt pas daarna en wordt eerst op staging uitgevoerd. | F1-eis FR-I-03 |
| **N-2** | Toegang tot het live schema, alleen lezen, om te vergelijken (BUG-011, #4) | Ja | 0004 en elke migratie |
| **N-3** | Beeldbeleid voor de startrecepten: ontworpen omslag, eigen foto's, beeldrechten of AI-illustraties | De ontworpen omslag voor F1 en echte foto's voor de 20 populairste recepten | premium uitstraling |
| #2 | 2FA voor het Control Center | Ja, eerst op staging | beveiliging van beheer |
| #3, #5, #6, #12 | 0002, 0004, bewaartermijnen, inactieve accounts | Zie BESLISSINGEN-EIGENAAR | AVG |
| #8 | Help-artikels nalezen | Iemand die schrijft voor ouderen | hulp in productie |
| #15/#16, #21 | Weer, locatie, budget | F2 | — |
| #18/#23 | Proactieve en native push | Ja, opt-in, maximaal 1 per dag | Apple 4.2 |
| #19, #10, #14, #20 | AI-budget, aantal vragen, starten zonder generatieve AI, gezondheidsgegevens | #20 is beslist via D-2026-11-13-2 | — |
| #28–#32 | Creators, betaalprovider, huishoudmodel, teamleden, BCC | F2/F3 | — |
| #33 | Back-ups en PITR | Nakijken vóór de eerste migratie | migraties |

## 4. Tegenstrijdigheden (niets weggehaald)
| # | Tegenstrijdigheid | Oplossing | Stand |
|---|---|---|---|
| T1 | Verzamelingen en allergieën per lid in F1 of in F2 | Beslist: optie B (D-2026-11-13-1) | opgelost |
| T2 | Belofte "allergieën nooit naar AI" tegenover het vrije veld | BUG-142, ronde 2 | in uitvoering |
| T3 | Betaalpoort alleen in de interface | BUG-143, ronde 2 | in uitvoering |
| T4 | Migratienummers 0004 en 0005 dubbel gebruikt | Nieuwe nummering (DATABASE_ARCHITECTURE §2) | opgelost in de docs |
| T5 | Testaantallen verschillen per document | Alleen IMPLEMENTATION_STATUS telt, met datum | opgelost in de docs |
| T6 | AVG-AUDIT §9–10 verouderd (BUG-025/110) | Verwijzing bovenaan AVG-AUDIT | opgelost |
| T7 | G8 niet gedefinieerd | §1 | opgelost |
| T8 | Help Center 22 of 24 artikels | Code telt 24 | opgelost |
| T9 | Push-controle eist `v2/dev` | Script toelaten op featurebranches, `main` nooit (ronde 2) | in uitvoering |
| T10 | 8 overlappende plannen | `docs/foodlo/` als bron, oude docs met verwijzing | opgelost |
| T11 | `@capacitor/ios` zonder iOS-project | RELEASE_PLAN M1 | gepland |
| T12 | Growth OS staat nergens | INDUSTRY_AND_GROWTH_FUTURE | opgelost |
| T13 | De masteropdracht vraagt een document over het Growth OS in de Foodlo-documentatie, maar de aanvulling zegt documentatie niet te vermengen | Het document blijft, maar beschrijft alleen de grens vanuit Foodlo (D-2026-11-13-6). De visie van het Growth OS hoort in een eigen project. | opgelost; eigenaar kan anders beslissen |

## 2026-12-02 — M2: allergieën op al je toestellen (eigen beslissingen)
- **Bij gelijktijdig bewaren**: allergieën, intoleranties en "liever niet" samenvoegen (unie, veiligste kant), dieet van de laatste wijziging, met melding van wat er van het andere toestel bij kwam. Geen keuzevenster: de unie verliest nooit een allergie.
- **Toestel ↔ account verschillend**: de gebruiker kiest ("Ook op mijn account zetten" / "Hier weghalen, mijn account volgen"); tot dan geldt de unie.
- **Offline kopie**: alleen allergeencodes en dieet van het account op het toestel (`foodlo:kennismaking:account:<id>`), gewist bij afmelden en bij account verwijderen. Nodig om zonder internet veilig te blijven.
- **Schermen opnieuw tekenen** bij een wijziging van je accountvoeding (ook vanaf een ander toestel), met melding; een open venster sluit dan. Veiligheid boven gemak.
- **"Niet nu" / "Niet voor mij"** gaan naar `aanbeveling_feedback` (0006) zodra die bestaat; toestel blijft terugval.
- **Voorstel 0028** (servercheck leest ook persoonlijke_voeding van een gezinslid met account; serverklok voor `bijgewerkt_op`): alleen voorstel, apart akkoord nodig.

## 2026-12-02 — M3 Vraag Foodlo
- **Eén assistent, regels eerst.** Het taalmodel mag alleen vrije tekst omzetten naar dezelfde opdrachten of een kort kookantwoord geven; uitvoeren gebeurt nooit zonder voorstel + "Doe maar".
- **Recept aanpassen in het gesprek = altijd een variant (kopie).** Het origineel aanpassen blijft alleen via "Pas dit recept aan" in het paneel (met versie en ongedaan maken).
- **Lovable-gateway voor Vraag Foodlo standaard uit** (`FOODLO_AI_ASSISTENT_LOVABLE`): anders zou productie stil meer AI-kosten maken. Staging gaat via een eigen, generieke aanbieder met dagbudget.
- **Geheugen = bestaand voorkeurenprofiel** (`weekmenu.vermijd`, `weekmenu.perDag`), nooit vrije AI-tekst; allergieën en dieet worden uit een gesprek nooit bewaard (doorverwijzing naar Mijn allergieën).
- **"Te pittig"** wordt een voorstel om chili, sambal, cayennepeper en harissa te vermijden (bevestigen nodig); "te zout/flauw" geeft alleen een tip.
- **Strenger bij recepten buiten je kookboek (A-053):** ook een niet-leesbaar gezinslid zónder account sluit ze uit.

## 2026-12-02 — M4 Foodlo Capture
- **Bestanden zonder AI en zonder pakket.** PDF (tekstlaag) en .docx worden op het toestel gelezen met `DecompressionStream`; geen pdf.js/mammoth (geen nieuwe pakketten). Gescande PDF's worden niet als beeld gerenderd: eerlijk doorsturen naar "Foto van recept".
- **Meerdere foto's = één AI-oproep, één keer de kost van "foto lezen"**, hoogstens 4 foto's, vooraf verkleind tot 1600 px. Eerlijker per foto rekenen vraagt een wijziging in `credits_reserveren` (later, met akkoord).
- **Foto's lezen kiest de gebruiker zelf**: kiezen en lezen zijn nu twee stappen (eerst foto's verzamelen en ordenen, dan "Lees …"). Op het toestel (TextDetector) staat vóór de slimme hulp als de browser het kan.
- **Links zonder AI-sleutel** (demo, of AI faalt): paginatekst/bijschrift door dezelfde tekstparser; een video zonder recept wordt "link + bijschrift, vul aan" i.p.v. een fout. Met sleutel blijft AI de eerste keus na JSON-LD/microdata (gedrag productie ongewijzigd).
- **Testpagina's via `*.foodlo.test`** alleen als `SUPABASE_URL` lokaal is (`.test` bestaat nooit op internet): dubbele grendel, unit-getest.
- **Spraak in de kookstand alleen na een tik en een eenmalige toestemming**, met de uitleg dat Chrome via Google omzet. Strenge commando's (hele korte zin), zodat een gesprek geen stap verspringt.
- **Deelmenu → `/api/delen` (POST, multipart).** Bewaart niets, vraagt geen aanmelding; tekst gaat via de URL (ingekort tot ± 9 kB gecodeerd, met melding). Een gedeelde foto kan zonder opslag niet doorgegeven worden: opnieuw kiezen (eerlijke melding); later via service worker.
- **Na bewaren** eenmalig "Plan in / Zet op lijst / Kook nu" via sessionStorage (geen URL-parameter: links en bestaande tests blijven gelijk).

## 2026-12-02 — M5 Afronding
- **Beslissingen eigenaar verwerkt:** GO voor 0009/0010/0027 en voorstel 0027 **enkel op een aparte staging** met
  back-up en getest terugdraaiplan; staging bestaat nog niet → niets uitgevoerd, alles voorbereid (runbook).
  0026/0028/0006 en de rest: geen akkoord. `FOODLO_AI_ASSISTENT_LOVABLE` blijft uit. Productie buiten scope.
- **PR #1 is samengevoegd in `v2/dev`** (merge 0298850, met GO van de eigenaar, CI groen). Niet in `main`, geen
  productie. Vervolgwerk in draft PR #2 naar `v2/dev`.
- **Repetitie alleen op PGlite**, vier bundels; "bewuste resten" na `.down` alleen als het `.down`-bestand ze zelf
  uitlegt (bucket, ingetrokken auditrechten, enumwaarde).
- **0002 aangepast in plaats van 0008/0011/0012/0021** (A-059): één plek, en het doel van S7 (niets verklappen over
  andere accounts) blijft gehaald zonder `REVOKE`.
- **Eén terugknop in de kop met bestemming** (A-042); bij heel grote tekst alleen de pijl (A-021/A-043).
- **Keukenmaten blijven op de lijst** met "Heb je meestal al" (A-028): nooit stil weghalen; alleen basisproducten in
  een keukenmaat of zonder hoeveelheid.
- **Weekkaart: "Oplossen"** (A-007) alleen op Week; Vandaag en recept tonen de keuzes meteen (daar is het één gerecht).
- **Premium**: alleen onderzoek en voorstel (`PREMIUM-ONDERZOEK.md`), niets achter een betaalmuur.
- **Geen afhankelijkheden bijgewerkt** ondanks 5 "high"-meldingen (`bun audit`): bun.lock mocht niet veranderen;
  advies zod 4 (P2) in SECURITY-REVIEW-V2.


## 2026-12-03 — M6 Alles afwerken wat zonder externe toegang kan
- **Variatie over 3 weken (A-010) is een zachte regel.** Hetzelfde gerecht in de vorige 14 dagen: −8, 15–21
  dagen: −5; hetzelfde eiwit vaker dan 3 keer in 14 dagen zakt; een eiwit dat al twee weken niet op het menu
  stond krijgt +1,5 met de reden "Afwisseling: al twee weken geen …" (alleen als het menu echt twee weken
  teruggaat). Veiligheid en mee-eters blijven harde filters; een dag blijft nooit leeg door variatie.
- **Restjesdag voorstellen, niet opleggen.** Foodlo toont één kaart "Nog restjes? Maak … een restjesdag" met de
  geregistreerde restjes (zelfde veiligheidsregel als op Vandaag); pas na een tik wordt die dag een restjesdag,
  met ongedaan maken. Zonder registratie veronderstelt Foodlo geen restjes.
- **Ideeën uit Ontdek (`inspiration_recipes`) tellen mee als plannerbron**, alleen met een ingrediëntenlijst waarvan
  minstens 60 % een hoeveelheid heeft (anders klopt kost en lijst niet; zonder lijst geen allergiecontrole).
  Volgorde bij gelijke titel: maker > idee > catalogus. Label "Nieuw voor jou".
- **Gedeelde foto (A-056) blijft op het toestel.** De service worker vangt alleen POST `/api/delen` met foto's op,
  bewaart ze in de cache `foodlo-gedeeld-v1` (hoogstens 4, 15 MB, 10 minuten) en "Nieuw recept" haalt ze op en
  wist ze. Tekst, links en documenten gaan zoals voorheen naar de server. Zonder service worker: de eerlijke melding.
- **Per foto aanrekenen (A-057)** met de bestaande `credits_reserveren` (N keer, alles terug bij een fout): geen
  migratie. Gevolg: 4 foto's tellen 4 keer mee voor de daglimiet van "foto lezen". Vooraf staat de kost in gewone
  taal onder de knop.
- **Vraag Foodlo onthoudt het gesprek per tabblad** (sessionStorage), zonder voorstellen ("Doe maar" na herladen kan
  verouderd zijn) en zonder berichten over allergie, dieet of gezondheid (eigen woordenlijst; de strengere
  AI-filter `voorAI` en A-054 blijven ongewijzigd). Gewist bij afmelden.
- **Kookstand bij heel grote tekst:** de kop staat dan niet vast (zelfde maat als BUG-205), zodat niets erachter
  verdwijnt.

## 2026-12-08 — M9-D Supermarkt, prijzen en budget
- **Totalen blijven "Schatting"** zolang er één richtprijs of onbekende prijs in zit (`herkomstVanTotaal`): een
  totaal is nooit sterker dan zijn zwakste regel. Lijst en Week rekenen met richtprijzen; eigen prijzen kies je op
  /budget (prijsbron) en ze tellen op /vergelijken.
- **Vergelijken telt alleen gemeenschappelijke prijzen** (in elke gekozen winkel gekend) en noemt pas een winnaar
  vanaf 70 % van de lijst; gelijk = geen winnaar. De testwinkel doet nooit mee aan een vergelijking.
- **Gemelde prijzen (Open Prices) zijn altijd "ouder"**, ook als ze van gisteren zijn: niemand bevestigde ze.
- **Overdracht naar de webwinkel** = gewone link in een nieuw tabblad + "je bestelt zelf". De status
  "Meegenomen naar <winkel>" staat op het toestel (geen kolom in 0024 nodig). Nooit "besteld".
- **Zoeklinks per product** staan erbij, maar gemarkeerd als niet nagekeken (`zoekNagekeken: false`).
- **0029 vervangt het `stores`-deel van 0001** (dat nooit kon lopen: `in_groep` bestaat niet). Een kijker leest de
  gedeelde winkel (zelfde volgorde in de winkel) maar wijzigt niets; schrijven in het gezin = `shopping_edit`.
  Eén voorkeurswinkel per persoon bewaakt de app, niet een unieke index (een upsert van meerdere rijen zou botsen).
- **Eigen prijzen worden privé bewaard** (zonder `group_id`); de RLS van 0030 laat delen met het actieve gezin toe,
  maar de app doet dat nog niet zonder een keuze van de gebruiker. Bewaartermijn 2 jaar (`ruim_prijzen_op`).
- **"Echt uitgegeven"** staat op het toestel tot 0030 `budget_weken.werkelijk` toevoegt.
- **Weekbudget**: bij twee verschillende bedragen (account en toestel, beide veranderd) beslist de gebruiker; het
  account blijft staan tot die keuze (zelfde patroon als allergieën, M2).
- **Adapters voor winkels en open bronnen**: skeletten met contracttests, uit, zonder netwerk; aanzetten alleen via
  de server en na akkoord (CONFIGURATIE-HANDLEIDING).
- **D-06 deels**: alleen de afdelingsvolgorde van Lijst loopt via `kiesSupermarkt()`; winkelmodus en Lijst slimmer
  later, samen met het opsplitsen van `boodschappen.tsx` (C-08), om dat drukke scherm niet in één keer te raken.

## 2026-12-09 — M9-C en M9-E
- **C-03 dode code niet verwijderd** ("geen functionaliteit verwijderen"): `NieuweSuggesties.tsx`, `InstallatieTip.tsx`
  en `weer.ts` `haalWeer()` blijven staan; `dode-code.test.ts` bewaakt dat ze ongebruikt blijven. Weghalen = keuze eigenaar.
- **C-08 overgeslagen**: `boodschappen.tsx` (± 3300 regels) delen toestand en functies; opsplitsen is geen zuiver
  mechanische verhuizing. D-06 is zonder opsplitsen afgewerkt (categorie en winkelvolgorde via de winkeladapter).
- **C-09 aal2 achter een schakelaar**: `FOODLO_MFA_AFDWINGEN=aan` (servervariabele) of de constante `MFA_AFDWINGEN`.
  Standaard uit, zodat de eigenaar zich niet buitensluit; aanzetten pas als de eigenaar tweestapsverificatie heeft.
- **Makerstatistiek (0031)**: weergaven per recept per dag zonder gebruikerskolom; elk aantal onder 5 wordt
  "minder dan 5" in de databank zelf (niet alleen in de app); de maker telt zijn eigen bezoek niet mee.
- **Makerfoto's** in een eigen bucket `maker-fotos`, alleen in je eigen map (trigger + opslagregels).
- **Sociale links**: alleen https, maximaal 5, getoond met `rel="noopener nofollow"`, gecontroleerd in app én databank.
- **Sponsoring**: label tot in lijst en winkelmodus; partnerproducten alleen als voorstel met bevestiging, nooit bij
  een allergie; allergie-, dieet-, planner- en intelligentiecode mag sponsoring niet kennen (statische test).
- **Geen aparte "vind ik leuk"**: community "gemaakt" + reacties (0021) volstaan voorlopig; beslissing eigenaar.
- **Bekend gat**: een gekopieerd gesponsord recept verliest het label (nieuw recept-id).
