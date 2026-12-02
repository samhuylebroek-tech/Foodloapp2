# Premium — onderzoek en voorstel (A-046, M5)

**Stand 2 dec 2026.** Beslissing 6 van de eigenaar: *eerst onderzoeken, niets nieuw achter een betaalmuur*.
Dit document is een **voorstel**; er is niets gebouwd dat iets afsluit, er wordt niets aangerekend en de
betaalprovider is niet gekozen (`BETAALPROVIDER_GEKOPPELD = false`, alles in testmodus).

## 1. Wat er nu is
- Twee premiumrechten, allebei "extra" en niet kritisch: extra weekmenu-sjablonen en de seizoenskalender
  (`src/lib/betalen/rechten.ts`). Prijsvoorstel € 4,99/maand of € 49,90/jaar met 14 dagen proef (`prijzen.ts`), testmodus.
- `KERN_GRATIS` (met een test die het bewaakt): allergie- en dieetcontrole, lijst, planning, recepten,
  voorraad, gezin, kookstand, export blijven altijd gratis.
- Makerabonnementen (exclusieve recepten van één maker) in testmodus, voorstel 0021; platformdeel 15 %.
- AI-kost wordt per gebruiker en per dag beperkt (credits, dagbudget); dat is een kostenrem, geen premium.

**Probleem (audit):** de huidige premium geeft geen overtuigende reden om te betalen. Sjablonen en een
seizoenskalender lossen geen dagelijkse pijn op.

## 2. Waar de echte meerwaarde zit (hypothesen, niet gevalideerd)
| Kandidaat | Waarom iemand zou betalen | Kostprijs voor Foodlo | Risico |
|---|---|---|---|
| **Ruimere slimme hulp** (meer foto's/links lezen, meer Vraag Foodlo per dag) | Tijdwinst bij invoer; meteen voelbaar | Variabel (AI per actie): moet boven de kost blijven | De gratis limiet mag niet zo laag dat de basis onbruikbaar wordt |
| **Meerdere weken vooruit plannen** + herhaalweken | Gezinnen met vaste ritmes | Bijna nul (geen AI nodig) | Laag |
| **Echte winkelprijzen en promoties** bij het lijstje | Geld besparen is een sterk motief | Partnerakkoorden/API's per winkel | Afhankelijk van winkels; eerlijkheid "gesponsord" |
| **Voedingsoverzicht per week** (geen medisch advies) | Bewuste eters, ouders | Laag (berekening) | Gezondheidsclaims vermijden; nooit allergieveiligheid betalend maken |
| **Gezinsextra's** (meer dan X gezinsleden, gedeelde notities) | Grote gezinnen | Laag | Gezin zelf moet gratis blijven (KERN_GRATIS) |
| **Makerabonnementen** (per maker) | Fans van één maker | Betaalkosten + uitbetaling (KYC) | Marktplaatsplichten, btw per land |

**Nooit betalend:** alles wat met veiligheid te maken heeft (allergieën, dieet, waarschuwingen), je eigen
gegevens (export, verwijderen), de basiskringloop recept → plan → lijst → koken.

## 3. Voorgesteld onderzoek (vóór enige betaalmuur)
1. **Meten in de app (zonder betaalmuur):** hoe vaak raken gebruikers de gratis AI-limiet; hoeveel plannen
   verder dan één week; hoeveel tikken op "Naar de winkel" (geaggregeerd, `ai_gebruik_dag`, `daily_user_stats`).
2. **Rookdeurtest zonder verkoop:** op /premium per kandidaat een kaart "Zou je dit gebruiken?" (Ja/Nee),
   nooit een prijs aanrekenen, duidelijk "we onderzoeken dit". 4 weken.
3. **10 gesprekken** (5 senioren/beginners, 5 actieve koks/makers): wat kost je nu tijd of geld?
4. **Unit economics per kandidaat:** kost per actieve gebruiker (AI per actie × gebruik), betaalkosten
   (± 1,5 % + € 0,25), btw 21 % (BE), platformdeel makers 15 %.

## 4. Voorstel aan de eigenaar
- **Nu:** niets afsluiten. De twee bestaande extra's blijven in testmodus zichtbaar als "voorbeeld".
- **Eerste echte kandidaat (na onderzoek):** "Foodlo Plus" = ruimere slimme hulp + meerdere weken vooruit
  plannen; prijs te bepalen op basis van de gemeten AI-kost (doel: brutomarge ≥ 70 % bij mediaan gebruik).
- **Makers:** pas na keuze van de betaalprovider (marktplaats + KYC + btw, `BETAALPROVIDER-EISEN.md`) en
  akkoord op 0008/0021; eerst een kleine groep makers.
- **Gate G5** (juridisch, btw, security, provider) blijft verplicht vóór een echte betaling.

## 5. Open vragen voor Sam
1. Mag de rookdeurtest (stap 2) in de app, zonder prijs en zonder verkoop?
2. Welke gratis AI-limiet vind je redelijk (nu 20 slimme vragen/dag, foto lezen 2 credits in de demo)?
3. Winkelprijzen: eerst met één winkel praten, of eerst gebruikersonderzoek?
