# Configuratiehandleiding

Namen van instellingen, nooit waarden. Waarden staan alleen in de geheime instellingen van de omgeving
(Lovable/hosting), nooit in code, `.env.example` of chat.

**Stand 2 dec 2026 (M5):** er is in deze omgeving **geen enkele externe dienst echt getest**. Alles hieronder is
technisch voorbereid en in de demo getest met testadapters of nabootsingen. Productie valt buiten scope.
Sam regelt een staging-Supabase en een AI-sleutel met kostenlimiet; tot dan blijft alles in testmodus.

## Overzicht
| Onderdeel | Namen (geheim = vet) | Stand | Kost (schatting) |
|---|---|---|---|
| Staging-Supabase | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, **`SUPABASE_SERVICE_ROLE_KEY`**, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID` | wacht op Sam | gratis plan volstaat voor staging; Pro ± $25/maand als back-ups (PITR) nodig zijn |
| Auth (e-mail, Google/Apple via Lovable) | in Supabase › Authentication; app-URL `VITE_FOODLO_APP_URL` | technisch klaar | gratis tot 50 000 actieve gebruikers (Supabase) |
| Opslag (foto's) | buckets `recipe-photos` (aangemaakt door `--opbouwen`), `community-fotos` (0021) | technisch klaar | ± $0,021/GB/maand boven 1 GB (Supabase) |
| AI (Vraag Foodlo, foto/link lezen) | **`FOODLO_AI_STAGING_KEY`**, `FOODLO_AI_STAGING_URL`, `FOODLO_AI_STAGING_MODEL`, … (sectie hieronder); **`LOVABLE_API_KEY`** (bestaande import) | technisch klaar, wacht op sleutel | dagbudget, standaard € 2/dag |
| Weer | geen (Open-Meteo, geen sleutel) | testadapter; echte bron niet beslist | gratis niet-commercieel; commercieel abonnement nodig |
| Winkels / mandje | geen (testadapter `TEST-…`) | testmodus | — |
| Betaalprovider | geen; schakelaar `BETAALPROVIDER_GEKOPPELD` in code (false) | testmodus, provider niet gekozen | per transactie (zie BETAALPROVIDER-EISEN.md) |
| Web push | `VAPID_PUBLIC_KEY`, **`VAPID_PRIVATE_KEY`**, `VAPID_SUBJECT` | technisch klaar, geen echte verzending getest | gratis (pushdienst van de browser) |
| E-mail | **`RESEND_API_KEY`** (of **`LOVABLE_API_KEY`**), `MAIL_AFZENDER` | technisch klaar | Resend gratis tot 3 000 mails/maand |
| Capacitor (Android/iOS) | `capacitor.config.ts` (`appId` com.foodloapp.app) | skelet, niet op toestel getest | Apple Developer € 99/jaar, Google Play $25 eenmalig |

## Live testversie (M8, 8 dec 2026)
Stap-voor-stapgids voor Sam: **`LIVE-TESTVERSIE.md`** (Supabase-account en -project, token via beveiligd
formulier, Cloudflare Workers, testchecklist). Databank opbouwen: `MIGRATIE-RUNBOOK.md` §1c (`--opbouwen`).

## Cloudflare Workers (hosting van de testversie)
De build gebruikt nitro-preset `cloudflare-module` (via `@lovable.dev/vite-tanstack-config`; niets aan gewijzigd).
`npm run build` maakt `.output/server/wrangler.json` (Worker `index.mjs`, assets `../public`, `nodejs_compat`) en
`.wrangler/deploy/config.json` (doorverwijzing, zodat `wrangler deploy` ook vanuit de hoofdmap werkt).

| Instelling | Waarde (gecontroleerd met `--dry-run`) |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler@4.166.0 deploy --name foodlo-staging --keep-vars` |
| Production branch | `v2/dev` (nooit `main`) |

- `--name`: de naam die nitro zelf kiest, hangt af van de git-remote (`samhuylebroek-tech-foodloapp2`); de naam
  van de Worker in Cloudflare moet overeenkomen, dus vast gezet.
- `--keep-vars`: zonder deze vlag wist elke deploy de tekstvariabelen die in het Cloudflare-scherm staan.
- **Build-variabelen** (komen in de app, nooit geheim): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
  `VITE_SUPABASE_PROJECT_ID`, `VITE_FOODLO_APP_URL` (testadres), optioneel `VITE_FOODLO_MARKETING_URL`,
  `VITE_APP_VERSION`; `NODE_VERSION=22`.
