# Acceptatie M10 — 25 gebruikersscenario's + de 10 M9-scenario's opnieuw

**Datum:** 10 december 2026 · **Branch:** `claude/sleepy-euler-eghoc3` · **Masterplan:** DEEL 10.
**Omgeving:** alleen de nep-Supabase (`tests/e2e/fake-supabase.mjs`) en PGlite; verzonnen mensen, prijzen en
winkels. In elke E2E is verkeer naar andere hosts dan 127.0.0.1 geblokkeerd (de test faalt als een echte
Supabase-, Lovable- of Foodlo-server geraakt wordt). De testserver draait **zonder AI-sleutel**
(`LOVABLE_API_KEY=""`). Geen productie, geen staging, geen echte winkel, geen echte betaling.

**Bewijs ≠ claim.** "Geslaagd" betekent: geslaagd tegen de nep-databank in de volledige regressie van M10-E
(§3). Het zegt niets over productie, een echte winkel of een echt toestel.

**Projecten** (`playwright.config.ts`): **tel** = telefoon (Pixel 7, 412 px) · **360** = mobiel-360 · **390** =
mobiel-390 · **768** = tablet-768 · **desk** = desktop 1280 px. Welke spec op welk project draait, bepaalt de config
(`testMatch`/`testIgnore`); de kolom hieronder is uit `npx playwright test --list --project=…` gehaald.

## 1. De 25 scenario's

