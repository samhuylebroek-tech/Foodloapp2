# Acceptatie M9 — de tien scenario's, wat echt getest is

**Datum:** 9 december 2026 · **Code:** `claude/sleepy-euler-eghoc3` (zie §3 voor de commit van de regressie)
**Omgeving:** alleen de nep-Supabase (`tests/e2e/fake-supabase.mjs`) en PGlite; verzonnen mensen en gegevens.
Geen productie, geen echte winkel, geen echte betaling. Externe verzoeken zijn in elke E2E geblokkeerd.

Statussen zoals in MASTER-M9: **A** volledig gebouwd en aantoonbaar werkend · **B** gebouwd, onvoldoende getest ·
**D** alleen testmodus · **G** geblokkeerd (extern, toestel, beslissing).

## 1. Per scenario

| # | Scenario | Bestand(en) | Wat de test echt doet (UI-stappen + eindtoestand) | Projecten | Resultaat | Status G (niet emuleerbaar, niet gefaket) |
|---|---|---|---|---|---|---|
| 1 | Nieuwe gebruiker | `scenario-01-nieuwe-gebruiker.spec.ts` (+ `nieuwe-gebruiker-volledig.spec.ts`) | Op een **lege** databank: account maken → "Je eerste week" (notenallergie, 30 min; geen toestemming gevraagd voor eigen gegevens) → 7 voorstellen → bewaren; databank: 7 maaltijden, elk zonder noten en ≤ 30 min → eigen recept via tekst plakken, nakijken (nog niets bewaard), bewaren → de maaltijden van deze week staan in de Week → lijst automatisch, afvinken blijft na herladen → kookstand → 4 sterren in de databank | telefoon, desktop, mobiel-390, tablet-768 | zie §3 | echte e-mailbevestiging, echte winkel |
| 2 | Budgetgebruiker | `scenario-02-budget.spec.ts` | Week → budgetoverzicht, prijslabels, werkelijk uitgegeven (fout → melding, herladen), prijsbron kiezen, goedkope recepten met filters; toetsenbord + Extra duidelijk 200 % | idem | zie §3 | echte winkelprijzen (richt-/testprijzen gelabeld) |
| 3 | Online boodschappen | `scenario-03-online.spec.ts` | Lijst → testmandje (voorkeur, prijs per kilo, TEST-kenmerk) → overdracht (kopiëren, afdrukken, webwinkel-link zonder te openen); nooit "besteld" | idem | zie §3 | **officiële checkout bij een winkel** (geen publieke API; partnerschap nodig) |
| 4 | Winkel vergelijken | `scenario-04-vergelijken.spec.ts` | Eerlijke winnaar alleen met ≥ 70 % gemeenschappelijke prijzen, prijs invullen, voorkeurswinkel, gezinslijst verdelen met ongedaan maken | idem | zie §3 | echte actuele winkelprijzen |
| 5 | Gezin | `scenario-05-gezin.spec.ts` | Twee browsers: Marie zoekt Sofie en nodigt uit (databank: `uitgenodigd`; "Wacht op antwoord"; opnieuw zoeken = "Uitgenodigd", geen knop) → Sofie neemt aan (databank: `actief`) → Sofie ziet het gezinsmenu → Marie vraagt Sofie het brood te halen (databank: toewijzing) → Sofie ziet "Jij haalt dit" en vinkt af (databank) → Marie ziet het na herladen → kookstand waarschuwt "Gust eet mee" (vegetarisch, hard) | idem | zie §3 | realtime zonder herladen (nep heeft geen realtime), pushmeldingen op een toestel; **de databankfuncties `zoek_gebruiker`, `nodig_gezinslid`, `accepteer_gezin` staan niet in de repo-migraties** — de nep bootst hun bedoeling na, hun echte gedrag is niet bewezen |
| 6 | Creator | `scenario-06-creator.spec.ts` (+ `creator-m9.spec.ts`) | Profiel → twee recepten openbaar publiceren → video-link (databank) → team keurt één goed en wijst één af met reden (databank: `afgewezen`) → fan volgt niemand ("Je volgt nog niemand") → ziet het goedgekeurde, niet het afgewezen recept → "Volgen" (aria-pressed, databank) → recept staat bij "Volgend" op Ontdek → maker ziet "minder dan 5" volgers als testgegevens, geen namen, en de reden van de afwijzing | idem | zie §3 | echte video-hosting, betaalde abonnementen (E-05) |
| 7 | Voorraad / verspilling | `scenario-07-voorraad.spec.ts` (+ `kwaliteit-20` nr. 10, `restjes`, `gebruik-eerst`) | Voorraad aanvullen (eigen invoer ontleed, snel toevoegen) → "Je hebt … van de …" bij pompoensoep → "Ontbrekende op mijn lijst": pompoen, uien, olijfolie komen er **niet** op → koken met 2 porties restje → restje op Vandaag inplannen zonder nieuwe boodschappen → afvinken + "Klaar met winkelen" zet het product in de voorraad | idem | zie §3 | kassabon/barcode via camera |
| 8 | Privacy | `tests/rls/acceptatie-08.mjs` (PGlite) + `scenario-08-privacy.spec.ts` (E2E) | PGlite: A/B, verschillende gezinnen, partner, maker op alle voorstellen samen. E2E met strikte leesregels in de nep (opt-in `/__privacy`): B ziet geen week, lijst, voorraad, privérecepten (ook niet via rechtstreekse link), gezinsleden of allergieën van A; wel een openbaar goedgekeurd makerrecept. Controle: A ziet zijn eigen gegevens wél. **Negatieve controle:** zonder strikte regels faalt de B-test (de Week toont dan Maries maaltijden) | E2E: idem; PGlite: 1 run | zie §3 | — (de nep-regels zijn strenger dan productie: delen via `has_share` wordt niet nagebootst; dat delen is in PGlite getest) |
| 9 | Mobiel | `scenario-09-mobiel.spec.ts` (+ `a11y-m9`, `m7-offline`, `offline`) | Manifest (naam, standalone, iconen 192/512 any+maskable laden als PNG, share target) en service worker met offline-scherm in de cache; offline: melding op de lijst, afvinken offline wordt na herstel verstuurd (databank); delen met nagebootst deelmenu (tekst eindigt met "Je bestelt en betaalt zelf …"), zonder deelmenu kopiëren als terugval; deelmenu naar Foodlo (POST `/api/delen` → 303 → voorgevuld, niets bewaard) | idem | zie §3 | installeren op een echt toestel, echt deelmenu van het besturingssysteem, camera, pushmeldingen, VoiceOver/TalkBack, iOS-shell (F-05) |
| 10 | Foutafhandeling | `scenario-10-fouten.spec.ts` | Geen netwerk, winkel antwoordt niet, product niet gevonden, prijs onbekend, mandje mislukt, tabel ontbreekt, twee weekbudgetten | idem | zie §3 | echte winkel-API-fouten |

