# Configuratiehandleiding

Namen van instellingen, nooit waarden. Waarden staan alleen in de geheime instellingen van de omgeving
(Lovable/hosting), nooit in code, `.env.example` of chat.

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
