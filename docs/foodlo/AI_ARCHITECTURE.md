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