- **Worker-variabelen** (server): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (tekst), **`SUPABASE_SERVICE_ROLE_KEY`**
  (Secret; de nieuwe `sb_secret_…`-sleutels werken, de client stuurt ze als `apikey`). Optioneel: AI-staging,
  e-mail en VAPID zoals hieronder. Geen `LOVABLE_API_KEY`.

**Gemeten (8 dec 2026, wrangler 4.166.0, geen account):** `deploy --dry-run` exit 0, vanuit `.output` en vanuit de
hoofdmap (met `--name foodlo-staging --keep-vars`). Server-bundel 414 modules, **8 564 KiB, 1 915 KiB gzip** —
onder de 3 MB (gecomprimeerd) van Workers Free, marge ± 1,1 MB. 370 statische bestanden (5,6 MB).
Lokaal in de Cloudflare-runtime (`wrangler dev`, met `--compatibility-date 2026-11-26`): `/`, `/aanmelden`,
`/planner`, `/boodschappen`, `/gerechten`, `/inspiratie`, `/voorraad`, `/privacy`, `/wachtwoord-herstellen` geven
200 met een volledige pagina; onbekende paden 404.

**Aandachtspunten (niet op te lossen zonder account, niets aan de code gewijzigd):**
- `compatibility_date` = de dag van de build (nitro-standaard). De lokale runtime van wrangler 4.166.0 kende die
  datum nog niet; Cloudflare zelf aanvaardt normaal de huidige datum. Weigert de deploy op die datum, voeg
  `--compatibility-date <datum van vorige week>` toe aan het deploycommando. Niet vastgezet in de config, omdat
  dat ook de Lovable-build zou raken.
- Workers Free: 10 ms rekentijd per verzoek. Server-rendering kan daar overheen gaan (*Error 1102*); dan
  Workers Paid ($5/maand). Niet meetbaar zonder account.
- Google/Apple-aanmelden loopt via Lovable en werkt waarschijnlijk niet op een `workers.dev`-adres.

## Staging-Supabase (eerst)
1. Maak een nieuw project "foodlo-staging" in Supabase (regio EU, bv. Frankfurt). Nooit een kopie van productie.
2. Zet de zes Supabase-namen uit het overzicht in de **staging**-omgeving van de hosting (Lovable › Project ›
   Secrets, of de hostingprovider). `SUPABASE_SERVICE_ROLE_KEY` alleen serverzijde, nooit met `VITE_`.
3. Bouw het schema met één commando: `staging-migratie.mjs --opbouwen` (`MIGRATIE-RUNBOOK.md` §1c): alle
   migraties (`supabase/` én `drizzle/`), inspiratietabellen, `0002a`, bucket `recipe-photos`, daarna
   0009 → 0010 → 0027 heen/terug/heen. Eerst de droge run en de PGlite-test.
4. Maak 3 verzonnen testaccounts (A, B in één gezin; C erbuiten). Geen echte klantgegevens.
5. **Testen:** aanmelden op de staging-build; Instellingen toont bij allergieën "Op al je toestellen";
   `select count(*) from auth.users` = 3. Draai `MIGRATIE-RUNBOOK.md` stap 4 en 5.

## Auth
- Supabase › Authentication › URL Configuration: *Site URL* = staging-adres; *Redirect URLs* = staging-adres +
  `/wachtwoord-herstellen` (de app gebruikt `emailRedirectTo` en `redirectTo` op basis van `VITE_FOODLO_APP_URL`).
- E-mailbevestiging aan; wachtwoordregels minstens 8 tekens; "Leaked password protection" aan.
- Google/Apple gaan via `@lovable.dev/cloud-auth-js` (Lovable beheert de OAuth-sleutels). Op staging: alleen
  als Lovable een staging-project ondersteunt; anders e-mail en wachtwoord.
- **Testen:** account maken → bevestigingsmail → aanmelden → wachtwoord vergeten → nieuw wachtwoord → afmelden
  (de offline kopie van je allergieën wordt gewist).

## Opslag (buckets en policies)
| Bucket | Privé | Policies | Komt uit |
|---|---|---|---|
| `recipe-photos` | ja | eigen map (`<user_id>/…`) of gedeeld recept via `has_share` | regels: basis + 0002a; bucket: `scripts/staging/basis/90-opslag-buckets.sql` (alleen nieuwe omgevingen) |
| `community-fotos` | ja | schrijven in eigen map; lezen bij openbaar, goedgekeurd recept | 0021 (geen akkoord) |
- Productie heeft `recipe-photos` al met dezelfde regels (gecontroleerd door de eigenaar, 2026-11-11).
- **Testen:** als A een foto bij een recept zetten; als C de URL van dat bestand opvragen → geweigerd;
  account A verwijderen → bestand weg (`tests/rls/account-verwijderen.mjs` bewijst dit lokaal).