## 2. Toegankelijkheid en mobiel voor de nieuwe M9-schermen (F-01..F-04)

`tests/e2e/a11y-m9.spec.ts` (projecten desktop en mobiel-390; de breedtes 360/390 zet de test zelf):
/budget, /vergelijken, makersstatistiek (/maker), Week met vorige weken (budgetgeschiedenis), "Stel je week samen"
(meerdere weken), mandje met export/delen, en "Lijst meenemen" op de lijst.
- axe (WCAG 2.2 A/AA) zonder ernstige/kritieke fouten, licht én Extra duidelijk + tekst 200 %;
- geen horizontale scroll en niets in de inhoud breder dan het scherm op 360 en 390 px (en bij 200 %);
- bedieningselementen in de inhoud ≥ 44 × 44 px (tekstlinks in een zin uitgezonderd; een onzichtbaar groter
  raakvlak zoals bij de schakelaars telt mee; ½ px speling voor afronding);
- toetsenbord: 40 × Tab per scherm, focus altijd zichtbaar (outline/ring) en nooit volledig bedekt;
- F-02/F-03: "Lijst meenemen" offline met alleen het toetsenbord, kopiëren werkt, Escape zet de focus terug.

Gevonden en opgelost: **BUG-254** (focus viel na "Lijst meenemen" op het begin van de pagina), **BUG-255**
(receptlinks op /maker 32 px hoog), **BUG-257** ("minder dan 5" brak af met een losse "5").
F-04 bundel: ingang 236,9 kB gzip (M7: 236,3 kB) → +0,6 kB, binnen de grens van +5 kB.
F-05 (iOS, echte toestellen, schermlezer): **G**.

