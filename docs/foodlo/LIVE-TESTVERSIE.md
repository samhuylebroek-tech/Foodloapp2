# Live testversie van Foodlo (staging) — stap voor stap

> **Dit is een TESTversie met verzonnen gegevens. Geen lancering voor klanten.**
> Productie (de app die klanten nu gebruiken), Lovable en de branch `main` blijven volledig
> onaangeroerd. De testversie heeft een eigen databank, een eigen adres en eigen sleutels.

Wat je nodig hebt: een computer, ongeveer een uur, en een e-mailadres dat je **niet** voor productie
gebruikt (bijvoorbeeld een nieuw Gmail-adres). Kosten: **€ 0** (gratis plannen van Supabase en
Cloudflare volstaan voor testen).

Wat er al klaar ligt en getest is (zonder echte dienst): het opbouwscript
(`scripts/staging/staging-migratie.mjs --opbouwen`, 23 controles tegen een nagebootste Supabase) en
de Cloudflare-build (`wrangler deploy --dry-run` geslaagd, zie stap D). **Niets is ooit tegen een
echte Supabase of een echt Cloudflare-account gedraaid.** De eerste echte keer is die van jou.

---

## A. Supabase: een apart testproject (± 10 minuten)

1. Ga naar **supabase.com** en klik **Start your project**.
2. Maak een **nieuw account** met het aparte e-mailadres (niet het adres van productie of Lovable).
3. Kies **New project**:
   - Organisatie: je nieuwe (gratis) organisatie;
   - **Project name: `foodlo-staging`** (het woord "staging" moet erin staan; anders weigert het
     script);
   - Database password: klik **Generate a password** en bewaar het in je wachtwoordbeheerder
     (Claude heeft het niet nodig);
   - **Region: Central EU (Frankfurt)**;
   - klik **Create new project** en wacht tot het project groen is (1–2 minuten).
4. Noteer de **Project ID** (20 kleine letters): Project Settings › General › *Project ID*.
   Dat is geen geheim; je mag het in de chat zetten.
5. Maak een **Access token**: klik rechtsboven op je profiel › **Account preferences** ›
   **Access Tokens** › **Generate new token**. Naam: `claude-staging`. Kopieer het token
   (begint met `sbp_`). **Plak het nergens in de chat.**
6. Zeg in Claude: **"Staging staat klaar, project-ID is …"**. Claude opent dan een
   **beveiligd formulier** voor het token (host `api.supabase.com`). Plak het token alleen daar.
   Claude ziet de waarde nooit; het formulier geeft ze rechtstreeks aan de beveiligde verbinding.

> Het token geeft toegang tot **alle** projecten van dat Supabase-account. Daarom een apart account
> met alleen `foodlo-staging`. Na de test kun je het token intrekken (zelfde scherm › Revoke).

## B. Wat Claude dan doet (± 5 minuten, jij hoeft niets te doen)

1. **Droge run** (geen netwerk): het plan met alle 67 bestanden in volgorde.
2. **Opbouwen** met `--opbouwen --uitvoeren`. Het script:
   - controleert dat de projectnaam "staging" bevat en dat het geen productieproject is;
   - **weigert** als het project niet leeg is (het overschrijft nooit iets);
   - bouwt het volledige schema: alle migraties uit de repository, de ontbrekende
     Inspiratie-tabellen, de veiligheidsbasislijn 0002a en de privé-opslagmap `recipe-photos`;
   - controleert: alle 52 tabellen bestaan, overal staat de beveiliging per rij (RLS) aan,
     de kernfuncties bestaan, een nieuw account krijgt een profiel, recepten en foto's zijn
     afgeschermd;
   - voert de goedgekeurde uitbreiding **0009 → 0010 → 0027** uit (eigen allergieën op het
     account, gezinsleden, profiel koppelen), draait ze terug, vergelijkt (moet exact gelijk
     zijn) en voert ze opnieuw uit.
