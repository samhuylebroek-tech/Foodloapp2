# Foodlo Capture — stand per bron (M4, 2026-12-02)

Eerlijk gelabeld: **Werkt zonder AI** (op het toestel of op de server, 0 credits) · **Werkt met AI**
(slimme hulp, kost credits; in de demo een gelabelde testmodus) · **Technisch klaar, wacht op X**.
Alles getest tegen de nep-databank en lokale testpagina's (`tests/e2e/fixtures/import`, geserveerd als
`*.foodlo.test`). Geen echte sites, geen echte AI.

## De 8 vragen

1. Starten eenvoudig? · 2. Herkend? · 3. Ingrediënten, hoeveelheden en stappen correct? ·
4. Ontbrekende velden duidelijk? · 5. Bron bewaard? · 6. Controleren en aanpassen vóór bewaren? ·
7. Correct opgeslagen? · 8. Meteen bruikbaar (Plan in / Zet op lijst / Kook nu)?

✓ = werkt en getest · ◐ = gedeeltelijk (zie opmerking) · — = niet van toepassing · ✗ = nee

| Bron | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | Status | Test |
|---|---|---|---|---|---|---|---|---|---|---|
| Website met JSON-LD | ✓ | ✓ | ✓ | ✓ | ✓ url | ✓ | ✓ | ✓ | **Werkt zonder AI**; echte sites: wacht op staging (A-012) | links.test, capture-bronnen E2E 8 |
| Website met microdata (nieuw) | ✓ | ✓ | ✓ | ✓ | ✓ url | ✓ | ✓ | ✓ | **Werkt zonder AI**; echte sites: wacht op staging | links.test, E2E 8 |
| Website zonder structuur | ✓ | ✓ | ◐ paginatekst door de tekstparser; met AI beter | ✓ | ✓ url | ✓ | ✓ | ✓ | Met AI (productie) of **zonder AI als terugval** (nieuw) | links.test, E2E 8 |
| Pagina zonder recept / 404 / afgeschermd | ✓ | — | — | ✓ uitleg + alternatieven | ✓ link blijft | — | niets bewaard | — | Werkt (foutpaden) | links.test, E2E 9 |
| Instagram-bericht (bijschrift) | ✓ | ✓ | ◐ zo goed als het bijschrift | ✓ | ✓ url | ✓ | ✓ | ✓ | Met AI, of **zonder AI uit het bijschrift** (nieuw); echte Instagram: wacht op staging | links.test, E2E 9 |
| TikTok / Reels / Shorts zonder recept in het bijschrift | ✓ | ✓ | — (geen transcript) | ✓ "vul aan" | ✓ url + bijschrift | ✓ | ✓ | ◐ na aanvullen | **Link + bijschrift bewaren, zelf aanvullen** (nieuw). Transcript van video: toekomst | links.test, E2E 9 |
| Video-link (YouTube, TikTok …) met beschrijving | ✓ | ✓ | ◐ uit beschrijving | ✓ | ✓ url + maker | ✓ | ✓ | ✓ | Werkt zonder AI (fase 2) | recepten-bronnen.spec |
| Facebook / Pinterest | ✓ | ✓ | ◐ | ✓ | ✓ | ✓ | ✓ | ✓ | Zelfde pijplijn als Instagram; echte pagina's: wacht op staging | (geen eigen fixture) |
| Tekst plakken / berichten / mail | ✓ | ✓ | ✓ | ✓ | ◐ link als die in de tekst staat | ✓ | ✓ | ✓ | Met AI, anders **zonder AI** | recept-tekst.test, receptinvoer.spec |
| Inspreken (dicteren, nl-BE) (nieuw) | ✓ | ✓ | ✓ zoals gezegd ("nieuwe regel") | ✓ | ✓ "gedicteerd" | ✓ | ✓ | ✓ | **Werkt zonder AI** (Web Speech API; Chrome stuurt de stem naar Google). Geen spraak in de browser → uitleg, geen knop | spraak.test, E2E 6–7 |
| Eén foto / screenshot / kookboek / handgeschreven | ✓ | ✓ | ◐ | ✓ | ◐ ("gelezen van je foto") | ✓ | ✓ | ✓ | **Werkt met AI**; demo: testmodus; op het toestel: zie hieronder | receptinvoer, verbeteringen-v2 |
| Meerdere foto's (nieuw, tot 4) | ✓ | ✓ | ◐ | ✓ | ✓ "N foto's" | ✓ volgorde + weghalen | ✓ | ✓ | **Werkt met AI** (één oproep, één keer de kost van "foto lezen"); demo: testmodus | foto.test, E2E 4 |
| Foto's lezen op het toestel (TextDetector) (nieuw) | ✓ | ◐ alleen als de browser het kan | ◐ | ✓ | ✓ "op je toestel" | ✓ | ✓ | ✓ | **Werkt zonder AI** waar `TextDetector` bestaat (o.a. Chrome op Android/macOS met vlag); elders eerlijke melding | foto.test, E2E 5 (nagebootst) |
| PDF met tekstlaag (nieuw) | ✓ | ✓ | ✓ | ✓ | ✓ bestandsnaam | ✓ | ✓ | ✓ | **Werkt zonder AI** (op het toestel; FlateDecode, ToUnicode, objectstromen) | bestanden.test, E2E 1 |
| Gescande PDF (nieuw) | ✓ | ✓ herkend als scan | — | ✓ eerlijke melding | — | — | — | — | Doorgestuurd naar "Foto van recept" (AI). PDF als beeld renderen: toekomst | bestanden.test, E2E 3 |
| Word .docx (nieuw) | ✓ | ✓ | ✓ | ✓ | ✓ bestandsnaam | ✓ | ✓ | ✓ | **Werkt zonder AI** | bestanden.test, E2E 2 |
| Oud Word .doc | ✓ | ✓ herkend | — | ✓ "sla op als .docx of PDF" | — | — | — | — | Eerlijke melding | bestanden.test, E2E 2 |
| Handmatig (alles of stap voor stap) | ✓ | — | ✓ | ✓ | — | ✓ | ✓ | ✓ | Werkt | recept-stappen.spec |
| Deelmenu (share target) (nieuw: ook bestanden) | ✓ | ✓ | zoals de bron | ✓ | ✓ | ✓ | ✓ | ✓ | **Technisch klaar**; POST/GET nagebootst in E2E. Op een echt toestel: wacht op een geïnstalleerde PWA (A-016). Gedeelde foto: opnieuw kiezen (zie onder) | delen.test, E2E 10 |

