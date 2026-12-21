# AI-architectuur
**Bron van waarheid voor:** de assistent, het gebruik van AI, de privacylaag, uitbreidbaarheid en kosten.

**Put uit:**
- `FOODLOAPP-INTELLIGENCE-ARCHITECTUUR.md`;
- `RISICO-EN-KOSTENANALYSE.md`;
- `PROACTIEVE-COOKING-USECASES.md`;
- de code in `src/lib/intelligentie/*`, `ai.functions.ts` en `credits.server.ts`.

## 1. Twee lagen
| Laag | Waar | Wat | Kost |
|---|---|---|---|
| **Regels** (eerst) | op het toestel en in pure functies | Vandaag, voorstellen met reden, seizoen, feestdagen, geschiedenis, voorraad, restjes, gebruik eerst, vul aan, voor morgen, tijdregel, **veiligheid** (allergie en dieet) | gratis, voorspelbaar, getest |
| **Generatieve AI** (waar nodig) | op de server, via `metCredits` | Recepten begrijpen (link, tekst, foto), recept van een naam, ideeën voor een week, gerecht herkennen, ingrediënten herkennen, foto maken, stappen verbeteren, vertalen | credits, cache, dag- en maandlimiet |

**Regel:** eerst regels, daarna AI. Bijvoorbeeld bij een link: eerst gratis structuurgegevens lezen, pas dan AI. Elke AI-functie heeft een weg zonder AI.

## 2. Privacylaag (F1, BUG-142, D-2026-11-13-2)
Elke AI-aanvraag gaat door **één** functie, `voorAI()` in `src/lib/ai/privacy.ts` (ronde 2).

1. **Vaste gevoelige gegevens** worden nooit meegestuurd:
   - de allergielijst;
   - het dieet;
   - gezondheid en intoleranties;
   - gegevens van gezinsleden.
2. **Vrije tekst van de gebruiker:**
   - Gaat het om tekst die bij voorkeuren hoort, zoals "liever niet"? Dan haalt de laag eerst termen die op een allergeen, intolerantie, dieet of gezondheid lijken eruit. Hij gebruikt daarvoor de woordenlijst van `veiligheid.ts` en de allergenen.
   - Er gaan alleen neutrale smaakwensen mee, zoals "geen bloemkool".
3. **Cachesleutels** bevatten nooit gevoelige tekst. Ze gebruiken een hash van de opgeschoonde tekst.
4. **Controle achteraf:** het resultaat wordt **op het toestel** gecontroleerd met de volledige persoonlijke allergielijst (`veiligheid.ts`). Een treffer wordt getoond als "mogelijk allergeen", nooit als veilig.
5. **Logging:** alleen tellingen ("2 termen weggelaten"), nooit de tekst zelf.
6. **Test:**
   - een unittest met allergeen- en dieettermen in vrije tekst;
   - een E2E-test die de AI-aanvraag onderschept en controleert dat er geen allergeenterm in staat.

## 3. Menselijke controle
- **Nakijken vóór bewaren:**
   - AI-resultaten worden altijd eerst als voorstel getoond, met "overnemen" of "aanpassen";
   - in ronde 2 ook bij "Vul aan" (BUG-145).
- **Niets automatisch:** geen enkele AI-functie verwijdert, deelt of publiceert zelf iets.
- **Agents (later):** toekomstige agents werken met dezelfde regel. Ze stellen voor en de gebruiker keurt goed. Gevoelige of onomkeerbare acties vragen een expliciete bevestiging.

## 4. Uitbreidbaarheid (F2+)
- **Providers:**
  - nu één gateway;
  - doel: een `AiProvider`-interface (`genereer`, `zie`, `vertaal`) met de gateway als eerste implementatie;
  - zo kunnen andere modellen of providers erbij zonder de schermen te wijzigen.
- **Taken als configuratie:**
  - elke AI-taak (bv. `import_url`, `weekmenu`) heeft een vaste kost, een modelkeuze, een cachebeleid en een privacyprofiel;
  - die staan nu in `credit_costs` en de code;
  - later komt er een centrale taaktabel bij.