3. Claude geeft je het **rapport** (✓/✗ per stap). Het rapport staat buiten de repository.
4. Lukt een bestand niet, dan stopt het script meteen en zegt Claude welk bestand en waarom.
   Het eenvoudigste herstel is dan: project verwijderen (Project Settings › General › Delete
   project), een nieuw leeg `foodlo-staging` maken en opnieuw beginnen.

## C. Supabase › Authentication instellen (± 5 minuten, ná stap D7 als je het adres kent)

1. Supabase › **Authentication** › **Sign In / Providers** › **Email**: *Enable Email provider*
   aan, **Confirm email aan**, minimale wachtwoordlengte **8**. Bewaren.
2. Supabase › **Authentication** › **URL Configuration**:
   - **Site URL**: je testadres uit stap D7, bv. `https://foodlo-staging.jouwnaam.workers.dev`
   - **Redirect URLs** › *Add URL*: hetzelfde adres, en hetzelfde adres + `/wachtwoord-herstellen`,
     en hetzelfde adres + `/**`. Bewaren.
3. Let op: de standaard-mail van Supabase stuurt **alleen naar e-mailadressen van je
   Supabase-team** en maar een paar mails per uur. Gebruik voor het eerste testaccount dus het
   e-mailadres van je Supabase-account. Extra testaccounts: Authentication › **Users** ›
   **Add user** › *Create new user* met *Auto Confirm User* aangevinkt, of nodig het adres uit
   als teamlid (Organization › Team).

## D. Cloudflare: het testadres (± 15 minuten)

1. Ga naar **dash.cloudflare.com** › **Sign up** en maak een gratis account (mag hetzelfde aparte
   e-mailadres zijn). Bevestig je e-mailadres.
2. Links: **Compute (Workers)** › **Workers & Pages** › **Create** (knop rechtsboven) ›
   tab **Workers** › **Import a repository**.
3. **Connect GitHub** › geef Cloudflare toegang tot **alleen** de repository `Foodloapp2`
   (keuze *Only select repositories*). Kies daarna `Foodloapp2`.
4. Vul het scherm *Set up your application* zo in (precies zo; dit is gecontroleerd met
   `wrangler deploy --dry-run`):

   | Veld | Waarde |
   |---|---|
   | Project name | `foodlo-staging` |
   | Production branch | `v2/dev` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler@4.166.0 deploy --name foodlo-staging --keep-vars` |
   | Non-production branch deploy command | leeg laten (of uitzetten) |
   | Root directory (Advanced) | leeg laten (`/`) |

5. **Build variables** (Advanced settings › Build variables, of later: Worker › Settings ›
   Build › *Variables and secrets*). Deze gaan **in de app zelf** en zijn dus nooit geheim:

   | Naam | Waar vind je de waarde (in het Supabase-project `foodlo-staging`) |
   |---|---|
   | `VITE_SUPABASE_URL` | Project Settings › Data API › *Project URL* (`https://<project-id>.supabase.co`) |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Project Settings › API Keys › *Publishable key* (`sb_publishable_…`) |
   | `VITE_SUPABASE_PROJECT_ID` | Project Settings › General › *Project ID* |
   | `VITE_FOODLO_APP_URL` | je testadres uit stap 7 (eerst leeg laten, na stap 7 invullen en opnieuw bouwen) |
   | `NODE_VERSION` | `22` |

