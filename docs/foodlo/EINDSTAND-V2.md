# Eindstand Foodloapp V2 (fase 9, 2026-11-21)

Branch `claude/sleepy-euler-eghoc3` (draft-PR #1, niet gemerged). Alles hieronder is gemeten in de
code en getest tegen de nep-databank (`npm run demo`), nooit tegen productie. Geen migratie is
uitgevoerd; geen echte betaling, sleutel of externe dienst is aangesloten.

**Legende**
- **Werkt**: werkt vandaag ook met de echte backend (bestaande tabellen), getest.
- **Demo → migratie X**: volledig gebouwd en getest in de demo; in productie actief zodra voorstel X is uitgevoerd. Tot dan toont de app een vriendelijke uitleg (`ModuleNietBeschikbaar`) of bewaart ze op het toestel.
- **Extern**: werkt met een duidelijk gelabelde TEST-adapter; een echte dienst moet nog gekozen en aangesloten worden.
- **Beslissing eigenaar**: gebouwd of klaar, maar wacht op een keuze.

## 1. Wat werkt (ook zonder migratie)
| Onderdeel | Stand |
|---|---|
| Vandaag, Week, Lijst, winkelmodus, kookstand, recepten (import, editor, versies), Ontdek | **Werkt** |
| Veiligheid allergie/dieet (hard/zacht, wie eet mee, privacy van de reden) | **Werkt** (gezinsleden-voorkeuren op het account: 0009/0010) |
| Slimme planner, "Stel je week samen", alternatieven, budget als schatting | **Werkt** (profiel en budgetgeschiedenis op het account: 0013/0014; tot dan op het toestel) |
| Ingrediënten en slimme lijst (synoniemen, omrekening, verpakking) | **Werkt** |
| Assistent met acties (regels, "Doe maar", ongedaan maken) | **Werkt** (AI optioneel, via `voorAI()`) |
| Boodschappen-agent "Maak mijn lijst slimmer" | **Werkt** |
| Offline (Week, Lijst, Vandaag) | **Werkt** |
| Privacy & toestemmingen, AVG-export, account verwijderen, sessies | **Werkt** (toestemmingen op het account: 0025; tot dan op het toestel) |
| Grote tekst (200 %), "Extra duidelijk", 320–1440 px | **Werkt**: fase 9 controle (zie §5) |

## 2. Wat wacht op welke migratie (0008–0025)
Volgorde = de volgorde waarin ze uitgevoerd moeten worden (eerst staging, met back-up; elk voorstel heeft `.down.sql` en een PGlite-test in `tests/rls/`).

| Nr | Inhoud | Vereist | Wat de gebruiker daarna krijgt |
|---|---|---|---|
| 0008 | Makers, publiceren, volgen, verzamelingen, community | — | Makerpagina's, "Volgend", openbare collecties |
| 0009 | Persoonlijke voeding op het account (AVG art. 9, met toestemming) | — | Allergieën op al je toestellen |
| 0010 | Gezinsleden, mee-eters per maaltijd, oordeel zonder reden | gezinstabellen | Wie eet mee, bewaard per maaltijd |
| 0011 | Partners, campagnes, gesponsorde plek, aanvragen | 0008 | Partnerportaal |
| 0012 | Premium, abonnementen, facturen, entitlements, betaal_events | 0011 | Premium in testmodus |
| 0013 | Planprofiel, apparatuur per recept | — | Mijn keuken op het account |
| 0014 | Budget per week | — | Budgetgeschiedenis |
| 0015 | Kookmomenten en notities | — | "Gekookt" en notities op het account |
| 0016 | Suggestie-instellingen | — | Instellingen › Suggesties op het account |
| 0017 | Samenwerking: lijst verdelen, meldingen in de app, activiteit | — | Bel, "wie haalt wat" |
| 0018 | Gezinslijst: kijker mag niet schrijven (**RLS**, BUG-163) | 0017 | Rechten "bekijken" afgedwongen in de databank |
| 0019 | Restjes op het account en bij het gezin | — | Restjes op alle toestellen |
| 0020 | Voorraadplek (koelkast/diepvries/kast) | — | Plek op het account |
| 0021 | Makerabonnementen (test), exclusief, community-uitbreiding | 0008 (0017 optioneel) | Abonnement bij een maker |
| 0022 | Business Control Center (test) | 0008, 0011, 0012, 0021 | BCC: aanvragen, campagnes, omzet, uitbetalingen |
| 0023 | Premium-beheer (plannen, overstap, terugbetaling) | 0011, 0012, 0022 | Abonnementsbeheer |
| 0024 | AI-gebruik per dag, winkelmandjes (test) | — | AI-gebruik op het account, BCC-totaal |
| 0025 | Toestemmingen + gezinsrecht per kijker (**RLS**, BUG-164) | 0017 | Toestemmingen op het account |

- **0026** is niet nodig gebleken: het dubbele factuurnummer (S-09) is in de app opgelost (hoogste nummer + 1, opnieuw bij een botsing). Een sequence per jaar kan later bij de echte betaalprovider.
- 0005 blijft gereserveerd. 0001–0007 zijn oudere voorstellen (boodschappen v2, rollen/RLS, bewaartermijnen, profielinstellingen, feedback, houdbaarheid) met eigen documenten.
- Elke migratie met RLS (0002, 0018, 0025) vraagt uitdrukkelijk akkoord.

## 3. Beslissingen voor de eigenaar
1. Akkoord en volgorde voor de migraties hierboven (eerst staging + back-up).
2. RLS-voorstellen 0002 (rollen, BUG-097: RLS gebruikt nog `is_admin`), 0018 en 0025.
3. 2FA op de server afdwingen (`MFA_AFDWINGEN`, BUG-095) na het herstelplan.
4. Teamleden in het Control Center (nu alleen de vaste eigenaar, BUG-096).
5. Betaalprovider (geografie, kosten, uitbetalingen aan makers, btw, KYC) vóór echte betalingen; daarna limieten per gebruiker voor testbetalingen (S-08).
6. Standaard "Na het winkelen": altijd of eerst vragen.
7. Naam "Mijn keuken" (lijkt op de onderbalk-plek "Keuken"); voorstel "Mijn kookprofiel".
8. Beeldbeleid voor echte foto's van startrecepten; bewaartermijnen (0003/0003b).
9. Kortere JWT-duur in Supabase (afgemelde toestellen werken tot het token verloopt).

## 4. Extern (testadapters, gelabeld in de UI)
Supermarkt/mandje (`TestSupermarktProvider`), weer (`TestWeerAdapter`), betalingen (`TestBetaalProvider`), echte prijzen. AI draait via de bestaande infrastructuur met credits en daglimiet.

## 5. Kwaliteit fase 9 (wat echt getest is)
Gemeten op 2026-11-30 (echte exitcodes, één Playwright-run tegelijk, `--trace off`):
- tsc 0 fouten; vitest 104 bestanden / 1272 tests groen; PGlite `tests/rls/alles.mjs` 38/38; lint-ratchet 0 ✗.
- Volledige E2E telefoon + desktop: 615 geslaagd, 12 mislukt, 74 overgeslagen (53,9 min). Daarvan 8 door fase 9 veroorzaakt en opgelost (paginamarge, "ontbijt/middag/avond") en hergedraaid: 20/20 groen; 1 echte bug gevonden en opgelost (BUG-203, weer); `budget.spec` bleek flaky (apart groen). Rest: BUG-204 (weekvoorstel met mee-eters op maandag, faalt ook op fe9c5c7).
- kwaliteit-20 op 5 projecten: 98/100; de 2 rode (groot-duidelijk, test 1 en 18) falen ook op fe9c5c7 (BUG-205).
- mobiel-390 (mobiel-kwaliteit, a11y-nieuw, mobiel-breedtes, lijst, vandaag): 60/60.
- Rondgang `npm run schermen` voor (21f974b) en na: 2/2.

Toegevoegd:
- `a11y-nieuw.spec.ts`: axe op 12 schermen uit fase 3–8 + partnercampagne, licht en "Extra duidelijk".
- `mobiel-kwaliteit.spec.ts`: 12 nieuwe schermen op 320, 360, 390, 768, 1024 en 1440 px; 200 % + "Extra duidelijk" op 390 px inclusief de datumvelden van een nieuwe campagne (BUG-183).
- Rondgang (`npm run schermen`) uitgebreid met week samenstellen, mijn keuken, assistent, abonnement, makerpagina en privacy.

## 6. Bekende risico's
- Alles is getest in Chromium-emulatie tegen een nep-databank; geen echte toestellen (VoiceOver/TalkBack), geen WebKit op deze machine (BUG-117), geen echte RLS op productie.
- Zolang de migraties niet uitgevoerd zijn, bewaren meerdere modules op het toestel (verdwijnt bij wissen van browsergegevens).
- RLS gebruikt nog `is_admin` (BUG-097): de rollenmatrix in de app is strenger dan de databank.
- Flaky tests: `winkelmodus.spec` (BUG-149), `budget.spec` (fase 9: één keer rood in de volle run, apart groen).
- Datumafhankelijke rode tests op maandag: BUG-204 en BUG-205 (ook op de code van vóór fase 9).
- Lint-baseline (BUG-013) en zod 3 (BUG-035) staan nog open.