| # | Scenario | Spec(s) | Wat de test met de gegevens doet (niet alleen knoppen) | Projecten | Uitkomst |
|---|---|---|---|---|---|
| 1 | Nieuwe gebruiker | `scenario-01-nieuwe-gebruiker` | lege databank → account → "Je eerste week" (allergie, tijd) → weekmenu en lijst in de databank | tel, 360, 390, 768, desk | §3 |
| 2 | Recept invoeren | `capture-bronnen`, `receptinvoer`, `recepten-bronnen` (+ `m10e-scenario-acceptatie` nr. 24) | PDF/Word/tekst/link → nakijken → bewaren: rij in `recipes` + `recipe_ingredients`, daarna inplannen (`meal_plan`) en op de lijst (`shopping_items`); niets bewaard zonder nakijken | tel, desk (+ 360, 390, 768 via nr. 24) | §3 |
| 3 | Weekmenu | `slimme-planner`, `m10b-planner` | voorstellen → week vullen → `meal_plan`-rijen, "Zet terug" per wissel, budget als harde grens | tel, desk (+ 360, 390 voor m10b) | §3 |
| 4 | Budgetmenu | `scenario-11-budgetmenu` | budget → menu binnen budget → in het weekmenu (databank), eerlijk over ontbrekende prijzen | tel, 360, 390, 768, desk | §3 |
| 5 | Supermarkt kiezen | `scenario-12-meerdere-winkels`, `scenario-04-vergelijken` | winkels kiezen/vergelijken op eigen prijzen (`prijs_waarnemingen`), voorkeurswinkel, levering/minimum eerlijk | tel, 360, 390, 768, desk | §3 |
| 6 | Producten matchen | **`m10e-scenario-acceptatie`** (nieuw) | lijst in de databank (+ een product dat de winkel niet kent) → aantal verpakkingen, overschot, prijs per kilo/liter → andere keuze, "Niet meenemen" → mandje: `winkel_mandjes.regels` bevat precies de keuze; niet gevonden apart, nooit met bedrag; lijst onveranderd | tel, 360, 390, 768, desk | §3 |
| 7 | Mandje vullen | `scenario-03-online`, `scenario-12-meerdere-winkels` | testmandje met TEST-kenmerk in `winkel_mandjes`, geschiedenis na herladen | tel, 360*, 390, 768, desk | §3 |
| 8 | Checkout openen | `scenario-03-online` | overdracht: kopiëren (tekst zonder prijzen), afdrukken, webwinkel-link (`target=_blank`, `noopener`, juiste host) zonder te openen; status "je bestelt zelf" | tel, 390, 768, desk | §3 |
| 9 | Gezamenlijk boodschappen | `scenario-04-vergelijken` (gezinslijst verdelen), `samenwerking` (lijst verdelen) | twee browsers: Marie laat Jan iets halen → Jan ziet het in "Mijn deel" en in de winkel; databank `shopping_items` | tel, 390, 768, desk | §3 |
| 10 | Koken + voorraad bijwerken | `scenario-07-voorraad`, `kookstand` | voorraad aanvullen → koken → voorraad afgeboekt in de databank, "eerst op" | 360, 390, 768, desk (tel sluit "voorraad"/"kookstand" uit) | §3 |
| 11 | Creatorprofiel | `scenario-06-creator` | profiel → recepten publiceren → team keurt goed/af (databank), volgers | tel, 390, 768, desk | §3 |
| 12 | Partnercontent | `m10d-partners`, `m9e-gesponsord` | `/partners/<id>` gelabeld, allergie → geen producten, bevestiging vóór de lijst; partner ziet geen klantgegevens (strikte leesregels) | tel, 360, 390, desk | §3 |
| 13 | Account exporteren | `avg-export` | export bevat alle eigen gegevens (secties uit het register) en niets van anderen | tel, desk | §3 |
| 14 | Account verwijderen | `account-verwijderen` (+ PGlite `account-verwijderen.mjs` 17/17) | verwijderen → eigen rijen weg of geanonimiseerd, gezin blijft voor de anderen | tel, desk | §3 |
| 15 | Offline | `offline`, `m7-offline`, `scenario-09-mobiel`, `scenario-10-fouten` (geen netwerk) | `context.setOffline(true)`: lijst afvinken in de wachtrij, na herstel gesynchroniseerd naar de databank; eerlijke meldingen | tel, 390, 768, desk | §3 |
| 16 | Twee toestellen synchroniseren | `twee-toestellen` | **twee browsercontexts** van dezelfde gebruiker: allergie op A → B ziet ze; tegelijk wijzigen; offline afvinken op A → B | tel, desk | §3 |
| 17 | Twee gezinsleden tegelijk | `samenwerking` | **twee browsercontexts** (Marie en Jan): dezelfde gezinsmaaltijd tegelijk veranderen → keuze, "Zet de mijne" + ongedaan maken, "Houd die van Jan"; kijker mag afvinken maar niet aanpassen; melding bij de bel | tel, desk | §3 |
| 18 | Allergieën controleren | `mee-eters-veilig`, `assistent`, `recepten-bronnen` (allergeen in nakijken) | harde regels uit `veiligheid.ts`: recept met noten → "niet geschikt voor Lotte" zonder reden te tonen; vervanger met noten tegengehouden | tel, desk | §3 |
| 19 | Externe dienst valt uit | `scenario-10-fouten` | testwinkel antwoordt niet (nagebootst via `foodlo:testwinkel-storing`): lijst blijft, overdracht blijft, geen mandjeknop | tel, 390, 768, desk | §3 |
| 20 | Product niet beschikbaar | `scenario-10-fouten`, `m10e-scenario-acceptatie` (nr. 6) | "Niet gevonden" apart, "Prijs onbekend" nooit als bedrag, telt niet mee | tel, 360, 390, 768, desk | §3 |
| 21 | Prijs verouderd | **`m10e-scenario-acceptatie`** (nieuw) + `scenario-04-vergelijken` | nagebootst: browserklok 100 dagen later → dezelfde eigen prijzen heten "Oudere prijs (6 dec. 2026)", nooit nog "Jouw prijs"; nieuwe prijs invullen → nieuwe rij in `prijs_waarnemingen` met de nieuwe datum | tel, 360, 390, 768, desk | §3 |
| 22 | Mandje mislukt | `scenario-10-fouten` | nagebootste storing: "niets besteld, lijst niet veranderd"; `winkel_mandjes` leeg, `shopping_items` gelijk; bewaren op het account mislukt → op dit toestel, gelabeld | tel, 390, 768, desk | §3 |
| 23 | Bestelling niet bevestigd | **`m10e-scenario-acceptatie`** (nieuw) + `scenario-03-online` | meegenomen naar een webwinkel, twee dagen later nog steeds "je bestelt zelf"; een **vervalste** status "bevestigd" op het toestel toont "Testmandje: niets besteld"; elke rij in `winkel_mandjes` is `test=true`, `provider=test`, `TEST-…`, zonder status | tel, 360, 390, 768, desk | §3 |
| 24 | Gebruiker zonder AI-sleutel | **`m10e-scenario-acceptatie`** (nieuw) + `receptinvoer`, `capture-bronnen`, `fase8-privacy` (AI uit) | server zonder sleutel: tekst → nakijken "zonder slimme hulp" (twijfel gemeld) → bewaren (`recipes` + `recipe_ingredients`), geen rij in credit- of AI-tabellen, geen verkeer naar een AI-host | tel, 360, 390, 768, desk | §3 |
| 25 | Groot tekstformaat | `kwaliteit-20` (project groot-duidelijk + 360/768), `scenario-onderbalk-200`, **`a11y-m10e-hoofdroutes`** (nieuw), Extra duidelijk-varianten in scenario-03/04/12 | tekst 200 % + "Extra duidelijk": niets opzij scrollen, onderbalk bereikbaar, axe 0 ernstige op **alle** gebruikersroutes | tel, 360, 390, 768, desk | §3 |

\* scenario-03 draait niet op mobiel-360 (die `testMatch` neemt alleen scenario-11/12 en m10b/d/e); het mandje op
360 px is gedekt door `scenario-12-meerdere-winkels` en `m10e-scenario-acceptatie`.

## 2. De 10 M9-scenario's opnieuw
`scenario-01` … `scenario-10` (zie `ACCEPTATIE-M9.md` voor wat elk doet) zitten in de volledige regressie van §3,
op dezelfde projecten als in de tabel hierboven. scenario-08 heeft ook de PGlite-kant (`tests/rls/acceptatie-08.mjs`,
in `alles.mjs`).

## 3. Uitkomst (volledige regressie M10-E)
Zie onderaan; ingevuld na de regressie met de echte exitcodes per shard.

## 4. Wat deze acceptatie NIET bewijst
- Productie, staging, een echte winkel-API, een echte betaling of een echt taalmodel.
- Echte toestellen, VoiceOver/TalkBack, echte iOS-Safari (WebKit-project alleen met `WEBKIT=1`, niet gedraaid).
- Gedrag met het live schema (nog niet vergeleken; `schema-vergelijk.mjs` wacht op een dump van de eigenaar).