6. Klik **Deploy** (Create and deploy). De eerste build duurt 3–5 minuten.
7. Het **testadres** staat daarna bovenaan de Worker: `https://foodlo-staging.<jouw-subdomein>.workers.dev`.
8. **Runtime-variabelen** (de server van de app): Worker › **Settings** › **Variables and Secrets**
   › **Add**. Kies bij *Type* telkens **Secret** voor de geheime, **Text** voor de andere:

   | Naam | Type | Waar vind je de waarde |
   |---|---|---|
   | `SUPABASE_URL` | Text | zelfde als `VITE_SUPABASE_URL` |
   | `SUPABASE_PUBLISHABLE_KEY` | Text | zelfde als `VITE_SUPABASE_PUBLISHABLE_KEY` |
   | `SUPABASE_SERVICE_ROLE_KEY` | **Secret** | Project Settings › API Keys › *Secret keys* › **Reveal** (`sb_secret_…`). **Alleen hier**, nooit als build-variabele, nooit met `VITE_` ervoor, nooit in de chat. |

   Optioneel (later, zie CONFIGURATIE-HANDLEIDING.md): `FOODLO_AI_STAGING_URL`,
   `FOODLO_AI_STAGING_KEY` (Secret), `FOODLO_AI_STAGING_MODEL`; `RESEND_API_KEY` (Secret) en
   `MAIL_AFZENDER`; `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (Secret), `VAPID_SUBJECT`.
   Zet **geen** `LOVABLE_API_KEY` en geen productiesleutels.
9. Vul nu `VITE_FOODLO_APP_URL` in (stap 5) en klik **Deployments** › **Retry build** (of zet een
   nieuwe commit op `v2/dev`). `--keep-vars` zorgt dat je runtime-variabelen blijven staan.
10. Doe nu stap C (Site URL en Redirect URLs).

Elke nieuwe commit op `v2/dev` bouwt de testversie automatisch opnieuw. Productie verandert niet.

**Grootte en limieten (gemeten met de dry-run, 8 dec 2026):** de server-bundel is 8,4 MB,
**1,9 MB gecomprimeerd** — onder de 3 MB van het gratis plan (± 1,1 MB marge). 370 statische
bestanden. Lokaal getest in de Cloudflare-runtime (`wrangler dev`): Aanmelden, Week, Lijst,
Recepten, Ontdek, Voorraad en Privacy geven een volledige pagina. **Niet te testen zonder account:**
het gratis plan geeft 10 ms rekentijd per verzoek. Krijg je af en toe *Error 1102 (Worker exceeded
resource limits)*, dan is dat die grens; Workers Paid ($5/maand) lost dat op.

## E. Eerste test (± 30 minuten)

1. Open het testadres op je telefoon. Bovenaan staat geen "demo"-band (dat is goed: dit is een echte
   testdatabank, maar wel met verzonnen gegevens).
2. **Account maken** met het e-mailadres van je Supabase-account → je krijgt een
   **bevestigingsmail** van Supabase → klik de link → je komt terug op het testadres.
3. Meld aan. Doorloop de kennismaking.

### Checklist "test van A tot Z" (vink af; noteer wat anders is)

**Account**
- [ ] 1. Aanmelden en afmelden werkt; na afmelden zie je het aanmeldscherm.
- [ ] 2. "Wachtwoord vergeten" stuurt een mail; de link opent `/wachtwoord-herstellen` op het testadres.
- [ ] 3. Instellingen › Mijn allergieën en voorkeuren: kies "Noten", Bewaren, "Ja, bewaar op mijn
       account" → het label wordt **"Op al je toestellen"**.
- [ ] 4. Zelfde scherm in een andere browser (zelfde account): "Noten" staat er ook.

**Recepten**
- [ ] 5. Recepten › Recept toevoegen › zelf typen: naam, 3 ingrediënten, 2 stappen → Bewaren → het
       recept staat in je lijst.
- [ ] 6. Recept openen › Bewerken › een ingrediënt aanpassen → Bewaren → de wijziging blijft na
       herladen.
- [ ] 7. Foto bij een recept zetten → de foto verschijnt (ook na herladen).
- [ ] 8. Link plakken van een receptsite (bv. dagelijksekost.vrt.be) → naam en ingrediënten zijn
       ingevuld om na te kijken (zonder AI-sleutel alleen sites met receptgegevens).
- [ ] 9. Zoeken op een woord uit je recept vindt het.
- [ ] 10. Recept met hazelnoot of pesto: je krijgt een **allergiewaarschuwing** (Noten uit punt 3).

**Week en lijst**
- [ ] 11. Week: een recept op maandag zetten → het staat in het weekmenu.
- [ ] 12. Een recept met noten toevoegen aan de week → geblokkeerd of duidelijk gewaarschuwd.
- [ ] 13. Lijst: de ingrediënten van de week staan erop.
- [ ] 14. Zelf "keukenrol" toevoegen, iets afvinken, herladen → beide blijven staan.
- [ ] 15. Week: een gerecht weghalen → de lijst past zich aan, met "Ongedaan maken".
- [ ] 16. Lijst › Naar de winkel: je ziet **"testmodus"** (er gaat niets naar een winkel).

**Voorraad, koken, ontdekken**
- [ ] 17. Voorraad: "eieren" toevoegen met een datum → staat erin; komt terug na herladen.
- [ ] 18. Vandaag: een gerecht kiezen › **Start koken** → de kookstand toont stap voor stap, grote tekst.
- [ ] 19. Na het koken sterren of een notitie geven bij het recept → blijft bewaard na herladen.
- [ ] 20. Ontdek: ideeën zichtbaar (de startcatalogus); een idee openen en bewaren bij je recepten ("Klopt alles?" › bewaren).

**Gezin en delen**
- [ ] 21. Gezin: een gezin maken en een tweede testaccount uitnodigen (zie stap C3).
- [ ] 22. Tweede account aanvaardt → beide zien hetzelfde weekmenu en dezelfde lijst.
- [ ] 23. Gezinslid **zonder account** toevoegen met een allergie (toestemming wordt gevraagd) →
       het tweede account ziet "past niet" zonder de reden.
- [ ] 24. Een derde account dat **niet** in het gezin zit, ziet niets van jouw recepten of lijst.
- [ ] 25. Een recept delen met een vriend → de vriend ziet het; zonder delen niet.

**Instellingen en privacy**
- [ ] 26. Instellingen › Weergave: **Extra duidelijk** en grote tekst → niets valt weg of over elkaar.
- [ ] 27. Instellingen › Privacy › Mijn gegevens downloaden → een bestand met jouw gegevens.
- [ ] 28. Vraag Foodlo (Week): antwoordt met vaste regels (zonder AI-sleutel); noemt nooit een
       notengerecht.
- [ ] 29. Telefoon: "Toevoegen aan startscherm" → de app opent zonder adresbalk.
- [ ] 30. Account verwijderen (met een wegwerp-testaccount) → aanmelden lukt daarna niet meer.

Iets mis? Schrijf in Claude het **nummer**, wat je deed en wat je zag (een schermafdruk mag; geen
wachtwoorden of sleutels erop).

## F. Wat NIET werkt zonder extra stap (en dat is normaal)

| Onderdeel | Op de testversie | Wat nodig is |
|---|---|---|
| AI (Vraag Foodlo, foto/tekst lezen) | **vaste regels / testmodus**, geen AI-kosten | AI-sleutel met kostenlimiet: `FOODLO_AI_STAGING_*` (CONFIGURATIE-HANDLEIDING.md) |
| Inloggen met Google of Apple | **werkt waarschijnlijk niet** op dit adres (loopt via Lovable) | gebruik e-mail en wachtwoord |
| Betalingen, premium, makerabonnementen | **testmodus**, testfacturen, er wordt niets aangerekend | betaalprovider kiezen (BETAALPROVIDER-EISEN.md) |
| E-mail | **standaard-mail van Supabase**: alleen naar teamadressen, paar per uur | eigen mailserver (SMTP) of `RESEND_API_KEY` |
| Meldingen op de telefoon (push) | alleen meldingen in de app | VAPID-sleutels |
| Winkelmandje | **testmodus** (`TEST-…`) | partnerakkoord met een winkel |
| Makers, community, partners, premium-beheer | "binnenkort geactiveerd" | voorstellen 0008, 0011–0025 (nog geen akkoord) |
| Weer | testgegevens | beslissing over de weerbron |
| Beheer (Control Center) | niet nodig voor deze test; je account is geen beheerder | apart akkoord |

## G. Opruimen of opnieuw beginnen
- Testversie offline halen: Cloudflare › Worker `foodlo-staging` › Settings › **Delete**.
- Databank weg: Supabase › Project Settings › General › **Delete project**.
- Token intrekken: Supabase › Account preferences › Access Tokens › **Revoke**.
- GitHub-toegang van Cloudflare intrekken: GitHub › Settings › Applications › Cloudflare › Configure.