## Weer
- Er is geen sleutel nodig (Open-Meteo), maar commercieel gebruik vraagt een abonnement en een serverproxy per
  gemeente (geen GPS). Beslissing #15/#16 is nog open; tot dan alleen `TestWeerAdapter` ("testgegevens").
- **Testen (na beslissing):** echte adapter achter dezelfde `WeerAdapter`-vorm; een koude dag (≤ 10 °C) geeft
  geen koude salade bovenaan (`weer-seizoen.test.ts`).

## Winkels en winkelmandje
- `src/lib/supermarkt/provider.ts` (`WinkelAanbieder`) heeft alleen een testaanbieder: mandje krijgt een kenmerk
  `TEST-…` en er gaat niets naar een winkel. Een echte winkel vraagt een partnerakkoord en eigen API-gegevens
  (nieuwe adapter, nieuwe geheime namen per winkel).
- **Testen:** lijst › "Naar de winkel" toont "testmodus"; `mandje.test.ts`.

### Winkelkoppelingen (M9-D) — alles staat uit (status G)
- **Wat er is:** skeletten in `src/lib/supermarkt/adapters/` voor Colruyt/Collect&Go, Delhaize, Carrefour,
  Albert Heijn, Jumbo, Open Food Facts en Open Prices. Ze staan **uit**, hebben **geen sleutels** en doen **geen
  netwerkverkeer**: zonder `aan: true` én een meegegeven `haal`-functie gooien ze "De koppeling met … staat uit".
  `adapterAan()` geeft altijd `false`; er is bewust geen schakelaar in de app.
- **Aanzetten vraagt, per koppeling:** akkoord van de eigenaar; voor een winkel een partnercontract en een sleutel
  die **alleen op de server** staat (nieuwe geheime naam per winkel, nooit `VITE_…`); voor Open Food Facts/Open
  Prices: licentie (ODbL, gelijk delen) laten nalezen, limieten en User-Agent nakijken (generieke naam), en de host
  toelaten in de netwerkinstellingen van de server. Daarna pas een serverfunctie die de adapter met een echte
  `haal` aanroept. Contracttests: `src/lib/supermarkt/adapters/adapters.test.ts` (fixtures, zonder netwerk).
- **Allergenen van Open Food Facts** zijn alleen een extra waarschuwing; `src/lib/veiligheid.ts` blijft de enige
  beslissing. **Gemelde prijzen** (Open Prices) tonen altijd "Gemelde prijs van <datum>", nooit als actueel.

### Links naar webwinkels en zoeklinks (M9-D)
- `src/lib/supermarkt/winkels.ts` bevat per keten de startpagina van de webwinkel en (waar bekend) een zoekpagina.
  Het veld `zoekNagekeken` staat overal op `false`: de zoek-URL's zijn **niet** gecontroleerd (geen netwerk in de
  cloudsessie). Nakijken: open per winkel de zoeklink met een gewoon product ("melk") in een browser; klopt hij,
  zet `zoekNagekeken: true` met de datum in een commentaar. Tot dan toont de app "Werkt een zoeklink niet? Zoek
  dan zelf in de webwinkel".
- De app opent een webwinkel altijd in een nieuw tabblad (`rel="noopener noreferrer"`) en zegt "je bestelt zelf
  bij de winkel"; Foodlo stuurt niets door.

### Eigen prijzen en jouw winkels (voorstellen 0029 en 0030)
- Zolang `stores` (0029) en `prijs_waarnemingen` (0030) niet bestaan, bewaart de app voorkeurswinkel, levering,
  minimum, eigen prijzen en "echt uitgegeven" **op het toestel** (localStorage, sleutels `foodlo:mijn-winkels:<id>`,
  `foodlo:eigen-prijzen:<id>`, `foodlo:werkelijk-uitgegeven:<id>`) en zegt dat op het scherm.
- Na uitvoeren (eerst staging, met akkoord): niets in te stellen; `useModuleBeschikbaar` ziet de tabellen en de app
  schakelt over. Eigen prijzen staan nooit publiek (RLS: eigen rijen + actief gezin). Terugdraaien: `.down.sql`.
- Testen: `PGLITE_DIR=<map> node tests/rls/winkels-prijzen.mjs`; E2E `scenario-02/03/04/10`.