**Overal** (alle bronnen hierboven): niets wordt bewaard vóór het nakijkscherm; ontbrekende of onzekere velden
staan in "Kijk dit zeker na"; dubbel-herkenning (naam, ingrediënten, zelfde link); allergie- en dieetcontrole
voor jou en wie meeëet; na bewaren eenmalig **Plan in / Zet op lijst / Kook nu** (E2E 1: PDF → bewaren → plannen
→ lijst).

## Kookstand met je stem (A-025)
"Bedien met je stem" in de kookstand: volgende, vorige, herhaal (voorlezen), "timer 10 minuten", "stop met
luisteren". Pas na een tik én een eenmalige toestemming (met de uitleg dat Chrome via Google omzet). De stap wordt
voorgelezen (speechSynthesis, gratis) zolang de stem aan staat. Tests: spraak.test (21 tests), capture-bronnen E2E 11.

## Wat in de cloud-demo niet kan (eerlijk)
- **Echte websites en sociale media** (A-012): de demo heeft geen extern netwerk. De pijplijn is getest met
  zelfgeschreven pagina's die echte opmaak nabootsen. Echte sites testen: zie de lijst van 20 links per bron in
  `CONFIGURATIE-HANDLEIDING.md` (staging).
- **Echte AI** (foto's, pagina's zonder structuur): alleen testmodus. Staging-sleutel ontbreekt (A-034).
- **TextDetector** zit niet in de headless Chrome van de tests: nagebootst. Op toestellen verschilt het per browser.
- **Spraak**: nagebootst (geen microfoon in de cloud). Echte herkenning nl-BE nog te testen op toestellen.
- **Gedeelde foto via het deelmenu**: de server kan een foto zonder opslag niet aan het scherm doorgeven; de
  gebruiker kiest ze opnieuw (eerlijke melding). Oplossing later: service worker bewaart het bestand even
  (Cache API) en het scherm haalt het op.

## Native (Capacitor) — wat nodig is
- **Android**: intent-filter `ACTION_SEND`/`SEND_MULTIPLE` (text/plain, image/*, application/pdf,
  .docx-mimetype) in `AndroidManifest.xml`, en een plugin die het gedeelde item doorgeeft (bv. een kleine eigen
  plugin of `@capgo/capacitor-share-target` — **nieuw pakket, apart akkoord nodig**). Daarna dezelfde route:
  `/api/delen` of rechtstreeks `doelVoorGedeeld()`.
- **iOS**: een Share Extension (apart Xcode-target) + App Group om het bestand door te geven; App Store-review.
- **Spraak**: in een webview werkt Web Speech niet overal (iOS WKWebView: nee). Native: `SFSpeechRecognizer`
  (iOS) / `SpeechRecognizer` (Android) via een plugin; microfoon-toestemming in Info.plist / manifest.
- **Tekst op het toestel (OCR)**: Apple Vision / Google ML Kit via een plugin is gratis en offline; beter dan
  TextDetector in de browser.