## 3. Volledige regressie op de laatste commit

Alle cijfers zijn echte uitvoeringen in de cloudcontainer tegen de nep-Supabase (poorten 4339/54439,
`--trace off`, één Playwright-run tegelijk). Exit codes zoals de shell ze gaf.

| Laag | Commit | Commando | Resultaat | Exit |
|---|---|---|---|---|
| Typecontrole | 4a7dd07 | `npm run typecheck` | geen fouten | 0 |
| Unit | 40d12ac | `npx vitest run` | 147 bestanden, 1774 tests geslaagd | 0 |
| Lint-ratchet | 40d12ac | `node scripts/lint-ratchet.mjs origin/v2/dev` | 0 ✗ (geen nieuwe meldingen) | 0 |
| Build | 4a7dd07 | `npm run build` | geslaagd | 0 |
| Bundel (F-04) | c34cbce | bundelmeting | ingang 236,9 kB gzip (M7: 236,3 kB) | 0 |
| Databankregels | c34cbce | `node tests/rls/alles.mjs` (PGlite) | 48/48, incl. acceptatie-08 en staging-opbouwtest | 0 |
| E2E desktop | e659091* | `--project=desktop` | 474 geslaagd, 61 overgeslagen, 0 rood | 0 |
| E2E mobiel-360 | e659091* | `--project=mobiel-360` | 70 geslaagd, 0 rood | 0 |
| E2E mobiel-390 | e659091 | `--project=mobiel-390` | 158 geslaagd, 76 overgeslagen, 0 rood | 0 |
| E2E tablet-768 | e659091 | `--project=tablet-768` | 104 geslaagd, 3 overgeslagen, 0 rood | 0 |
| E2E telefoon | e659091 | `--project=telefoon --shard=1..6/6` | 371 geslaagd, 19 overgeslagen, **1 rood** (scenario-03 klembordmelding, shard 5 → BUG-263) | shard 5: 1, overige: 0 |
| E2E getroffen specs na BUG-262 | 40d12ac | 12 specs die /mandje openen + scenario-05 | telefoon 36/36, desktop 46 + 2 overgeslagen, mobiel-360 6/6, mobiel-390 49 + 2 overgeslagen, tablet-768 21 + 2 overgeslagen en **1 rood** (scenario-03, BUG-263); 0 keer "Maximum update depth" in alle logs | 0, 0, 0, 0, 1 |
| E2E scenario-03 na BUG-263 | 4a7dd07 | `scenario-03-online --repeat-each=5` | telefoon 15/15, desktop 15/15, mobiel-390 15/15, tablet-768 15/15 (mobiel-360 draait geen scenario's) | 0 ×4 |
| Schermen | 4a7dd07 | `npm run schermen` | 2 geslaagd; alleen de datum verschilde, geen schermwijziging, dus geen nieuwe beelden | 0 |

\* desktop en mobiel-360 draaiden op de app-code van e659091; die commit wijzigde alleen een test
(scenario-05) en het bugregister. "Overgeslagen" = tests die bewust maar op één project draaien.

Tussen e659091 en 4a7dd07 veranderde in de app alleen `src/routes/mandje.tsx` (BUG-262); de rest zijn tests en documenten. Daarom zijn na
die fix alle specs die /mandje openen opnieuw gedraaid op de 5 projecten, niet de hele reeks.

**Eerdere rode reeksen, eerlijk vermeld:** reeks 4 (telefoon 2 rood, mobiel-360 16 rood) kwam doordat een
foutzoek-run tegelijk met de volledige reeks dezelfde nep-databank gebruikte (BUG-261, geen app-fout);
reeks 5 telefoon had 1 rood in scenario-05 (BUG-260, test robuuster gemaakt). Flaky gebleken en
geregistreerd: BUG-258, BUG-259, BUG-260, BUG-263.