- **Agents:**
  - een agent is een reeks taken met een duidelijk doel, bv. "vul mijn week aan";
  - hij gebruikt dezelfde privacylaag, credits en logging, en heeft een goedkeuringsstap;
  - het Growth OS kan dezelfde gateway en hetzelfde kostenmodel gebruiken, maar nooit Foodlo-gebruikersdata (`INDUSTRY_AND_GROWTH_FUTURE.md`).
- **Vragen beantwoorden (chat):** pas na F1, met dezelfde privacylaag. Beslissing #10 bepaalt het aantal vragen per dag.

## 5. Kosten en limieten
- **Al aanwezig:**
  - credits per taak;
  - reserveren en terugstorten bij een fout;
  - cache;
  - dag- en maandlimiet (standaard € 25 per maand, waarschuwing bij 80 %).
- **Open:**
  - het maandbudget voor AI (#19);
  - AI-foto's in de cache als base64 (BUG-012).

## 6. Signalen
| Signaal | Stand |
|---|---|
| Dag, uur, seizoen, feestdagen | ✅ |
| Geschiedenis | ✅ |
| Voorraad, restjes | ✅ (alleen als ze bekend zijn) |
| Eigen tijd | ✅ |
| Weer | ⏭ F2 (#15/#16) |
| Budget | ⏭ F2 (#21) |
| Gezin | ⏭ F2 (0005) |
| Lokale producten | 🟨 (seizoensproducten) |

## M3 — "Vraag Foodlo": één assistent, intentlaag eerst, taalmodel-adapter (2026-12-02)
**Eén ingang** (`/assistent`, component `VraagFoodlo`): Vandaag, Week, Lijst, recept (`?recept=<id>&van=recept`) en
kookstand (`van=kookstand`). Het paneel "Vraag het Foodlo" op het recept kreeg bovenaan "Vraag het in je eigen
woorden"; de bestaande tabbladen (Vervangen, Aanpassen, Vraag) blijven.

**Volgorde per vraag** (`herkenMetHulp`, herkenner.ts):
1. `herkenVraag` (intentie.ts, deterministisch): bevestigen/annuleren ("doe maar", "nee"), vervolgvragen met het
   onderwerp (laatste recept, dag, opdracht, ideeën: "en voor 6?", "zonder ui", "en morgen?", "plan de tweede"),
   dan recept aanpassen, zoeken (eigen + Foodlo-keuken + makers), ideeën voor een dag, week maken (goedkoop/snel),
   lijst erbij/eraf, voorraad, goedkoper alternatief, past bij het gezin, voorkeuren, feedback, en daarna de
   bestaande weekregels (`herkenOpdracht`).
2. Alleen als de regels het niet kennen én de daglimiet (20) het toelaat: het taalmodel. Het krijgt
   `bereidVoorAI(zin)` (voorAI + namen → "iemand"); de server past nog eens `voorAI` toe.
3. De modeluitvoer moet een JSON-object met een vaste woordenlijst zijn (`AiUitkomstSchema`, zod). `naarOpdracht`
   zet het om naar **dezelfde** opdrachten; recepten alleen op naam via `vindRecept` in je eigen lijst (het model
   kent geen id's). Gezondheid wordt nooit een vrije voorkeur (→ "Mijn allergieën").
4. **Veiligheid ná het model, deterministisch**: elk voorstel gaat door de engine-filters; `plan-recept` controleert
   opnieuw allergie, dieet, "liever niet" en iedereen die meeëet (anders `geblokkeerd`); `onveiligInVoorstel` vlak
   vóór "Doe maar"; een antwoordtekst gaat door `filterAntwoord` (allergeen of buiten dieet = niet tonen, geen
   veiligheidsbeloftes, geen links).
5. Elke wijziging = voorstel met verschillen + "Doe maar" + één "Ongedaan maken" (`voerVoorstelUit`): recept
   aanpassen bewaart altijd een **variant** (kopie), nooit stil het origineel; voorkeuren gaan pas na bevestiging
   naar het bestaande `profiles.weekmenu` (vermijd, perDag) en zijn zichtbaar/wisbaar in Mijn kookprofiel.

**Aanbieders** (`taalmodel.ts`, interface `TaalModelProvider`, keuze in `kiesProvider`):
| Aanbieder | Wanneer | Opmerking |
|---|---|---|
| geen | AI uit (privacy-instelling) of niets ingesteld | Alles werkt op regels; de app zegt "Werkt zonder AI, met vaste regels." |
| `test` (TestTaalModel) | demo/E2E (`isDemoOmgeving`) | Gelabeld "Testmodus: vast voorbeeld, geen echte AI". Stelt bij "verras me met iets groens" bewust pesto voor om de blokkade te tonen. |
| `staging` | `FOODLO_AI_STAGING_URL/KEY/MODEL` allemaal gezet, https | OpenAI-compatibele chat-API, temperatuur 0, max 250 tokens, `json_object`, 8 s tijdslimiet. Dagbudget in euro (`DagBudget`), per gebruiker per dag (`Venster`), cache (`KleineCache` + `ai_cache`), metering via `metCredits` (feature "assistent" → `ai_usage`). |
| `lovable` | alleen met `FOODLO_AI_ASSISTENT_LOVABLE=aan` én `LOVABLE_API_KEY` | Bestaande gateway (`askAI`, ongewijzigd). Standaard **uit**: productie gedraagt zich niet stil anders en kost niet meer zonder akkoord. |

`vraagFoodloStand` (server) zegt alleen welke van deze actief is, voor een eerlijke tekst in de app. **Er is geen
echte LLM getest**: de staging-aanbieder is getest met een nagebootste API (vraag-foodlo.test.ts).

**Bekende beperking (A-054):** `voorAI` laat een hele zin weg zodra er een allergeenwoord in staat, ook een gewoon
woord als "pasta" (gluten). Zulke vragen bereiken het model dus nooit; de regels werken wel.

## M10-D — Echte stand van de AI-architectuur (10 december 2026)
**Bron:** de code op `claude/sleepy-euler-eghoc3`. Centraal register: `src/lib/ai/register.ts` (`AI_MODELLEN`,
`AI_TIJDSLIMIET_MS`, `AI_TAKEN`). Bewaakt door `src/lib/ai/register.test.ts` (register ↔ code, modellen, sleutels,
tijdslimieten, nacontrole) en `src/lib/ai/uitgaand-privacy.test.ts` (echte serverhandlers, uitgaande `fetch`
onderschept). **Er is geen echte AI aangeroepen**: alles met een nagebootste gateway.

### Inventaris: 15 AI-aanroepen, allemaal op de server
| Taak (`AI_TAKEN.id`) | Serverfunctie | Model | Kostenregel | Wat gaat naar buiten | Nacontrole vóór tonen | Zonder AI |
|---|---|---|---|---|---|---|
| import_url | `importRecipeFromUrl` | tekst | import_url | inhoud van de pagina (eerst JSON-LD/microdata zonder AI) | nakijken vóór bewaren + allergiecontrole | link-zonder-ai → handmatig |
| gerecht_foto | `recipeFromPhoto` | tekst | gerecht_foto | gekozen foto | nakijken vóór bewaren | handmatig |
| import_foto | `importRecipeFromScreenshot` | tekst | import_foto | gekozen schermafbeeldingen | nakijken vóór bewaren | tekst plakken |
| import_tekst | `importRecipeFromText` | tekst | import_tekst | geplakte recepttekst | nakijken vóór bewaren | recept-tekst.ts |
| ingredienten_foto | `recognizeIngredients` | tekst | ingredienten_foto | foto | nakijken | typen |
| suggesties | `ontdekSuggesties` | tekst | suggesties | titels (**`titelsVoorAI`**, nieuw), maand, sfeer (`voorAI`) | `ideeTitelToegelaten` | startcatalogus + regels |
| foto_maken | `gerechtFoto` | beeld | foto_maken | titel | geen eten | kleurvlak |
| gerecht_voorstellen | `gerechtVoorstellen` | zoek | suggesties | gerechtnaam | nakijken vóór bewaren | zoeken |
| recept_van_naam | `receptVanNaam` | zoek | import_tekst | naam + `hintVoorAI` | nakijken vóór bewaren | handmatig |
| web_zoeken | `zoekReceptenOpWeb` | — (geen taalmodel) | web_zoeken | zoekterm | nakijken | eigen recepten |
| weekmenu_ideeen | `weekmenuIdeeen` | zoek | suggesties | `voorAI`(vermijd), **`wensenVoorAI`**(wensen, nieuw), **`titelsVoorAI`**(bekend, nieuw) | `ideeTitelToegelaten` | planner-engine |
| stappen_verbeteren | `verbeterStappen` | tekst | import_tekst | stappen | nakijken | ongewijzigd |
| kookhulp | `assistentHulp` | tekst | assistent | `voorAI`(vraag, titel) | **`filterAntwoordVoorEters`** (nieuw, BUG-274) + `toetsVervangers` | vaste tips |
| vraag_foodlo | `vraagFoodloTaalmodel` | provider (test/staging/lovable) | assistent | `bereidVoorAI` + `voorAI` | engine-filters + `filterAntwoord` | intentlaag |
| vertalen | `translateTexts` | tekst | — (eigen rem) | interfacetekst/recepttekst | geen eten | Nederlands blijft |

### Controle per eis (stand + bewijs)
| Eis | Stand | Bewijs |
|---|---|---|
| Server-side, geen sleutel in de browser | **A** | register.test "geen AI-sleutel … in browsercode" (scant alle routes en componenten); uitgaand-privacy "sleutel alleen in de kop" |
| Modelkeuze centraal, kleinste geschikte model | **A** (nieuw centraal) | `AI_MODELLEN`; register.test: geen losse modelnamen meer in `ai.functions.ts`/`vertaal.functions.ts`; zoekmodel alleen voor 3 taken |
| Maandlimiet per gebruiker/gezin | **B** | credits + daglimiet per feature (`credit_costs.max_per_dag`) + maandbudget voor alle AI samen (`MAANDBUDGET_STANDAARD_EUR`, `budgetOordeel`); per gezin alleen via `group_id` in de meting, **geen aparte gezinslimiet** (open) — credits.server.test |
| Kostenregistratie per actie, zonder persoonsgegevens | **B** | `metCredits` → `ai_usage` (tokens, kost, feature; cachesleutel als hash); `ai_events` (soort, model, duur, foutcode, géén gebruikers-id of vraagtekst). Echte kost pas met `model_prices` in productie |
| Rate limiting | **A** (demo/unit) | `Venster` per gebruiker (kookhulp 30/dag, Vraag Foodlo 20/dag), vertalen per bezoeker + per uur; kostrem.test |
| Time-out + foutafhandeling | **A** (nieuw) | `AbortSignal.timeout` op alle 3 gateway-aanroepen (90 s / 60 s beeld / 30 s vertalen; staging 8 s); gewone boodschap bij time-out — uitgaand-privacy "hangende gateway" |
| Privacy: allergie/gezondheid/namen niet naar buiten | **A** (unit, payload geïnspecteerd) | uitgaand-privacy.test: 7 handlers, verboden woorden (notenallergie, glutenvrij, diabetes, coeliakie, zwanger, lactose, Lotte, medicatie) nooit in het lichaam; negatieve controle: filter weg → test rood |
| Elke AI-uitvoer door `veiligheid.ts` vóór tonen | **A** (unit + bronscan) | register.test "AI-uitvoer gaat door de harde regels"; **BUG-274 opgelost**: het slimme antwoord van de kookhulp werd zonder allergie/dieetcontrole getoond |
| Terugval zonder AI | **A** | uitgaand-privacy "zonder sleutel"; deel5-taken.test (alle taken op regels) |

### Assistent-taken uit DEEL 5 (zonder AI bewezen in `src/lib/assistent/deel5-taken.test.ts`)
| Taak | Op regels | Met AI (nagebootst) |
|---|---|---|
| Recepten voorstellen | A (idee-dag, zoek-recept) | vraag-foodlo.test |
| Weekmenu maken | A (week-maken) | weekmenu_ideeen |
| Ingrediënten vervangen | A (recept-aanpassen + `veiligeVervangers`) | kookhulp "vervang" → `toetsVervangers` |
| Porties aanpassen | A | — |
| Budget optimaliseren | A (goedkoper, goedkoper-alternatief) | — |
| Voorraad/restjes | A (restjes, wat-met) | — |
| Kookvragen | A (vaste antwoorden) | kookhulp "vraag" (nu gefilterd) |
| Recept uitleggen | **A (nieuw)**: kooktermen (blancheren, sauteren, pocheren, stoven, al dente, reduceren, marineren, au bain-marie, roux) | kookhulp "vraag" |
| Kooktijd beperken | A (weinig-tijd, snel) | — |
| Apparatuur meenemen | **A (nieuw)**: "geen oven / alleen microgolf" → uitleg + Mijn keuken; **BUG-275**: "zonder oven" werd als ingrediënt weggelaten | planner `apparatuur.ts` |
| Alternatieven | A | — |

### Kosten per actie — **SCHATTING**, geen meting
Formule `schatKost` (bewust aan de hoge kant: € 1 per miljoen tokens in, € 5 per miljoen uit, € 0,05 per beeld,
minimum € 0,002). Aangenomen tokens zijn een ruwe inschatting, niet gemeten op een echt model.
| Actie | Aangenomen tokens (in/uit) | Schatting per actie |
|---|---|---|
| Link importeren met AI | 4 000 / 1 000 | ± € 0,009 |
| Foto of schermafbeelding lezen | 1 500 / 800 | ± € 0,006 |
| Ideeën (Ontdek, weekmenu) | 800 / 400 | ± € 0,003 |
| Kookvraag / Vraag Foodlo | 300–700 / 150–250 | ± € 0,002 (minimum) |
| Foto maken | 1 beeld | ± € 0,05 |
| Vertalen (bundel ≤ 60 teksten) | 1 500 / 1 500 | ± € 0,009 |
De echte kost komt uit `model_prices` × gemeten tokens in `ai_usage`; zonder AI-staging-sleutel (G-d) is die niet
gemeten.

### Wat nog open is
- **Gezinslimiet** (maandlimiet per gezin, niet alleen per gebruiker): ontwerp nodig (`group_id` wordt al gemeten).
- **`translateTexts`** heeft geen aanmelding (rem per IP); recepttekst kan namen bevatten als de gebruiker een
  eigen recept laat vertalen. Voorstel: alleen aangemelde gebruikers recepten laten vertalen (beslissing, H).
  Wel opgelost (BUG-278): `lang` moet een taalcode zijn, want die waarde komt in de systeemprompt.
- **Ontdek-suggesties en import** sturen recepttekst/titels die de gebruiker zelf aanlevert; titels met
  gezondheidswoorden en namen gaan niet mee, maar een naam in een recepttekst wel. Aanvaard: de gebruiker kiest zelf
  om die tekst te laten lezen (toestemming via de AI-schakelaar, 0025).
- **Echt model**: niets is tegen een echt taalmodel getest (G-d).

### Aanvulling na de rest van M10-D
- **Veiligheid na AI, ook buiten de assistent:** "Populair" (likes) en de partnerpagina gebruiken dezelfde harde
  regel (`magVoorstellen` / `magGesponsordTonen`); BUG-276 maakte die regel strenger voor samenstellingen
  ("boerenkip"). Geen van beide roept een taalmodel aan.
- **Kosten:** "Wie kookt", "Populair" en de partnerpagina gebruiken geen AI (één databankvraag per scherm,
  gecachet via react-query).
