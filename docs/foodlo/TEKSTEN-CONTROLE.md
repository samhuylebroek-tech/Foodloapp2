# Tekstcontrole (fase 9, 2026-11-21)

Kort overzicht: één naam per ding, gewone taal, je/jij-vorm, Belgisch-Nederlands.
Gecontroleerd met grep over `src/routes`, `src/components` en `src/lib/hulp` en op de schermen (390 px, gewoon en "Extra duidelijk").

## Eén naam per ding

| Ding | Naam in de app | Niet gebruiken | Opmerking |
|---|---|---|---|
| Pushberichten op je telefoon | **Herinneringen** (`/meldingen`, Meer, Instellingen) | "notificaties" | |
| Berichten in de app (bel bovenaan: gezin, makers) | **Meldingen** | | Privacykaart heet nu "Herinneringen en meldingen", want ze dekt beide (was "Meldingen"). |
| Onderbalk-plek met recepten + voorraad | **Keuken** | | Wissel bovenaan: "Recepten" / "Voorraad". |
| Wat je in huis hebt | **Voorraad** | "pantry", "inventaris" | |
| Toestellen, ervaring, voorraadmodus | **Mijn keuken** (`/mijn-keuken`) | | Open vraag voor de eigenaar: lijkt op de plek "Keuken". Voorstel: "Mijn kookprofiel". Niet gewijzigd (naam staat in hulpteksten en tests). |
| Betaald plan van Foodlo | **Premium** | "Pro", "Plus" | Grep: 0 keer "Pro"/"Plus". |
| Abonnement op één maker | **Abonnement bij <maker>** | "lidmaatschap" | Knop op de makerpagina: "Abonnement" / "Jouw abonnement". |
| AI-functies | **Slimme hulp (AI)** | | "AI-gebruik" voor de teller in Instellingen. |
| Gezinsleden | **gezin** | "huishouden" in de UI | "huishouden" alleen in technische documenten. |
| Testmodus | **Testmodus: er wordt niets aangerekend** | | Overal dezelfde band (`TestmodusBand`). |

## Vorm en taal
- Je/jij-vorm: grep naar `u`, `uw`, `u kunt`, `gelieve` in UI-tekst: **0** treffers.
- Belgische notatie: "€ 4,50", 24 uur ("18:30"), datum "21 november".
- Fase 9 aangepast:
  - Privacy › Allergieën en dieet: "nooit naar je gezin" klopte niet. Nu: "Ze gaan nooit naar de AI en nooit naar makers. Je gezin ziet alleen dat een gerecht niet past voor jou, niet waarom, tenzij je dat zelf deelt." (zelfde zin op de kaart "Delen met je gezin" en in het hulpartikel over allergieën, dat ook nog "alleen op dit toestel" zei).
  - Gecontroleerd en juist gelaten: de assistent ("Allergieën en dieet gaan nooit naar de AI"; tekst gaat via `voorAI()`), de AI-kaart ("nooit je naam of je gezin"; de adapter stuurt alleen de opgeschoonde vraag).
  - Voorraad (niet bijhouden): de keuze "Na het winkelen" staat er pas als je je voorraad bijhoudt; staat er toch iets in je voorraad, dan zegt een zin dat het bewaard blijft maar niet meetelt.

## Open (beslissing eigenaar)
- Standaard "Na het winkelen": "altijd" of "eerst vragen" (niet gewijzigd).
- "Mijn keuken" hernoemen (zie tabel).
- Professionele vertaalreview van de vaste UI-teksten (CLAUDE.md) staat nog open.