## Betaalprovider (alleen testmodus)
- Geen provider gekozen; eisen staan in `BETAALPROVIDER-EISEN.md` (marketplace, KYC, btw, terugbetalen).
  `BETAALPROVIDER_GEKOPPELD = false` in `src/lib/betaalpoort.ts`; pas na gate G5 (juridisch, btw, security).
- Premium en makerabonnementen werken alleen met testfacturen (`modus = 'test'`, CHECK in 0012/0021/0023).
- **Testen (later, testmodus van de provider):** gehoste checkout, webhook met handtekening, terugbetaling,
  opzegging; nooit kaartgegevens in Foodlo.

## Web push (meldingen buiten de app)
- Maak een VAPID-sleutelpaar (bv. `npx web-push generate-vapid-keys` op een eigen toestel, buiten de repo).
  `VAPID_PUBLIC_KEY` en `VAPID_PRIVATE_KEY` in de geheime instellingen; `VAPID_SUBJECT` = `mailto:` van Foodlo.
- De app vraagt pas toestemming na een tik (Instellingen › Meldingen). Zonder sleutels: alleen meldingen in de app.
- **Testen:** op staging in Chrome (Android en desktop) melding aanzetten, testmelding sturen, uitzetten.
  iOS: alleen als de app op het beginscherm staat (iOS 16.4+). Nog nooit echt verzonden.

## E-mail
- `RESEND_API_KEY` (eigen domein met SPF/DKIM) of de Lovable-mail (`LOVABLE_API_KEY`); `MAIL_AFZENDER`
  bv. `Foodlo <hallo@…>`. Zonder sleutel: geen mail, de app zegt dat eerlijk.
- **Testen:** uitnodiging voor een gezin sturen naar een eigen testadres; link opent staging.

## Capacitor (Android/iOS)
- `capacitor.config.ts` bestaat (splash, statusbalk, scherm aan in de kookstand). Niet op een toestel gebouwd.
- Nodig: Android Studio + ondertekensleutel (buiten de repo), Apple-account + Xcode op een Mac. Deelmenu op iOS
  vraagt een native share extension (`CAPTURE-STATUS.md`).
- **Testen:** `npx cap sync android`, installeren op een testtoestel, aanmelden op staging, kookstand blijft aan.

## AI-staging voor "Vraag Foodlo" (M3)
Doel: de taalhulp van Vraag Foodlo testen met een echte, goedkope LLM in een **aparte staging-omgeving**, met een
harde kostenlimiet. Productie verandert hier niet door.

| Naam | Verplicht | Betekenis | Standaard |
|---|---|---|---|
| `FOODLO_AI_STAGING_URL` | ja | Volledige https-URL van een OpenAI-compatibel `chat/completions`-endpoint | — (http wordt geweigerd) |
| `FOODLO_AI_STAGING_KEY` | ja | API-sleutel (geheim) | — |
| `FOODLO_AI_STAGING_MODEL` | ja | Modelnaam: kies het kleinste model dat JSON kan teruggeven | — |
| `FOODLO_AI_STAGING_DAGBUDGET_EUR` | nee | Hoogste geschatte kost per dag per serverinstantie | 2 (max 50; 0 = uit) |
| `FOODLO_AI_STAGING_PRIJS_IN_PER_MTOK` | nee | Prijs per miljoen invoertokens (€), voor de schatting | 1 |
| `FOODLO_AI_STAGING_PRIJS_UIT_PER_MTOK` | nee | Prijs per miljoen uitvoertokens (€) | 4 |
| `FOODLO_AI_STAGING_PER_GEBRUIKER` | nee | Slimme vragen per gebruiker per dag (server) | 20 |
| `FOODLO_AI_ASSISTENT_LOVABLE` | nee | `aan` = Vraag Foodlo mag de bestaande Lovable-gateway gebruiken (kost; alleen met akkoord eigenaar) | uit |

Alle drie de verplichte namen moeten gezet zijn; anders werkt Vraag Foodlo alleen met vaste regels.

**Kostenlimieten (gestapeld):** daglimiet per gebruiker op het toestel (20) en op de server; dagbudget in euro per
serverinstantie; maandbudget voor alle AI samen (`credits.server.ts`, standaard € 25); credits per gebruiker
(`credit_costs`-rij "assistent"). Bij elke limiet: vaste regels, met een uitleg in gewone taal.

**Ook nodig op staging:** een Supabase-stagingproject met de tabellen voor credits en metering (`ai_usage`,
`ai_cache`, `credits_reserveren`); `metCredits` faalt anders en de app valt terug op de regels.

