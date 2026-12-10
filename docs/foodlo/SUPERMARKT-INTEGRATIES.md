# Supermarktintegraties — onderzoek M9 fase A, geactualiseerd in M10-A (§7)

**Datum onderzoek:** 8 december 2026
**Door:** Claude Code (M9-A), branch `claude/sleepy-euler-eghoc3`
**Wat dit is:** een overzicht van wat er **officieel** bestaat om Foodlo te koppelen aan Belgische en Nederlandse
supermarkten, en wat Foodlo nu al kan bouwen zonder akkoord van een winkel.
**Wat dit niet is:** juridisch advies, en geen bevestiging door de winkels zelf. Niemand bij een winkel is
gecontacteerd, er is geen account aangemaakt en niets ingediend.

## 0. Hoe dit onderzocht is (en de grenzen)
- Alleen **publieke** bronnen via een zoekmachine. De samenvattingen van de zoekmachine zijn gelezen; de
  officiële pagina's zelf openen lukte in deze cloudsessie niet voor elke site (het netwerk liet
  `openfoodfacts.github.io` en `world.openfoodfacts.org` niet toe). Daarom staat bij elke conclusie **zeker** of
  **onzeker**, met de bron.
- **Zeker** = een officiële bron van de winkel of organisatie zegt het (of een vakblad citeert een persbericht).
  **Onzeker** = alleen een vakblad, een tussenpersoon (affiliatelijst) of de afwezigheid van een bron.
- "Geen officiële API gevonden" betekent: in publieke bronnen niet gevonden. Het kan zijn dat een winkel een
  besloten partnerprogramma heeft; dat kan alleen een gesprek met de winkel uitwijzen.
- **Nooit als oplossing voorgesteld:** scraping, onofficiële (nagebouwde) app-API's, inloggen namens de gebruiker
  bij de winkel. Waar ze bestaan, staan ze vermeld als "bestaat, niet toegestaan".

## 1. Conclusie in één oogopslag
| Winkel | Officiële publieke API voor apps | Online bestellen (eigen checkout) | Wat Foodlo nu mag/kan | Status |
|---|---|---|---|---|
| Colruyt / Collect&Go | **Nee** (productdata alleen leverancier → Colruyt via GS1) | Ja: afhalen, lockers, thuislevering | Lijst exporteren/delen; link naar collectandgo.be (zoekpagina) zonder productkoppeling | Zeker (geen API voor derden gevonden), onzeker (besloten programma) |
| Delhaize (BE) | **Nee** gevonden (alleen EDI voor leveranciers) | Ja: afhalen en levering | Export; link naar delhaize.be | Onzeker |
| Carrefour BE | **Nee** voor recepten/mandjes; wel een **marketplace-API** (Mirakl) voor verkopers | Ja (levering) | Export; link naar carrefour.eu | Onzeker |
| Albert Heijn (NL en BE) | **Nee** officieel; onofficiële app-API's bestaan (**niet toegestaan**) | Ja: ah.be/ah.nl, ophalen en bezorgen (BE: ±1 op 2 Vlaamse gezinnen) | Export; link naar ah.be; affiliate **onzeker** (alleen via tussenpersoon gemeld) | Zeker (geen publieke API), onzeker (affiliate) |
| Jumbo | **Nee** gevonden; wel retail-media (adverteren) | Ja (NL) | Export; affiliate **onzeker** | Onzeker |
| Lidl | **Nee** | Webshop vooral non-food (BE) | Export (lijst), geen online boodschappen om naar te sturen | Onzeker (bronnen oud) |
| Aldi | **Nee** | Geen online boodschappen in BE gevonden | Export | Onzeker (bronnen oud) |
| Spar / Okay / Intermarché | Niets gevonden | Okay: Collect&Go-afhaalpunt in sommige winkels | Export | Onzeker |
| Picnic | **Nee** officieel; onofficiële wrapper bestaat (**niet toegestaan**), BE niet in die wrapper | NL/DE/FR; BE niet bevestigd | Niets zonder akkoord | Onzeker |
| Open Food Facts | **Ja**, open API en datadump (ODbL) | — (geen winkel) | Productinfo, allergenen, Nutri-Score via streepjescode; **geen winkelprijzen** | Zeker (licentie), details nalezen |
| Open Prices (Open Food Facts) | **Ja**, open API (ODbL) | — | Door gebruikers ingegeven prijzen **met datum en plaats**: alleen als "door gebruikers gemeld, datum X", nooit als actuele winkelprijs | Zeker (bestaan, licentie), dekking BE onbekend |
| GS1 (Verified by GS1 / My Product Manager) | Ja, maar **lidmaatschap** nodig voor API; gratis opzoeken beperkt (±30/dag) | — | Later: productidentiteit via GTIN; niet voor prijzen | Zeker (bestaan), voorwaarden nalezen |
| Instacart Developer Platform | Ja, maar **Noord-Amerika** | — | Niet bruikbaar in BE/NL; wel een goed **voorbeeld** van hoe een "recept → mandje"-koppeling werkt | Zeker (bestaan), onzeker (landen) |
| Whisk/Samsung Food, SideChef, Chicory | Commerciële "shoppable recipes"-diensten | — | In BE/NL geen winkelkoppeling gevonden (SideChef: VK en DE; Ahold Delhaize had in NL ooit iets via Whisk) | Onzeker |

