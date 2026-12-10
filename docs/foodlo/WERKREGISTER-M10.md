# Werkregister M10 — levend register en uitvoeringsplan

**Datum:** 10 december 2026 · **Code:** `claude/sleepy-euler-eghoc3` (start 869fe02 = v2/dev na PR #5)
**Hoort bij:** `FUNCTIEMATRIX-M10.md` (status per functie, de 21 open punten, migraties) en
`SUPERMARKT-INTEGRATIES.md` §7 (stand winkels 10 dec 2026). Bugs: `docs/foodloapp-v2/BUG-REGISTER.md` (nu tot BUG-265).
**Eigenaar** = de fase die het oppakt. **Statussen** A–H zoals in de functiematrix.
**Regels die voor elk item gelden:** geen migratie uitvoeren (alleen voorstel + PGlite), geen nieuwe pakketten, geen
nepprijzen/-bestellingen als echt, allergie hard in `veiligheid.ts`, sponsoring nooit in veiligheid of rangschikking,
elke UI-wijziging bekeken op 390 px (licht + Extra duidelijk 200 %), axe, ≥ 44 px, geen horizontale scroll.

## 0. Basismeting (10 december 2026, echte exitcodes)
| Controle | Uitkomst | Exit |
|---|---|---|
| `npx tsc --noEmit -p .` | 0 fouten | 0 |
| `npx vitest run` | 147 bestanden / 1774 tests | 0 |
| `npx vite build` | geslaagd | 0 |
| `node scripts/lint-ratchet.mjs origin/v2/dev` | 0 ✗ | 0 |
| `PGLITE_DIR=… node tests/rls/alles.mjs` | 48/48 vóór, **49/49** na M10-A (0032) | 0 / 0 |
| (zonder `PGLITE_DIR`) | stopt met "Zet PGLITE_DIR" — omgevingsfout | 1 |
| E2E `scenario-01` telefoon | 1 geslaagd | 0 |
| E2E `kernflow` mobiel-360 | 21 geslaagd | 0 |
| E2E `scenario-05 gezin-leden scenario-08` telefoon + desktop (na nep-RPC-aanpassing) | 16 geslaagd | 0 |
| Functiematrix | 135 rijen: A 58 · B 37 · C 13 · D 9 · E 2 · F 10 · G 6; 36 rijen pas in productie na een voorstel | — |

**Niet gedraaid in M10-A:** de volledige E2E-reeks (5 projecten, ±1200 tests) — die hoort bij M10-E; M9-G draaide
hem op 4a7dd07 (zie ACCEPTATIE-M9 §3). M10-A wijzigde geen app-code (alleen documenten, een voorstel, een PGlite-test
en de nep-RPC's in `tests/e2e/fake-supabase.mjs`).

## 1. Grootste gaten per fase
| Fase | Grootste gaten (prioriteit) |
|---|---|
| **M10-B** product | (1) Likes ontbreken (masterplan: bouwen) · (2) `boodschappen.tsx` 3300 regels (C-08) · (3) vertalingen zijn machinewerk · (4) gezinslijst alleen-kijken lekt in productie tot 0018/0025 (P0, toestemming) · (5) Facebook/Pinterest-import zonder E2E, link-import nooit tegen echte sites |
| **M10-C** supermarkt | (1) geen echte productbron/prijzen (G) — alles eerlijk gelabeld · (2) budget **per winkel** en goedkoopste menu over winkels ontbreken · (3) contracttests tegen een nagebootste partner-API ontbreken · (4) sjablonen (0001) botsen met 0029 op `stores` · (5) Jumbo-link zegt niet dat het de NL-webshop is |
| **M10-D** AI/creators/partners | (1) gesponsord-label verdwijnt bij kopiëren (P0, eerlijkheid) · (2) geen consumentenscherm voor partnerproducten · (3) taalmodel alleen nagebootst (G) · (4) affiliate en kortingscodes: geen architectuur · (5) AI_ARCHITECTURE.md achter op de code |
| **M10-E** staging/security/lancering | (1) 32 voorstellen, 0 uitgevoerd, geen staging (H) · (2) live definities van functies (o.a. gezin) onbekend → schemavergelijkingstool · (3) 2FA-afdwinging uit · (4) echte toestellen/schermlezer (G) · (5) volledige regressie + 25 scenario's |

## 2. Levend register
Kolommen: **ID · Functie · St. · Prio · Eigenaar (fase) · Afhankelijk · Test · Bewijs · Open probleem · Volgende actie**

### M10-A (deze fase) — afgerond
| ID | Functie | St. | Prio | Eigenaar | Afh. | Test | Bewijs | Open probleem | Volgende actie |
|---|---|---|---|---|---|---|---|---|---|
| A-01 | Basismeting | A | P1 | M10-A | — | §0 | exitcodes §0 | — | — |
| A-02 | Functiematrix M10 | A | P1 | M10-A | — | — | FUNCTIEMATRIX-M10 | Masterplan-tekst DEEL 3–8 niet beschikbaar; groepering afgeleid | Hoofdsessie: ontbrekende eisen als rij toevoegen |
| A-03 | De 21 open punten | A | P1 | M10-A | — | — | FUNCTIEMATRIX-M10 §6 | 7 van 21 al opgelost in M9 | — |
| A-04 | Supermarkten actualiseren | A | P2 | M10-A | — | — | SUPERMARKT-INTEGRATIES §7 | Alleen zoekmachine-samenvattingen; officiële pagina's niet altijd zelf geopend | Vóór M10-C: elke "onzeker" opnieuw |
| A-05 | Gezinsuitnodiging reproduceerbaar (0032) | B (voorstel) | P0 | M10-A | live vergelijken (H) | `gezin-uitnodigen-0032.mjs` | 131/131, negatieve controle rood, repetitie "volledig" down = beginstand | Live tekst onbekend | M10-E: `pg_get_functiondef` op staging vergelijken |
| A-06 | Nep-RPC's gelijk met het contract | A | P2 | M10-A | — | scenario-05, gezin-leden, scenario-08 | 16 geslaagd (telefoon + desktop) | — | — |
| A-07 | BUG-264/265 | A | P2 | M10-A | — | zie bugregister | — | — | — |

### M10-B — productafwerking
| ID | Functie | St. | Prio | Eigenaar | Afh. | Test | Bewijs | Open probleem | Volgende actie |
|---|---|---|---|---|---|---|---|---|---|
| B-01 | Likes ("vind ik leuk"): aparte tabel, eigen like weg te halen, telling alleen als totaal (< 5 = "minder dan 5"), geen lijst van wie; verborgen bij gemelde/afgewezen inhoud | **A (demo + PGlite)** | P2 | M10-B | voorstel **0033** (niet uitgevoerd) + `useModuleBeschikbaar` | likes.test (3), PGlite likes-0033 (36/36), definer-negatief-e03 (16/16), m10b-likes.spec | 3807108 | Productie pas na 0033 (H); "populair" op Ontdek nog niet (F) | GO voor 0033 op staging |
| B-02 | `boodschappen.tsx` opsplitsen (C-08) | C | P2 | M10-B | — | lijst.spec, winkelmodus.spec, kwaliteit-20, ingredienten-lijst.spec | — | Gedeelde toestand | Per paneel verhuizen, specs ongewijzigd groen na elke stap |
| B-03 | Kern-UI-teksten statisch (geen machinevertaling voor de interface) | C | P3 | M10-B | nalezer (H) | te schrijven: test "geen vertaal-oproep voor UI" | — | Wie leest na? | Inventaris van UI-teksten |
| B-04 | Import Facebook/Pinterest E2E; scan-PDF-uitleg | B/C | P3 | M10-B | — | capture-bronnen.spec uitbreiden | — | Echte links = G | Testpagina's toevoegen |
| B-05 | Scherm-aan in kookstand testen | **B** (getest, geen echt toestel) | P3 | M10-B | echt toestel (G) | native-scherm.test (5), m10b-koken-scherm.spec (met/zonder Wake Lock en spraak) | 65c6bf8 | Echt toestel (iOS Safari, Android) | Rooktest op een toestel |
| B-06 | Gezinslijst alleen-kijken in productie (BUG-163/164) | C | P0 | M10-B → E | 0018 + 0025 (H) | gezinslijst-kijker.mjs, privacy-0025.mjs | PGlite | RLS = toestemming | Staging-GO vragen samen met 0009/0010/0027 |
| B-07 | Realtime gezinslijst (twee toestellen zonder herladen) | C | P3 | M10-B | staging | te schrijven | — | Nep heeft geen realtime | Op staging |
| B-08 | Gezin: beslissing "wie mag uitnodigen" + zoekprivacy (O-03) | H | P1 | eigenaar | — | gezin-uitnodigen-0032.mjs | — | Enumeratie via e-mail; 2-letterzoeken over alle gebruikers | Vraag aan de eigenaar |

### M10-C — supermarkt
| ID | Functie | St. | Prio | Eigenaar | Afh. | Test | Bewijs | Open probleem | Volgende actie |
|---|---|---|---|---|---|---|---|---|---|
| C-01 | Productcatalogus-model (product, GTIN?, verpakking, eenheid, winkel, herkomst) los van de testwinkel | C | P1 | M10-C | — | te schrijven: `catalogus-model.test.ts` | — | Geen echte bron (G) | Type + testcatalogus, labels "testgegevens" |
| C-02 | Matching met verpakkingen: overschot, kleinste genoeg, per kilo; voorraad telt mee | B | P1 | M10-C | C-01 | matching.test uitbreiden | — | — | Randgevallen (stuks ↔ gram, ontbrekende verpakking) |
| C-03 | Budget per winkel (lijst/week per winkel, dekking zichtbaar) | C | P2 | M10-C | 0030 | te schrijven: `budget-per-winkel.test.ts`, E2E | — | Dekking | Bouw op `vergelijk.ts` |
| C-04 | Budgetmenu: week ≤ € X als harde grens in de engine, allergie eerst | C | P2 | M10-C | — | te schrijven: engine-test | — | Wat als het niet lukt? → zeg het, stel dichtstbijzijnde voor | — |
| C-05 | Goedkoopste menu's over winkels (nooit winnaar bij < 70 % dekking) | F | P2 | M10-C | C-03 | te schrijven | — | — | — |
| C-06 | Meerdere winkels: levering/minimum in vergelijken, "minimum niet gehaald" | C | P2 | M10-C | 0029 | scenario-04 uitbreiden | — | Echte tijdsloten G | — |
| C-07 | Providerarchitectuur: contracttests tegen nagebootste partner-server (time-out, 429, gedeeltelijk, prijs zonder datum) | C | P1 | M10-C | — | te schrijven: `adapters/contract-server.test.ts` | — | — | Testserver in de test zelf (geen pakket) |
| C-08 | Overdracht: Jumbo-NL-waarschuwing; zoek-URL's per winkel nakijken met datum | C/F | P3 | M10-C | — | overdracht.test | — | `zoekNagekeken: false` | Per winkel controleren |
| C-09 | Sjablonen/merken (0001 zonder `stores`) | E | P3 | M10-C | nieuw voorstel 0001b of 0034 | te schrijven: PGlite | — | Botsing 0001/0029 | Opsplitsen |
| C-10 | "Wat kostte dit?" in de winkelmodus | B | P2 | M10-C | 0030 | te schrijven: E2E | — | — | — |
| C-11 | Lijst slimmer start met voorkeurswinkel (OP-01) | B | P2 | M10-C | 0029 | lijst-slimmer.test | — | — | — |
| C-12 | Bestelstatus-machine in de provider: nooit "besteld" zonder bevestiging (OP-14) | G | P1 | M10-C | partner | contracttest | — | — | Klaarzetten, uit |

### M10-D — AI, creators, community, partners
| ID | Functie | St. | Prio | Eigenaar | Afh. | Test | Bewijs | Open probleem | Volgende actie |
|---|---|---|---|---|---|---|---|---|---|
| D-01 | Gesponsord-label blijft bij kopiëren en delen | F | P0 | M10-D | 0011 | te schrijven: unit + E2E | — | Kopie heeft nieuw id | Bron-id/label meegeven aan de kopie en de deeltekst |
| D-02 | Consumentenscherm toegestane partnerproducten (gelabeld, met bevestiging, nooit bij allergie, dieet hard) | F | P2 | M10-D | 0011 | te schrijven: E2E + partners.test | — | — | Scherm + terugval zonder tabel |
| D-03 | AI-architectuur bijwerken (adapter, kostrem, cache, meting, toestemming, terugval) | C | P2 | M10-D | — | review | — | — | AI_ARCHITECTURE.md op de code zetten |
| D-04 | Monetisatie-architectuur: abonnementen, uitbetalingen, affiliate, kortingscodes — testmodus, nooit actief | D/F | P2 | M10-D | provider/jurist (G), beslissing (H) | fase6.test, betalen.test + te schrijven | — | — | Affiliate/kortingscode als ontwerp + types + test, geen echte stroom |
| D-05 | Video-opslag (nu alleen link) | E | P3 | M10-D | kosten (H) | — | — | Kosten | Ontwerp |

### M10-E — staging, security, lancering
| ID | Functie | St. | Prio | Eigenaar | Afh. | Test | Bewijs | Open probleem | Volgende actie |
|---|---|---|---|---|---|---|---|---|---|
| E-01 | Alle voorstellen dry-run in de juiste volgorde (incl. 0032), afhankelijkheden bewaakt | B | P0 | M10-E | — | migratie-repetitie.mjs | bundel "volledig" groen | 0001/0002a/0003/0003b in geen bundel | Bundel "alles in volgorde" + regel "nooit 0001 én 0029" als test |
| E-02 | Schemavergelijkingstool (repo ↔ staging/live, alleen lezen, zonder sleutels in de repo) | F | P0 | M10-E | staging (H) | te schrijven, tegen PGlite | — | BUG-011 | Tool die `pg_get_functiondef`/policies vergelijkt |
| E-03 | Security-audit met negatieve tests (RLS, SECURITY DEFINER, search_path, IDOR) | C | P0 | M10-E | — | PGlite + directe-api.spec | deels | — | Lijst van alle definer-functies + test per functie |
| E-04 | 25 scenario's end-to-end | C | P1 | M10-E | — | scenario-01..10 bestaan | 10/25 | — | 15 nieuwe |
| E-05 | Mobiel/a11y-ronde + echte toestellen | B/G | P1 | M10-E | toestellen (G) | a11y-*.spec | emulatie | — | — |
| E-06 | Productiechecklist + lanceringsplan | E | P1 | M10-E | — | — | LANCERINGSPLAN-V2 (oud) | — | Bijwerken |
| E-07 | Volledige regressie (5 projecten, shards) + `controle-voor-push` | — | P0 | M10-E | — | alle | — | — | Einde elke fase |

## 3. Uitvoeringsplan per fase (met acceptatiecriteria)
### M10-B — productafwerking (± 2–3 sessies)
Volgorde: B-06 (alleen voorstel/GO-vraag) → B-01 likes → B-04 → B-05 → B-03 → B-02 (opsplitsen, apart, laatst).
**Klaar als:** likes werken in de demo en zonder tabel tonen ze netjes "binnenkort"; PGlite bewijst dat niemand ziet wie
iets leuk vond en dat een geblokkeerde/afgewezen inhoud niet geteld wordt; alle bestaande lijst-specs ongewijzigd groen
na het opsplitsen; schermen 390 px licht + Extra duidelijk bekeken; axe 0 ernstig.

### M10-C — supermarkt (± 3 sessies)
Volgorde: C-01 → C-02 → C-07 (contracttests) → C-03 → C-04 → C-05 → C-06 → C-10/C-11 → C-08 → C-09 → C-12.
**Klaar als:** elke getoonde prijs heeft een label met bron en datum; geen enkele vergelijking of "goedkoopste" kiest
een winnaar bij < 70 % gemeenschappelijke prijzen; testwinkel overal "TEST"; nooit "besteld"; contracttests
dekken time-out, 429, lege/gedeeltelijke antwoorden en prijs zonder datum; Jumbo-link waarschuwt; scenario-02/03/04/10
groen op 5 projecten.

### M10-D — AI, creators, partners (± 2 sessies)
Volgorde: D-01 (P0) → D-02 → D-04 → D-03 → D-05.
**Klaar als:** een gekopieerd of gedeeld gesponsord recept draagt het label (unit + E2E); het consumentenscherm toont
partnerproducten alleen als gelabeld voorstel met bevestiging, nooit bij een allergie (test met noten), en sponsoring
verandert geen rangschikking (bestaande partners.test blijft); monetisatie alleen testmodus met de testprovider.

### M10-E — staging-voorbereiding en lancering (± 2–3 sessies)
Volgorde: E-01 → E-03 → E-02 → E-04 → E-05 → E-06 → E-07.
**Klaar als:** alle 33 voorstelbestanden (0001–0032) heen/terug/heen op PGlite in één gedocumenteerde volgorde; de
schemavergelijkingstool werkt tegen PGlite en vraagt geen sleutels in de repo; elke SECURITY DEFINER-functie heeft een
negatieve test; 25 scenario's groen; volledige regressie met echte exitcodes; productiechecklist zegt per migratie wie
moet goedkeuren.

## 4. Aanbevolen volgorde (over de fasen heen)
1. **P0 eerst, ook al ligt het in een latere fase:** D-01 (sponsorlabel bij kopiëren), E-03 (definer-functies negatief
   testen), B-06 + O-01 (GO vragen voor 0018/0025 samen met de staging-GO 0009/0010/0027 en 0032).
2. **M10-C** (kernbelofte "supermarkt"), want daar zitten de meeste C/F-rijen en het hangt niet af van toestemming
   (alles eerlijk in testmodus/op eigen prijzen).
3. **M10-B** (likes, opsplitsen) — likes en het consumentenscherm (D-02) kunnen parallel omdat ze andere bestanden raken.
4. **M10-D** rest.
5. **M10-E** als afsluiter, maar E-02 (schemavergelijking) kan vroeg, omdat staging zonder die tool blind is.

## 5. Wacht op de eigenaar (H) en extern (G)
| ID | Vraag (gewone taal) | Blokkeert |
|---|---|---|
| O-01 | Mogen we een **testomgeving (staging)** opzetten en daar de voorstellen uitproberen, te beginnen met 0009, 0010, 0027, 0018, 0025 en 0032? | 36 functies in productie, gezinsprivacy |
| O-02 | Mag de tweestapsverificatie voor beheer **verplicht** worden (met een noodroute voor jou)? | OP-02 |
| O-03 | Mag **elk gezinslid** iemand uitnodigen (zoals nu), of alleen de eigenaar? En mag zoeken op 2 letters iedereen vinden en bevestigen dat een e-mailadres een account heeft, of maken we dat strenger (bv. 3 tekens, of alleen @naam)? | B-08 |
| O-04 | Mogen we de ongebruikte code (`NieuweSuggesties`, `InstallatieTip`, `haalWeer`) weghalen? | OP-23 |
| O-05 | Welke e-mailaanbieder, en wie leest de teksten na (Nederlands/Frans)? | OP-06, OP-11 |
| O-06 | iOS-app of alleen de webapp (PWA)? | OP-21 |
| G-a | Winkelpartner (prijzen, mandje, checkout) | 4A/4B/4H |
| G-b | Open Food Facts / Open Prices (licentie, jurist) | OP-16, OP-19 |
| G-c | Betaalprovider, btw, KYC | makerabonnement, premium, uitbetalingen |
| G-d | AI-sleutel voor staging | taalmodel, foto → recept |
| G-e | Echte toestellen, schermlezer | DEEL 8 |

## 5a. Stand na M10-E (10 dec 2026, branch `claude/sleepy-euler-eghoc3`)
Bewijs = tests tegen de nep-Supabase (E2E), PGlite (SQL) en een nagebootste Supabase Management API (staging-script).
Niets is uitgevoerd op staging of productie. Exitcodes: `scratchpad/m10e/exits.txt` (sessie).

| ID | Status | Wat er nu is | Bewijs | Open |
|---|---|---|---|---|
| E-01 | **A** (PGlite) | volledige reeks 0001–0036 heen → terug → heen op lege PGlite; botsing 0001/0029 opgelost (0029 enige eigenaar van `stores`, nieuw voorstel 0036) — BUG-280; `VOLGORDE.md` met risico en terugdraaien per voorstel | `migratie-repetitie.mjs --bundel volledige-reeks` exit 0 | staging-run (H) |
| E-01b | **A** (nep-API) | staging-script `--bundel volledige-reeks`: standaard droog (plan + SQL), echt alleen met `--uitvoeren --bevestig <ref>`, weigert productienamen/-URL's | `tests/staging/staging-migratie.mjs` (18 gevallen), `veiligheid.test.ts` | — |
| E-02 | **A** (PGlite) | `scripts/staging/schema-vergelijk.mjs`: `pg_dump --schema-only` (of `supabase db dump`) ↔ repo; tabellen, kolommen, RLS, policies, functies (o.a. zoek_gebruiker, nodig_gezinslid, accepteer_gezin), triggers, indexes; exit 0/1/2 | `tests/staging/schema-vergelijk.mjs` (PGlite-dumps + mini-fixtures) | dump van live (H) |
| E-03 | **A** | `SECURITY-AUDIT-M10.md` per domein; sleutelscan van de build; logs zonder rij-inhoud (BUG-279); BUG-266 herbeoordeeld → Middel | security-m10e.test (9), e03 (84 definer-functies, 283 aanvallen), sleutelscan exit 0 | BUG-266-mitigatie (H) |
| E-04 | **A** (demo) | 25 scenario's gemapt (`ACCEPTATIE-M10.md`); nieuw: 6, 21, 23, 24 met volledige gegevensstroom | `m10e-scenario-acceptatie` 4/4 op 5 projecten | echte winkel/AI (G) |
| E-05 | **A** (emulatie) / **G** (toestellen) | axe-sweep over alle gebruikersroutes 390 px, licht + Extra duidelijk 200 % (BUG-284 opgelost); BUG-272 rondgang op vaste datum; Capacitor-builds gedocumenteerd | `a11y-m10e-hoofdroutes` 12/12; rondgang byte-identiek 48/48 | echte toestellen, iOS-project (G) |
| E-06 | **A** (document) | `PRODUCTIE-CHECKLIST.md` (P1–P20) en `LANCERINGSPLAN.md`, elk punt met eigenaar, status, actie | — | beslissingen eigenaar (H) |
| E-07 | **A** (nep-databank) | volledige regressie 5 projecten in shards; BUG-283: mobiel-360/390 vonden sinds M10-B 0 testen in een volledige run — opgelost | exits per shard: `ACCEPTATIE-M10.md` §3 | — |
| C-09 | **A** (PGlite) | was E: botsing 0001/0029 → opgelost met 0036 | zie E-01 | — |

## 5b. Stand na M10-D (10 dec 2026, branch `claude/sleepy-euler-eghoc3`)
Bewijs = de genoemde tests tegen de nep-Supabase (E2E) en PGlite (SQL). Niets hiervan bewijst productie, een echt
taalmodel, een echte partner of een echte betaalprovider. Exitcodes: `scratchpad/m10d/exits.txt` (sessie).

| Onderwerp | Status | Wat er nu is | Bewijs | Open |
|---|---|---|---|---|
| AI-register + controle per aanroep (DEEL 5) | **A** | 15 AI-taken centraal (`ai/register.ts`): server, model, time-out, rem, privacy, nacontrole, terugval | register.test, uitgaand-privacy.test (13, payload zonder gezondheid/namen), deel5-taken.test (11 taken) | gezinslimiet (ontwerp), echt model (G) |
| BUG-274 antwoord kookhulp ongefilterd (P0) | **A** | `filterAntwoordVoorEters` vóór tonen | register.test (bronscan + gedrag) | — |
| Wie kookt per maaltijd (voorstel 0034) | **A** (demo) | kolom-detectie, terugval op toestel, keuze in "Wie eet mee?", "Kookt: X" op de weekkaart, ongedaan maken | wie-kookt.test (6), m10d-wie-kookt.spec (4 projecten), wie-kookt-0034.mjs (30/30) | productie na 0034 (H) |
| Populair op Ontdek (voorstel 0035) | **A** (demo) | ≥ 5 likes, nooit wie, harde allergie/dieetfilter, geen rij zonder functie | populair.test (6), m10d-populair.spec (4 projecten), likes-populair-0035.mjs (13/13) | productie na 0033/0035 (H) |
| Partnerpagina voor consumenten (DEEL 7) | **A** (demo) | `/partners/<id>`, gelabeld, allergie → geen producten, bevestiging vóór lijst, geen tracking | partners-pagina.test, m10d-partners.spec (6 tests × 4 projecten) | productie na 0011 (H) |
| Partner ziet geen klantgegevens | **A** | generieke sweep over elke tabel + E2E strikte leesregels | partner-sweep-m10d.mjs (98/98; lekkende policy → exit 1), m10d-partners.spec | — |
| BUG-276 samenstellingen ("boerenkip") (P0 dieet) | **A** | `samenstellingSoort` in veiligheid.ts | veiligheid-samenstelling.test (24; regel uit → 11 rood) | — |
| BUG-277 gesponsorde plek bij 200 % | **A** | foto valt weg in smalle plek | schermen/m10d | — |
| BUG-278 taalcode in vertaalprompt | **A** | regex op `lang` | uitgaand-privacy.test | aanmelding voor receptvertaling (H) |
| Affiliate + kortingscodes | **D** | `betalen/promoties.ts` (testmodus), ontwerp in BETAALPROVIDER-EISEN.md | promoties.test (6) | provider, jurist, fiscus (G/H) |
| Verificatie van makers | **C** | badge + databank laat alleen beheer verifiëren | makers.spec, makers-community.mjs | beheerscherm + criteria (H) |

## 6. Stand na M10-C (10 dec 2026, branch `claude/sleepy-euler-eghoc3`)
Bewijs = de genoemde tests tegen de nep-Supabase/PGlite. Niets hiervan bewijst een echte winkel of productie.

| ID | Nieuwe status | Wat er nu is | Bewijs | Wat nog open is |
|---|---|---|---|---|
| D-01 (P0) | **A** | Systeemlabel `foodlo.gesponsord.v1.*` in de tags van de kopie; label + partner in de deeltekst en het deelvenster; nooit van invloed op allergie/dieet/soort | sponsor-herkomst.test (10), m10-gesponsord-kopie.spec (telefoon + desktop; mobiel-390 neemt die spec niet mee) | Productie pas na 0011/0022 (H) |
| E-03 (P0) | **B** | 80 SECURITY DEFINER-functies geïnventariseerd; 263 aanvallen als anon/vreemde/lid; vingerafdruk van 23 tabellen ongewijzigd | `tests/rls/definer-negatief-e03.mjs` (16/16), alles.mjs 50/50 | BUG-266: enkele "orakel"-functies zeggen ja/nee over andermans gegevens (laag, aanvaard tot beslissing) |
| C-01 | **B** | `catalogus-model.ts`: merk, huismerk, verpakking, prijs per eenheid, promotie, allergenen, voeding, alternatieven, winkel/regio, bron, laatste controle; actueel/oud/richt/eigen/schatting/onbekend | catalogus-model.test (6) | Geen echte productbron (G) |
| C-02 | **B** | `kiesVerpakking`, `alternatievenVoor`, `matchTotaal`; 300 g tomaten, 1 l melk, 250 g kip, 2 uien | matching-m10.test (13); BUG-268 opgelost | Echte verpakkingen per winkel (G) |
| C-03 | **B** | Zelfde menu per winkel met eigen prijzen | budgetmenu.test, scenario-11 | Prijzen op het account pas na 0030 |
| C-04 | **A** | Budget per week/dag/maaltijd/persoon; menu binnen een harde grens; "lukt niet" met het bedrag te veel; allergie/dieet eerst; hergebruik van ingrediënten; voorraad telt | budgetmenu.test (13), scenario-11 op telefoon/desktop/mobiel-390 (6/6) | De planner-engine zelf kent de grens nog niet (alleen /budget) |
| C-05 | **B** | `goedkoopsteMenuPerWinkel`: winnaar alleen bij ≥ 70 % eigen prijzen per winkel, volledige menu's, nooit test naast echt | budgetmenu.test | Echte winkelprijzen (G) |
| C-06 | **A** | `/vergelijken`: alles bij één, voorkeur, goedkoopste, per product, per afdeling; levering "onbekend" i.p.v. € 0; "minimum niet gehaald" | winkel-strategie.test (4), scenario-12 (9/9 over 3 projecten) | Levering op het account na 0029 |
| C-07 | **A** | `haalJson`: time-out, 429 + Retry-After, fouten, max. 50 producten, logboek zonder persoonsgegevens | contract-server.test (echte lokale HTTP-server) | Echte partner (G) |
| C-08 | **A / C** | Jumbo-waarschuwing "Nederlandse webshop" | winkels.test, scenario-12 | Zoek-URL's per winkel nog niet nagekeken (`zoekNagekeken: false`) |
| C-09 | **E** | Botsing 0001/0029 op `stores` beschreven in SUPERMARKT-INTEGRATIES §8.4; geen nieuw voorstel 0034 gemaakt | — | Opsplitsen in een volgende sessie |
| C-10 | **B** (ongewijzigd) | — | — | Niet aangepakt in M10-C |
| C-11 | **B** (ongewijzigd) | — | — | Niet aangepakt in M10-C |
| C-12 | **A** (klaar, uit) / G | `bestelstatus.ts`: overgangen, `BEVESTIGING_MOGELIJK = false`; "bevestigd" kan niet in deze build | bestelstatus.test, scenario-12 | Echte bevestiging van een winkel (G) |

## 7. Stand na M10-B (10 dec 2026, branch `claude/sleepy-euler-eghoc3`)
Bewijs = de genoemde tests tegen de nep-Supabase/PGlite (en nagebootste browser-API's). Niets hiervan bewijst productie;
voorstel 0033 is niet uitgevoerd.

| Punt | Status | Wat er nu is | Bewijs | Commit | Wat nog open is |
|---|---|---|---|---|---|
| a. Planner | **A** | Budget als harde grens in de engine (`houdBinnenBudget`: gretig de grootste besparing, vier vertrekpunten, allergie/dieet blijven hard, geen lege dagen); "Houd me binnen mijn budget" met eerlijk "lukt niet … nog ≈ € x te veel (richtprijzen)" en "Zet terug zoals het was"; "Zet terug" per wissel; ontbijt/middageten planbaar en bewaard; mee-eters per maaltijd en "goedkoper" bestonden al | planner.test (+4), m10b-planner.spec (4 × telefoon/360/390/desktop), mee-eters-veilig, slimme-planner | 0bad7fe | Trend over weken (OP-05) |
| b. Budget → weekmenu | **A** | "Zet dit menu in mijn weekmenu": catalogusrecepten eerst naar je kookboek (bron "Foodlo-keuken"), bezette avonden overgeslagen, lijst erbij, één "Ongedaan maken" | budgetmenu-plannen.test (5), m10b-budget-plannen.spec | 4dcbbd4 | — |
| c. Voorraad | **A (demo)** | "Gebruik eerst", "Al … dagen in huis" (richtwaarde), "Bijna op" → één tik op de lijst (niet dubbel, ongedaan); verbruik na koken met bevestiging bestond al | m10b-eerst-op.spec, kwaliteit-20 nr. 10, restjes.spec | 1d90e6e | Productie na 0007/0020; verspillingsmeting (C) |
| d. Kookstand | **B / A** | Scherm aan: Wake Lock waar het kan, anders tip; hervatten en restjes bestonden al; spraakknop alleen met spraakherkenning | native-scherm.test (5), m10b-koken-scherm.spec, kookstand.spec, restjes.spec | 65c6bf8 | Echt toestel (G) |
| e. Recepten | **A** (bestond) | Dubbels herkennen (waarschuwing, nooit samenvoegen), versie terugzetten; collecties blijven B (na 0008) | recepten-bronnen.spec, receptversies.spec (regressie) | — | Collecties E2E na 0008 |
| f. Gezin | **A (demo) / C** | Conflict: keuze, nooit stil overschrijven; "wie haalt wat" per lijstitem | samenwerking.spec (regressie) | — | **"Wie kookt" per maaltijd ontbreekt**: vraagt een kolom (migratievoorstel), niet gebouwd |
| g. Account | **A** | Export (nu ook eigen likes) en verwijderen ongewijzigd; gegevensregister kent `recept_likes` | avg-export.test, avg-export.spec, account-verwijderen.spec, gegevens-register.test | 3807108 | — |
| h. Likes | **A (demo + PGlite)** | Zie B-01 | zie B-01 | 3807108 | GO voor 0033 (H) |

Beelden: `docs/foodloapp-v2/schermen/m10b/` (390 px, licht + Extra duidelijk 200 %). Bugs: BUG-271 t/m BUG-273.

**Controles M10-B (echte exitcodes, 10 dec 2026):** tsc 0; vitest 157 bestanden / 1855 tests (exit 0); lint-ratchet
origin/v2/dev 0 ✗ (exit 0); build exit 0; PGlite `alles.mjs` 51/51 (exit 0); nieuwe m10b-specs groen op telefoon,
mobiel-360, mobiel-390 (licht én Extra duidelijk 200 %) en desktop; regressie in 8 shards (kookstand, restjes, kwaliteit-20,
recepten-bronnen, receptversies, samenwerking(-schermen), avg-export, account-verwijderen, makers, creator-m9,
fase4-makers, scenario-02/06/07/11, slimme-planner, week-assistent, kringloop(-m9), budget, m9c-budget,
verbeteringen-planner, mee-eters-veilig, voorraad(-optioneel)): desktop 123 geslaagd + 1 overgeslagen, telefoon 96
geslaagd, elke shard exit 0. Niet gedraaid: de volledige suite op alle vijf projecten.
