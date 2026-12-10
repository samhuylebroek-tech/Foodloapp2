# Eisen aan een echte betaalprovider (fase 6, voorstel — geen keuze gemaakt)

Vandaag praat Foodlo uitsluitend met `TestBetaalProvider` (`src/lib/betalen/test-provider.ts`)
via de interface `BetaalProvider` (`src/lib/betalen/types.ts`) en `kiesBetaalProvider()`
(`src/lib/betalen/provider.ts`), die alles behalve de testmodus weigert zolang
`BETAALPROVIDER_GEKOPPELD = false`. Er wordt niets aangerekend, teruggestort of uitbetaald.

## Wat de interface vraagt

| Functie | Doel | Test vandaag |
| --- | --- | --- |
| `startCheckout` | Gehoste betaalpagina; Foodlo ziet nooit kaartgegevens | lokaal pad, geen netwerk |
| `verwerkWebhook` | Ondertekende gebeurtenis → genormaliseerd `BetaalEvent`, idempotent op event-id | vaste testhandtekening (bewust onveilig) |
| `haalStatus` / `annuleer` | Status opvragen, opzeggen aan het einde van de periode | statusmachine |
| `terugbetaal` | (Gedeeltelijke) terugbetaling, o.a. herroeping binnen 14 dagen | `test_terugbetaald` |
| `startUitbetaling` | Uitbetaling aan makers (marketplace) | `zou_uitbetaald_worden` |

## Harde eisen (een provider die één hiervan mist, valt af)

1. **PCI DSS via gehoste checkout of betaal-elementen** (SAQ A): geen kaartgegevens op Foodlo-servers of in logs.
2. **Ondertekende webhooks** met geheim per omgeving, herhaalbescherming en vaste event-id's.
3. **Abonnementen**: proefperiode, maand en jaar, pro rata bij overstap, opzeggen tegen periode-einde, mislukte betaling met automatische herpogingen (genadeperiode).
4. **Terugbetalingen** volledig en gedeeltelijk via API, met creditnota-gegevens.
5. **Btw/OSS**: btw per land van de klant (EU One-Stop-Shop), correcte facturen of factuurgegevens, Belgische notatie; tarieven configureerbaar (nu 21 % als voorbeeld in `prijzen.ts`).
6. **Marketplace-uitbetalingen** aan makers met **KYC/KYB** door de provider, uitbetalingsschema, inhoudingen (platformfee, betaalkosten) en jaaroverzichten.
7. **Chargebacks/geschillen**: meldingen via webhook, bewijs kunnen indienen, rechten automatisch intrekken bij verloren geschil.
8. **SCA/3-D Secure** (PSD2) en lokale methodes (Bancontact, Payconiq/Wero, SEPA-domiciliëring).
9. **Testomgeving** die gelijk is aan productie (testkaarten, testwebhooks).
10. **Gegevens in de EU** of passende waarborgen (AVG), verwerkersovereenkomst.

## Vergelijkingscriteria (wegen na juridische en fiscale review)

- Kosten per transactie (kaart, Bancontact, SEPA), vaste kosten, kosten per uitbetaling en per geschil.
- Ondersteuning van makers in andere landen (uitbetaling, valuta, belastingformulieren).
- Hoeveel van de btw/OSS-administratie de provider overneemt (merchant of record of niet).
- Kwaliteit van de API: idempotentie, webhooks, SDK zonder vendor lock-in, export van gegevens.
- Fraudebeheer, limieten voor nieuwe makers, uitbetalingsvertraging.
- Toegankelijkheid van de gehoste checkout (WCAG 2.2 AA, grote tekst, Nederlands).
- Overstapbaarheid: abonnementen en klantreferenties exporteerbaar.

## Wat er moet gebeuren vóór een echte koppeling (gate G5)

1. Juridische review (algemene voorwaarden, herroepingsrecht digitale inhoud, makercontract).
2. Fiscale review (OSS, facturatie, rol van Foodlo als platform).
3. Veiligheidsreview van webhooks, geheimen en rechten (`entitlements` blijft alleen door de server te schrijven, voorstel 0012/0023).
4. Een aparte migratie die `modus = 'live'` toelaat; daarna pas `BETAALPROVIDER_GEKOPPELD = true`.

## M10-D — affiliate-links en kortingscodes (alleen architectuur, testmodus)

Code: `src/lib/betalen/promoties.ts` (puur, geen databank, geen netwerk), getest in
`promoties.test.ts`. Alles draagt `PROMOTIE_MODUS = "test"`; niets is actief en geen scherm toont
het al aan klanten.

| Onderdeel | Regel in de code | Wat nog nodig is voor echt gebruik |
| --- | --- | --- |
| Affiliate-link | alleen https, geen gebruikersnaam/wachtwoord in de URL, `rel="sponsored noopener noreferrer nofollow"`, zichtbaar label "Affiliate-link (test) · partner", persoonsgebonden parameters (user_id, e-mail, allergie, gclid, fbclid …) worden verwijderd; alleen een vaste makercode `ref=foodlo-<maker>` | contract per affiliate-netwerk, cookie/ePrivacy-review (geen tracking zonder toestemming), migratievoorstel voor links en commissie-overzichten, btw op commissie |
| Commissieverdeling | `affiliateVerdeling`: makerdeel naar beneden afgerond, platform de rest; som klopt altijd | uitbetaling via dezelfde marketplace-uitbetaling als abonnementen (KYC/KYB bij de provider) |
| Kortingscode | `pasKortingToe`: vorm `A-Z0-9-` (4–20), per product, geldig van/tot, maximum gebruik, procent (1–100) of vast bedrag, nooit onder € 0, duidelijke reden bij weigering; de verdeling (btw, betaalkosten, platform, maker) loopt via `verdeelOpbrengst` op de prijs ná korting | opslag + teller in de databank (atomisch ophogen, alleen server), misbruikgrens per account, wie de korting draagt (maker of platform) contractueel vastleggen, weergave op de factuur/creditnota |

Grondregels (gelden ook na activatie):

- **Provider-onafhankelijk.** Kortingen worden in Foodlo berekend en als bedrag aan de gehoste
  checkout meegegeven, of als couponobject van de provider gespiegeld; geen codepad mag van één
  provider afhangen (`BetaalProvider`-interface).
- **PCI.** Ook met korting blijft de betaling op de gehoste checkout (SAQ A); Foodlo ziet geen
  kaartgegevens.
- **Btw.** Korting gaat van de prijs inclusief btw af; de btw wordt op het verlaagde bedrag
  berekend (OSS per land na de fiscale review).
- **Terugbetaling.** Een terugbetaling betaalt terug wat werkelijk betaald is (na korting), en
  trekt het makerdeel van de volgende uitbetaling af; bij een geschil worden rechten ingetrokken.
- **Uitbetalingen/KYC.** Makers worden pas uitbetaald na KYC/KYB bij de provider; affiliate-
  commissie volgt dezelfde weg en hetzelfde schema.
- **Veiligheid en eerlijkheid.** Affiliate-links en kortingen veranderen nooit allergie- of
  dieetregels, voorstellen of volgorde; ze zijn altijd gelabeld. Geen persoonsgegevens naar een
  partner of affiliate-netwerk.