**Kort:** geen enkele Belgische supermarkt biedt een publieke, officiële manier om vanuit een andere app een
mandje te vullen of actuele prijzen op te halen. Elke echte koppeling vraagt een **samenwerking** (contract) met
de winkel of met een tussenpersoon die al een contract heeft. Tot dan kan Foodlo eerlijk werken met:
richtprijzen (gelabeld), een exporteerbare lijst, een link naar de webwinkel, en open productdata (zonder prijzen).

## 2. Per winkel
Kolommen: officiële API · nodige toestemming · beschikbare gegevens · actuele prijzen/voorraad · mandje aanmaken ·
officiële checkout · levering/afhalen · toegestane deeplinks · status.

### 2.1 Colruyt en Collect&Go (Colruyt Group)
- **Officiële API voor derden:** niet gevonden. Colruyt Group ontvangt productgegevens van leveranciers **alleen via
  het GS1-netwerk (GDSN)**; dat is een kanaal leverancier → winkel, niet winkel → app.
  Bron: [Colruyt Group — leveranciers](https://www.colruytgroup.com/en/suppliers),
  [RetailDetail: Colruyt wil productdata enkel via GS1](https://www.retaildetail.eu/news/food/colruyt-group-wants-to-receive-product-data-exclusively-via-gs1-platform/).
- **Toestemming nodig:** ja, een partnerschap met Colruyt Group (geen publiek programma gevonden).
- **Gegevens / prijzen / voorraad:** niet beschikbaar voor derden. Er bestaan betaalde scrapers ("Colruyt Scraper"
  op Apify) → **bestaat, niet toegestaan** als oplossing.
- **Mandje aanmaken / checkout:** alleen in de eigen webwinkel en app van Collect&Go.
- **Levering/afhalen:** afhalen (ook lockers), thuislevering in uitbreiding sinds 2020/2025; Colruyt en Bio-Planet in
  één bestelling sinds nov. 2025. Bron: [Colruyt Group — Collect&Go](https://www.colruytgroup.com/en/our-brands/consumer-brands/collect-go),
  [persbericht Collect&Go + Bio-Planet](https://press.colruytgroup.com/collectgo-combines-colruyt-and-bio-planet-in-a-single-online-shop.json),
  [RetailDetail: levering uitgebreid](https://www.retaildetail.eu/news/food/colruyt-expands-home-delivery-further/).
- **Deeplinks:** geen gedocumenteerde "voeg toe aan mandje"-link gevonden. Een gewone link naar de startpagina of
  zoekpagina van de webwinkel is een gewone hyperlink (geen koppeling); de exacte vorm van een zoek-URL is **niet
  geverifieerd** en hoort pas in de app na controle.
- **Status:** zeker dat er geen publieke API is gevonden; onzeker of er een besloten programma bestaat.

### 2.2 Delhaize (België, Ahold Delhaize)
- **Officiële API:** niet gevonden. Wat bestaat: EDI voor leveranciers (bestellingen, facturen) via derden
  (Seeburger, Edicom) — B2B, niet voor apps. Bron: [EDI Delhaize (Seeburger)](https://www.seeburger.com/info/edi-trading-partners/delhaize-edi/).
- **Toestemming:** partnerschap nodig.
- **Online:** afhalen (zonder servicekost aangekondigd) en levering; e-commercecentrum in Vorst.
  Bron: [RetailDetail: Delhaize e-commerce](https://www.retaildetail.eu/news/food/e-commerce-is-gaining-momentum-at-delhaize/),
  [Ahold Delhaize: samenwerking met bol](https://www.aholddelhaize.com/news/delhaize-and-bol-com-start-collaboration-in-belgium/).
- **Prijzen/voorraad/mandje/deeplinks:** niets publiek gevonden.
- **Status:** onzeker.

### 2.3 Carrefour België
- **Officiële API voor recepten/mandjes:** niet gevonden. Wel: een **marketplace** voor verkopers via Mirakl
  (connectoren zoals e-tailize, Channable) — dat is om producten **te verkopen** op Carrefour, niet om een
  klantmandje te vullen. Bron: [e-tailize — verkopen op Carrefour](https://e-tailize.com/help/marketplaces/sell-on-carrefour/),
  [Carrefour + Food-X (BE eerste markt)](https://www.businesswire.com/news/home/20200915005870/en/Carrefour-Group-Partners-Food-X-Technologies-Enhance-e-commerce).
- Onofficiële "Carrefour API"-skills (zoeksuggesties van de Franse site) → **bestaat, niet toegestaan**.
- **Status:** onzeker.

### 2.4 Albert Heijn (Nederland en België)
- **Officiële API:** niet gevonden. Er bestaan meerdere **onofficiële** bibliotheken die de app-API nabootsen
  (AppiePy, albert-heijn-wrapper); AH heeft zo'n interne API in 2021 ook al eens weggehaald → **bestaat, niet
  toegestaan**, en bovendien onbetrouwbaar. Bron: [AppiePy (GitHub)](https://github.com/rkalis/AppiePy),
  [albert-heijn-wrapper (npm)](https://www.npmjs.com/package/albert-heijn-wrapper).
- **Affiliate:** affiliatelijsten melden een AH-programma (NL) sinds 2024; voorwaarden en deeplinks niet bevestigd
  → **onzeker**. Bron: [affilitizer](https://www.affilitizer.com/programs/ah.nl), [shopper.com](https://shopper.com/partnerships/ah-nl-affiliate-program).
- **België:** bestellen via ah.be en de AH-app; ophalen of bezorgen; minimum € 50, bezorgen vanaf € 1,70
  (klantenservicepagina, kan gewijzigd zijn). In oktober 2026 werden online bestellingen na een cyberincident
  tijdelijk stilgelegd. Bron: [ah.be — thuislevering](https://www.ah.be/klantenservice/thuisleveren/thuislevering),
  [RetailDetail: AH breidt levering uit](https://www.retaildetail.be/nl/news/food/albert-heijn-expands-home-deliveries-belgium/),
  [VRT, 18 okt 2026](https://www.vrt.be/vrtnws/nl/2026/10/18/albert-heijn-bestellingen/).
- **Recepten → mandje:** Ahold Delhaize bood in NL ooit "shoppable recipes" aan (via Whisk, 2018-bronnen); geen
  actueel programma voor derden gevonden. Bron: [Brainstation over Whisk](https://brainstation.io/magazine/kroger-partners-with-whisk-for-online-recipe-ordering).
- **Status:** zeker dat er geen publieke API is; onzeker over affiliate.

### 2.5 Jumbo (Nederland, enkele winkels in België)
- **Officiële API:** niet gevonden. Wel **Jumbo Retail Media** (adverteren, merkpagina's met recepten) — dat is
  een advertentieproduct, geen koppeling. Bron: [Jumbo Retail Media brochure 2025](https://adverteren.jumbo.com/wp-content/uploads/2024/10/JRM_brochure_2025.pdf).
- **Affiliate:** gemeld door een tussenpersoon, niet bevestigd → onzeker. (Het Daisycon-programma "Jumbo" is een
  sportwinkel, geen supermarkt.)
- **Status:** onzeker.

### 2.6 Lidl en Aldi
- **API:** niets gevonden. Lidl België heeft een webshop, vooral non-food; Aldi België: plannen gemeld, geen
  online boodschappen gevonden. Bronnen zijn oud (2016–2020) → **onzeker**.
  Bron: [Lidl webshop BE](https://ecommercenews.eu/?p=6492), [RetailDetail: Aldi voorzichtig online](https://www.retaildetail.eu/en/news/food/aldi-takes-cautious-online-steps).
- **Wat kan:** alleen de lijst (export, afdrukken, delen) en de afdelingsvolgorde (voorbeeldindeling, al in de app).

### 2.7 Spar, Okay, Intermarché en andere
- Niets gevonden over API's. Okay-winkels zijn soms afhaalpunt van Collect&Go.
  Bron: [RetailDetail: eerste Okay met Collect&Go-punt](https://www.retaildetail.be/nl/news/food/un-premier-magasin-okay-avec-point-de-collecte-collectgo-ouvre-ses-portes-a-heusden).
- **Status:** onzeker.

### 2.8 Picnic
- **Officiële API:** niet gevonden. Onofficiële wrapper (Node.js) met mandje en recepten bestaat, landen NL/DE/FR,
  niet BE → **bestaat, niet toegestaan**. Bron: [picnic-api (GitHub)](https://github.com/MRVDH/picnic-api/).

## 3. Open gegevensbronnen (geen winkel, wel bruikbaar)
### 3.1 Open Food Facts (productinformatie)
- Open databank met producten per **streepjescode**: naam, merk, hoeveelheid, ingrediënten, **allergenen**,
  Nutri-Score, foto's. Licentie **ODbL** (databank) en Database Contents License (inhoud); foto's CC-BY-SA.
  Voorwaarden: **bronvermelding** en **gelijk delen** (wie de databank combineert met andere gegevens, moet het
  resultaat ook open delen). Bron: [Open Food Facts — licentie](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/),
  [support: voorwaarden API](https://support.openfoodfacts.org/help/en-gb/12-api-data-reuse/94-are-there-conditions-to-use-the-api),
  [API-documentatie](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/).
- **Geen prijzen.** Allergeneninformatie is door vrijwilligers ingegeven: **nooit** als enige veiligheidsbron
  gebruiken (Foodlo's eigen regels in `src/lib/veiligheid.ts` blijven de baas; Open Food Facts alleen als
  extra waarschuwing "volgens Open Food Facts kan dit … bevatten").
- **Te controleren vóór bouwen (net niet bereikbaar vanuit deze sessie):** limieten per minuut, verplichte
  User-Agent, of een lokale kopie (dump) beter is dan live opvragen; wat "gelijk delen" betekent als Foodlo de
  gegevens naast eigen data bewaart (vraag voor de jurist).

### 3.2 Open Prices (prijzen door gebruikers gemeld)
- Project van Open Food Facts: door gebruikers (en sommige winkels) ingegeven prijzen met **datum, plaats en
  bewijs (foto kasticket/schap)**. Licentie ODbL, bewijsfoto's CC-BY-SA.
  Bron: [Open Prices (data.gouv.fr)](https://data.gouv.fr/en/datasets/open-prices), [Open Prices (GitHub)](https://github.com/openfoodfacts/open-prices),
  [wiki](https://wiki.openfoodfacts.org/Project:Open-Prices).
- **Bruikbaar als:** "oudere prijs, door gebruikers gemeld op <datum> in <winkel>" — past exact in de prijslabels
  van MASTER-M9 ("oudere prijs"). **Nooit** als actuele prijs. Dekking in België: **onbekend**, eerst meten.

### 3.3 GS1 (productidentiteit)
- **Verified by GS1**: productidentiteit per GTIN (merk, naam, beeld). Gratis opzoeken beperkt (±30 per dag);
  **API-toegang voor GS1-leden/partners**. My Product Manager (GS1 Belgilux) is het datanetwerk dat Colruyt en
  andere winkels gebruiken. Bron: [GS1 Belu — Verified by GS1](https://gs1belu.org/en/verified-gs1-gs1-search-engine),
  [GS1 — Verified by GS1](https://gs1.org/verified-by-gs1), [gebruiksvoorwaarden](https://gs1.org/docs/verified-by-gs1/public-verified-by-gs1-tou.pdf).
- **Geen prijzen of voorraad.** Interessant later, voor een betrouwbare productkoppeling (zelfde GTIN als de winkel).
  Lidmaatschap = geld uitgeven → **toestemming eigenaar**.

## 4. Wat Foodlo kan bouwen ZONDER akkoord van een winkel
Alles hieronder werkt zonder scraping, zonder inloggen bij een winkel en zonder nepprijzen.
| # | Functie | Hoe | Prijslabel |
|---|---|---|---|
| Z1 | **Lijst exporteren/delen** | Tekst, afdrukken, delen-menu (Web Share), CSV (`csv-download.ts` bestaat al) | — |
| Z2 | **"Open de webwinkel"** | Gewone link naar de startpagina (of geverifieerde zoekpagina) van de gekozen winkel, met de lijst gekopieerd naar het klembord ("plak of zoek per product"). Geen productkoppeling, geen mandje. Duidelijk: "Je bestelt bij de winkel zelf." | — |
| Z3 | **Per product zoeken in de winkel** | Alleen als de zoek-URL van de winkel publiek en stabiel is (eerst per winkel controleren en vastleggen met datum); anders Z2 | — |
| Z4 | **Voorkeurswinkel(s) op het account** | Hergebruik voorstel 0001 (`stores`), afdelingsvolgorde gedeeld in het gezin | — |
| Z5 | **Eigen prijzen** | De gebruiker typt een prijs (of scant het kasticket later), met datum en winkel → "jouw prijs van <datum>" | "eigen prijs, <datum>" |
| Z6 | **Richtprijzen** | Bestaande tabel `budget.ts`, altijd gelabeld | "richtprijs (schatting)" |
| Z7 | **Productinfo en allergenen** | Open Food Facts via streepjescode (scanner bestaat al voor klantenkaarten); alleen extra waarschuwing, nooit de enige check | — |
| Z8 | **Gemelde prijzen** | Open Prices, alleen met datum en plaats | "oudere prijs, gemeld op <datum>" |
| Z9 | **Vergelijken (eerlijk)** | Vergelijking tussen winkels **alleen** met eigen of gemelde prijzen, met per winkel "n van m producten met prijs" en "ontbreekt" | per regel |
| Z10 | **Testprovider** | Bestaat (`TestSupermarktProvider`), overal "TEST" | "testgegevens" |

## 5. Wat wacht op een akkoord (G — geblokkeerd)
| Wat | Met wie | Nodig |
|---|---|---|
| Actuele winkelprijzen en voorraad | Colruyt Group, Ahold Delhaize (Delhaize/AH), Carrefour, Jumbo | Partnercontract; servergebonden sleutel; prijsweergaveregels van de winkel |
| Mandje vullen + officiële checkout bij de winkel | idem | Partner-API of officiële "recept/lijst naar mandje"-link |
| Affiliate (commissie) | AH, Jumbo (onzeker) | Bevestigen via officieel netwerk; jurist (transparantie, "gesponsord"-labels, consumentenrecht); **toestemming eigenaar** (juridisch bindend) |
| GS1-lidmaatschap/API | GS1 Belgilux | Kost geld → **toestemming eigenaar** |
| Tussenpersoon "shoppable recipes" | Whisk/Samsung Food, SideChef e.a. | Geen BE-dekking gevonden; marktverkenning |

**Voorstel voor de eigenaar:** begin met Z1–Z6 (geen externe afhankelijkheid), meet daarna of gebruikers het
mandje echt willen, en spreek dan pas één winkel aan (Collect&Go of Delhaize: het grootste online bereik in
Vlaanderen) met een concreet voorstel. De interface `SupermarktProvider` (`src/lib/supermarkt/provider.ts`) is
daar al op voorbereid; een echte partner draait **server-side** met de sleutel op de server.

## 6. Bronnenlijst (geraadpleegd 8 december 2026)
- https://www.colruytgroup.com/en/suppliers
- https://www.retaildetail.eu/news/food/colruyt-group-wants-to-receive-product-data-exclusively-via-gs1-platform/
- https://www.colruytgroup.com/en/our-brands/consumer-brands/collect-go
- https://press.colruytgroup.com/collectgo-combines-colruyt-and-bio-planet-in-a-single-online-shop.json
- https://www.retaildetail.eu/news/food/colruyt-expands-home-delivery-further/
- https://apify.com/studio-amba/colruyt-scraper/api (scraper — niet toegestaan, alleen vermeld)
- https://www.seeburger.com/info/edi-trading-partners/delhaize-edi/
- https://www.retaildetail.eu/news/food/e-commerce-is-gaining-momentum-at-delhaize/
- https://www.aholddelhaize.com/news/delhaize-and-bol-com-start-collaboration-in-belgium/
- https://e-tailize.com/help/marketplaces/sell-on-carrefour/
- https://www.businesswire.com/news/home/20200915005870/en/Carrefour-Group-Partners-Food-X-Technologies-Enhance-e-commerce
- https://github.com/rkalis/AppiePy (onofficieel — niet toegestaan)
- https://www.npmjs.com/package/albert-heijn-wrapper (onofficieel — niet toegestaan)
- https://www.affilitizer.com/programs/ah.nl ; https://shopper.com/partnerships/ah-nl-affiliate-program
- https://www.ah.be/klantenservice/thuisleveren/thuislevering
- https://www.retaildetail.be/nl/news/food/albert-heijn-expands-home-deliveries-belgium/
- https://www.vrt.be/vrtnws/nl/2026/10/18/albert-heijn-bestellingen/
- https://brainstation.io/magazine/kroger-partners-with-whisk-for-online-recipe-ordering
- https://adverteren.jumbo.com/wp-content/uploads/2024/10/JRM_brochure_2025.pdf
- https://ecommercenews.eu/?p=6492 ; https://www.retaildetail.eu/en/news/food/aldi-takes-cautious-online-steps
- https://www.retaildetail.be/nl/news/food/un-premier-magasin-okay-avec-point-de-collecte-collectgo-ouvre-ses-portes-a-heusden
- https://github.com/MRVDH/picnic-api/ (onofficieel — niet toegestaan)
- https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/
- https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/
- https://support.openfoodfacts.org/help/en-gb/12-api-data-reuse/94-are-there-conditions-to-use-the-api
- https://data.gouv.fr/en/datasets/open-prices ; https://github.com/openfoodfacts/open-prices ; https://wiki.openfoodfacts.org/Project:Open-Prices
- https://gs1belu.org/en/verified-gs1-gs1-search-engine ; https://gs1.org/verified-by-gs1 ; https://gs1.org/docs/verified-by-gs1/public-verified-by-gs1-tou.pdf
- https://company.instacart.com/business/developers ; https://docs.instacart.com/developer_platform_api
- https://business.sidechef.com/press-releases/sidechef-adds-amazon-fresh-delivery-for-the-uk-germany

**Opnieuw controleren vóór bouwen:** elke "onzeker"-regel, de exacte Open Food Facts-limieten, en per winkel of een
zoeklink publiek en stabiel is. Prijzen, levervoorwaarden en programma's veranderen; dit overzicht veroudert.

## 7. Actualisatie M10-A (10 december 2026)
**Methode:** opnieuw alleen openbare bronnen via een zoekmachine (samenvattingen van de zoekresultaten; officiële
pagina's niet allemaal zelf geopend). Geen account, geen sleutel, geen contact met een winkel. Waar niets nieuws
gevonden werd, blijft §1–§5 gelden. **"Onbekend"** = niet gevonden in openbare bronnen, niet "bestaat niet".

### 7.1 Per winkel — stand 10 december 2026
Kolommen: officiële API · partnerprogramma · productdata · prijzen · promoties · voorraad · vestigingen ·
levering/afhalen · mandje · checkout · bevestiging naar derden.

| Winkel | API | Partner­programma | Product­data | Prijzen | Promo's | Voorraad | Vestigingen | Levering / afhalen | Mandje van buitenaf | Checkout | Bevestiging | Wat nieuw is (bron, datum) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Colruyt / Collect&Go | Geen publieke | Onbekend (geen gevonden) | Alleen leverancier → Colruyt via GS1 My Product Manager | Niet voor derden | Niet voor derden | Onbekend | Publiek op de website (geen API gevonden) | Ja: 250+ afhaalpunten (feb. 2026), thuislevering +78 gemeenten (apr. 2026), lockers, onbemand voertuig Leuven (mrt. 2026) | Nee | Alleen eigen webwinkel/app | Nee | RetailDetail 2026-berichten (Collect&Go Wallonië, levering, robots okt. 2026); commerciële scrapers bestaan → **niet toegestaan** |
| Delhaize (BE) | Geen publieke | Onbekend | EDI voor leveranciers (B2B) | Niet voor derden | SuperPlus-kaart (eigen app) | Onbekend | Publiek op de website | Ja: afhalen (Collect-punten), levering | Nee | Eigen webwinkel | Nee | Online bestellen lag in okt. 2026 tijdelijk stil, sinds 17 okt. 2026 via een alternatief systeem hersteld (tech-insider.org); Click2Cart (SmartCommerce) bij Ahold Delhaize **USA** (apr. 2026) — **niet** voor België bevestigd |
| Carrefour BE | Geen publieke voor klantmandjes; marketplace (Mirakl) voor verkopers | Onbekend | Onbekend | Niet voor derden | Onbekend | Onbekend | Publiek | Ja: eigen levering, plus Uber Eats/Deliveroo (oudere bronnen) | Nee | Eigen webwinkel | Nee | Zondagsopening alle winkels (RTBF, jan. 2026); niets nieuws over API |
| Albert Heijn (BE/NL) | Geen publieke (onofficiële app-API's: **niet toegestaan**) | Affiliate: **onzeker** (alleen tussenpersonen) | Onbekend | Niet voor derden | Bonus (eigen app) | Onbekend | Publiek ("winkel zoeken") | Ja: ophalen, bezorgen | **Onzeker**: op ah.nl bestaat een URL-vorm `mijnlijst/add-multiple?p=<product>:<aantal>` (zichtbaar in zoekresultaten). Niet gedocumenteerd voor derden, productnummers zijn AH-intern → **niet bouwen** zonder schriftelijke bevestiging van AH | Eigen webwinkel | Nee | Bestellingen in okt. 2026 ±7 dagen plat na een cyberincident (VRT, tech-insider.org) |
| Jumbo | Geen publieke; Retail Media (adverteren) | Onbekend | EDI voor leveranciers | Niet voor derden | Eigen app | Onbekend | ±40 winkels in BE | BE-klanten bestellen via de **Nederlandse** webshop (aanbod/prijzen kunnen afwijken); Belgische webshop aangekondigd, datum onbekend | Nee | Eigen webwinkel (NL) | Nee | RetailDetail BE (datum artikel onbekend) |
| Lidl (BE) | Geen | Onbekend | Onbekend | Niet voor derden | Lidl Plus (eigen app) | Onbekend | Publiek | **Geen online boodschappen gevonden** (alleen non-food webshop, zelfscannen met de app) | Nee | — | — | Zelfscan-app in BE (RetailDetail) |
| Aldi (BE) | Geen | Onbekend | Onbekend | Niet voor derden | Folder | Onbekend | Publiek; 3 nieuwe winkels op ex-Cora-sites (zomer 2026) | **Geen online boodschappen gevonden** | Nee | — | — | RetailDetail 2026 |
| Picnic | Geen officiële (onofficiële wrapper: **niet toegestaan**) | Onbekend | — | — | — | — | — | NL/DE/FR; **geen Belgische lancering gevonden** (alleen uitbreiding tot Roosendaal/Bergen op Zoom) | Nee | — | — | RetailDetail |
| Spar / Okay / Intermarché / Cora | Niets gevonden | Onbekend | — | — | — | — | — | Okay: soms Collect&Go-afhaalpunt; Cora: winkels gesloten/overgenomen (Aldi op 3 sites) | Nee | — | — | — |
| Open Prices (OFF) | **Ja**, open API (`prices.openfoodfacts.org/api/docs`, testomgeving `prices.openfoodfacts.net`) | — | — | Door gebruikers gemeld, met datum/plaats/bewijs | — | — | — | — | — | — | — | Dekking BE **dun en onbekend** (een externe site toont Belgische prijzen uit één bron, jan. 2026); ODbL 1.0, bewijsfoto's CC-BY-SA 4.0 |

### 7.2 Wat dit verandert voor Foodlo
- **Niets aan de conclusie:** nog steeds geen enkele BE-winkel met een openbare manier om van buitenaf een mandje te
  vullen, prijzen op te halen of een bestelling te bevestigen. Echte koppeling = partnercontract (**extern
  geblokkeerd**). `adapters/winkels.ts` blijft een uitgeschakeld skelet.
- **Betrouwbaarheid is een productrisico:** zowel AH als Delhaize lagen in oktober 2026 dagen plat. De overdracht
  (kopiëren/delen/afdrukken/link) moet dus altijd blijven werken zonder de winkel; een toekomstige koppeling moet
  een "winkel niet bereikbaar"-pad hebben (scenario-10 dekt dat al met de testwinkel).
- **Jumbo BE:** een link "Open de webwinkel" voor Jumbo leidt naar de Nederlandse webshop; de app moet dat zeggen
  ("prijzen en aanbod kunnen afwijken van je Belgische winkel") — te controleren in `supermarkt/winkels.ts` (M10-C).
- **Lidl/Aldi:** alleen lijst en volgorde in de winkel; geen "Open de webwinkel"-knop voor boodschappen.
- **Open Prices:** eerst de Belgische dekking meten (één leesopdracht op de testomgeving, na akkoord eigenaar);
  pas bouwen als er genoeg recente BE-prijzen zijn.

### 7.3 Bronnen (geraadpleegd 10 december 2026)
- https://www.colruytgroup.com/en/suppliers ; https://www.retaildetail.eu/news/food/colruyt-group-wants-to-receive-product-data-exclusively-via-gs1-platform/
- https://www.retaildetail.eu/news/food/collectgo-expands-delivery-service-in-wallonia/ ; https://www.retaildetail.eu/news/food/colruyt-group-expands-home-delivery-in-belgium/ ; https://www.retaildetail.eu/news/food/colruyt-is-rolling-out-a-driverless-delivery-vehicle-in-leuven/ ; https://www.retaildetail.eu/news/food/in-focus-robots-boost-e-commerce-capacity-at-colruyt-group/
- https://tech-insider.org/nl/delhaize-weer-online-albert-heijn-7-dagen-plat-2026/ ; https://www.retaildetail.eu/en/news/food/delhaizes-e-commerce-push-features-bolcom-and-franchisers ; https://www.retail-insight-network.com/newsletters/ahold-delhaize-usa-smartcommerce-click2cart ; https://edicomgroup.com/nl/connectors/delhaize
- https://www.rtbf.be/mot-cle/carrefour ; https://www.lsa-conso.fr/e-commerce-le-groupe-carrefour-signe-un-nouveau-partenariat-tech-avec-food-x-technologie,358193
- https://www.ah.nl/mijnlijst/add-multiple?p=437260:1 (alleen als bewijs dat de URL-vorm bestaat; niet gedocumenteerd) ; https://www.ah.nl/mediaservices
- https://www.retaildetail.be/nl/?p=38630 (Jumbo BE online via NL-webshop) ; https://edicomgroup.com/nl/connectors/jumbo
- https://www.retaildetail.eu/en/news/food/picnic-approaching-antwerp ; https://www.retaildetail.eu/en/news/food/picnic-closing-belgium-expansion-zeeland-and-pas-de-calais
- https://openfoodfacts.github.io/open-prices/guides/API/ ; https://data.gouv.fr/en/datasets/open-prices ; https://openvan.camp/en/tools/vanbasket/belgium (secundair) ; https://nlnet.nl/project/OpenPrices/

## 8. Stand in de app na M10-C (10 december 2026)
Geen nieuw winkelonderzoek in M10-C (geen scraping, geen accounts): §7 blijft de bron voor wat elke winkel aanbiedt.
Hieronder wat **Foodlo** per winkel doet, en wat wacht.

### 8.1 Status per winkel in Foodlo
| Winkel | Wat werkt nu in Foodlo | Wacht op |
|---|---|---|
| Colruyt / Collect&Go | Lijst kopiëren/delen/afdrukken, webwinkel openen (nieuw tabblad), eigen prijzen, vergelijken, budgetmenu per winkel | Officiële partner (productdata, prijzen, mandje, checkout) — G |
| Delhaize | Idem | Idem — G |
| Carrefour | Idem | Idem — G |
| Albert Heijn | Idem | Idem — G (geen onofficiële app-API's) |
| Jumbo | Idem, **met waarschuwing**: jumbo.com is de Nederlandse webshop (prijzen/aanbod/levering kunnen anders zijn) | Idem — G |
| Lidl, Aldi | Eigen prijzen en vergelijken; geen webwinkel-link (geen online boodschappen gevonden) | — |
| Testwinkel (verzonnen) | Volledige mandjeflow in testmodus, overal "Testprijs (verzonnen)" en kenmerk `TEST-…` | Blijft test |

### 8.2 Mandjeflow (masterplan DEEL 4F) stap voor stap
| Stap | Stand | Waar | Bewijs |
|---|---|---|---|
| 1 weekmenu | Werkt | planner | scenario-01 |
| 2 lijst | Werkt (automatisch) | `kringloop-db.ts` | scenario-01, kringloop-m9.spec |
| 3 dubbels samenvoegen | Werkt | `ingredient/behoefte.ts` | behoefte-tests, kringloop-m9.spec |
| 4 voorraad aftrekken | Werkt (als je je voorraad bijhoudt) | `behoefte.ts`, `voorraad-match.ts` | scenario-07 |
| 5 winkel kiezen | Werkt | `/mandje`, `LijstOverdragen.tsx` | scenario-03, scenario-12 |
| 6 producten matchen | Testmodus (verzonnen assortiment) | `matching.ts` | matching.test, matching-m10.test |
| 7 alternatieven kiezen | Testmodus; logica `alternatievenVoor` klaar | `matching.ts` | matching-m10.test |
| 8 verpakkingen/aantallen | Testmodus; `kiesVerpakking`, overschot in pakmaat (BUG-268) | `matching.ts`, `mandje.ts` | matching-m10.test |
| 9 prijzen controleren | Elke prijs met label (test/richt/eigen/oud) | `herkomst.ts`, `PrijsLabel.tsx` | scenario-03 |
| 10 totaal | Testtotaal, gelabeld | `mandje.tsx` | scenario-03 |
| 11 mandje controleren | Werkt (testmandje) | `mandje.tsx` | scenario-03 |
| 12 overdragen via officiële integratie | **G** — geen enkele winkel biedt dit; nu: kopiëren/delen/afdrukken/webwinkel openen | `LijstOverdragen.tsx` | scenario-03, scenario-12 |
| 13 officiële checkout openen | **G** — alleen de startpagina van de webwinkel | `winkels.ts` | scenario-03 |
| 14 gebruiker bevestigt zelf | Altijd bij de winkel zelf; Foodlo bestelt en betaalt nooit | — | scenario-03/10 ("nooit besteld") |
| 15 "bevestigd" pas na echte bevestiging | Onmogelijk in deze build: `BEVESTIGING_MOGELIJK = false` | `bestelstatus.ts` | bestelstatus.test, scenario-12 |

### 8.3 Providerarchitectuur
- `SupermarktProvider` (lokaal + test) via `kiesSupermarkt()`; adapters via `adapters/contract.ts`.
- `haalJson` heeft een time-out (8 s standaard), volgt 429 + Retry-After, geeft hooguit 50 producten door en logt
  alleen `{adapter, uitkomst, status, ms}`: geen zoekterm, geen gebruikers-id, geen persoonsgegevens.
- Bewijs: `adapters/contract-server.test.ts` tegen een echte lokale HTTP-server (nagebootste partner). Dat bewijst
  het contract, **niet** dat een echte winkel zo antwoordt.
- Catalogusmodel: `supermarkt/catalogus-model.ts` (zie FUNCTIEMATRIX 4A).

### 8.4 Botsing voorstel 0001 en 0029 op `stores` — OPGELOST in M10-E (alleen voorstel, niet uitgevoerd)
Vroeger maakten 0001 en 0029 allebei `public.stores` aan. In volgorde uitgevoerd gaf dat een mengvorm (gezin weg =
winkels weg via 0001, twee updated_at-triggers) en `0029.down` liep vast op de verwijzingen van 0001.
Nu: **0029 is de enige eigenaar van `stores`**; 0001 bevat alleen sjablonen, productvoorkeuren en extra velden op een
boodschap; het nieuwe voorstel **0036_boodschappen_winkelkoppeling** legt na 0029 de `store_id`-verwijzingen en
`kleur`/`loyalty_store_slug`. 0001.down wist `stores` niet meer. Bewijs: `tests/rls/migratie-repetitie.mjs --bundel
volledige-reeks` (0001 … 0036 heen, terug, opnieuw heen op PGlite; exit 0). Volgorde en risico's:
`docs/foodloapp-v2/migratie-voorstel/VOLGORDE.md`.