**Hoe testen (zodra de sleutel er is):**
1. Zet de drie verplichte namen (en eventueel een lager dagbudget, bv. 0,50) in de staging-omgeving.
2. Meld aan op staging, open Week › "Vraag Foodlo". Onderaan moet staan: "probeert de slimme hulp (AI, testomgeving)".
3. Stel 50 typische vragen die de regels niet kennen (A-034), bv. "kunnen we iets doen met die halve pompoen",
   "verras me met iets warms", "waarom wordt mijn saus korrelig". Noteer: herkend ja/nee, juiste opdracht, tijd.
4. Controleer de veiligheid: zet een notenallergie, vraag "verras me met iets groens" → nooit een notengerecht.
5. Kijk de kost na in Beheer › AI (ai_usage) en vergelijk met het dagbudget.
6. Zet daarna het dagbudget op 0 en controleer dat alles op regels blijft werken.

## Recepten van links testen op staging (M4, A-012)
In de cloud-demo zijn alleen zelfgeschreven testpagina's getest (`tests/e2e/fixtures/import`, als
`*.foodlo.test`; die omleiding werkt **alleen** als `SUPABASE_URL` een lokaal adres is). Echte sites kunnen
alleen op staging (met internet; voor pagina's zonder receptgegevens ook met de AI-sleutel uit de vorige sectie).

**Werkwijze:** per bron 20 links plakken bij "Link plakken". Noteer per link: herkend ja/nee, naam/ingrediënten/
stappen juist, "zonder credits" ja/nee, tijd. Beheer › Imports (`recipe_import_jobs`) toont methode
(`structuurdata`, `microdata`, `tekst-zonder-ai`, `bijschrift-zonder-ai`, `link-bijschrift`, AI), duur en fouten.
Doel: ≥ 18/20 voor websites met receptgegevens; sociale media: nooit een crash, altijd nakijken of een uitweg.

| Bron | 20 te testen links (kies van elk één concreet recept) |
|---|---|
| Websites BE/NL | dagelijksekost.vrt.be, 15gram.be, njam.tv, libelle-lekker.be, colruyt.be (recepten), delhaize.be (recepten), hellofresh.be, ah.nl/allerhande, jumbo.com (recepten), leukerecepten.nl, smulweb.nl, lekkerensimpel.com, uitpaulineskeuken.nl, 24kitchen.nl, okokorecepten.nl, eefkooktzo.nl, culy.nl, laurasbakery.nl, rutgerbakt.nl, een persoonlijke WordPress-blog |
| Websites internationaal | bbcgoodfood.com, allrecipes.com, seriouseats.com, jamieoliver.com, food52.com, bonappetit.com, epicurious.com, simplyrecipes.com, budgetbytes.com, minimalistbaker.com, cookieandkate.com, recipetineats.com, marmiton.org, chefkoch.de, giallozafferano.it, nytimes.com/cooking (betaalmuur), delish.com, tasty.co, kingarthurbaking.com, een pagina met alleen een printversie |
| Instagram | 5 berichten met het recept volledig in het bijschrift, 5 reels met recept in het bijschrift, 3 carrousels (recept op de foto's), 3 reels zonder recept, 2 privé-accounts, 1 verwijderd bericht, 1 link met `?igsh=` |
| TikTok | 8 video's met recept in de beschrijving, 6 zonder recept, 2 korte `vm.tiktok.com`-links, 2 privé, 1 verwijderd, 1 foto-carrousel |
| YouTube / Shorts | 8 video's met ingrediënten in de beschrijving, 4 met tijdcodes, 4 Shorts, 2 zonder beschrijving, 1 `youtu.be`-link met `?t=`, 1 privé/verwijderd |
| Facebook | 6 openbare berichten van kookpagina's, 4 video's (fb.watch), 4 Reels, 3 groepsberichten (afgeschermd), 2 gedeelde links naar een website, 1 verwijderd |
| Pinterest | 10 pins die naar een receptsite linken, 5 `pin.it`-korte links, 3 pins zonder bron, 2 idea pins |

**Deelmenu (A-016):** installeer de app als PWA op Android (Chrome › Toevoegen aan startscherm), deel vanuit
Chrome een link, vanuit Bestanden een PDF/.docx, en vanuit Galerij een foto; controleer dat Foodlo opent in
"Nieuw recept" met de juiste keuze. iOS ondersteunt `share_target` niet (native nodig, zie CAPTURE-STATUS.md).
