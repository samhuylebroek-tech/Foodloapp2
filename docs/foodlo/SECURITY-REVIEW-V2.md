# Security review V2 — serverfuncties P1 t/m fase 8

Stand 2026-11-21 (fase 8). Branch `claude/sleepy-euler-eghoc3`. Niets uitgevoerd op productie; RLS-bevindingen alleen als voorstel (0025).

## Scope

- Serverfuncties die sinds P1 bijkwamen of veranderden:
  - `bcc.functions.ts` (12 functies);
  - `betalen/betalen.functions.ts` (6), `betalen/maker-abonnement.functions.ts` (5), `betalen/premium.functions.ts` (1);
  - `moderatie.functions.ts` (5), de rechtenmatrix in `admin.functions.ts`;
  - `ai.functions.ts` en `credits.server.ts` (fase 7: daglimiet, cache, AI-gebruik);
  - nieuw in fase 8: `account.functions.ts` (2), `privacy.functions.ts` (1), `export.functions.ts` en `avg-export.server.ts`.
- Serverroute `api/public/meldingen.run.ts` (alleen nagekeken op toestemming).
- Gecontroleerd per functie:
  - aanmelding: elke functie heeft `requireSupabaseAuth` (aantallen hierboven = aantal functies);
  - rol: `bewaker()` met een recht per actie (BCC, moderatie), `vereisRecht` (premium), eigenaarschap via `context.userId` (betalen, makers, account);
  - invoer: zod op elke functie met invoer;
  - isolatie: gezin, partner (`partnerWie`), maker (`fan_id`, `creator_id`);
  - logs en foutmeldingen;
  - snelheidslimieten op dure acties.

## Bevindingen

| ID   | Ernst                             | Wat                                                                                                                                                                                                          | Bewijs                                                                                           | Fix                                                                                                                                                                                                                                                                          | Test                                                                                                                                            |
| ---- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| S-01 | Hoog (privacy/AVG)                | Bij het verwijderen van een account bleven rijen achter in tabellen zonder `ON DELETE CASCADE`: `groups`, `group_members`, `usage_events`, `ai_usage`, `daily_user_stats`. Ook bestanden in de opslag.       | `tests/rls/account-verwijderen.mjs`, deel 2: na alleen `DELETE FROM auth.users` blijven ze over. | **Opgelost in app-code.** Eén gegevensregister (`src/lib/privacy/gegevens-register.ts`). De server wist of anonimiseert elke regel vóór `deleteUser`.                                                                                                                        | PGlite: niets verwijst nog naar de gebruiker (alle voorstellen t/m 0025). Unittests: register volledig. E2E: geen rij meer in de demo-databank. |
| S-02 | Hoog (functioneel, AVG) — BUG-192 | Een gezinseigenaar zonder ander actief lid kon zijn account niet verwijderen. `groups` wissen faalt op de FK van de gezinslijst (drizzle 0024, zonder CASCADE).                                              | PGlite deel 2b: fout `23503`.                                                                    | **Opgelost.** Eerst de gezinslijst en het gezinsmenu wissen, dan het gezin.                                                                                                                                                                                                  | Unittest `account-opruimen.test.ts`, PGlite.                                                                                                    |
| S-03 | Middel (RLS) — BUG-164            | `groep_recht` keek naar de rechten van de eigenaar van een rij, niet naar die van de kijker. Een kijker of kind kon daardoor de eigen lijst en recepten van een ander gezinslid wijzigen of wissen.          | `tests/rls/privacy-0025.mjs` toont het lek ("NU").                                               | **Voorstel 0025** (niet uitgevoerd): bewerken vraagt ook het recht van de kijker. Bekijken blijft.                                                                                                                                                                           | PGlite: lek dicht, bewerker en eigenaar ongewijzigd, heen + terug = huidige stand.                                                              |
| S-04 | Middel (financiële juistheid)     | BCC-omzet, uitbetalingen, testuitbetaling en campagnestatistiek vroegen `.limit(5000)` of niets. PostgREST geeft er hoogstens 1000: boven 1000 rijen kloppen totalen stil niet (zelfde patroon als BUG-093). | Code (`bcc.functions.ts`).                                                                       | **Opgelost.** Helper `alles()` haalt per 1000 op met vaste volgorde en houdt de "tabel ontbreekt"-fout.                                                                                                                                                                      | tsc, vitest, E2E `fase5-bcc` (regressie).                                                                                                       |
| S-05 | Middel (privacy) — BUG-179        | Community-foto's bleven na het verwijderen van het account in de opslag.                                                                                                                                     | —                                                                                                | **Opgelost.** `ruimCommunityFotosOp` wist `{userId}/` in `community-fotos`.                                                                                                                                                                                                  | Unittest, E2E (foto van Jan blijft).                                                                                                            |
| S-06 | Hoog (latent) — BUG-095           | 2FA voor het Control Center wordt nog niet op de server afgedwongen.                                                                                                                                         | `directe-api.spec.ts`: aal1 krijgt cijfers zolang `MFA_AFDWINGEN = false`.                       | **Open, bewust.** Aanzetten is een autorisatiewijziging en vraagt akkoord op het herstelplan; zonder ingestelde factoren dreigt buitensluiten. De schakelaar staat nu in `src/lib/mfa-beleid.ts`.                                                                            | De E2E-test volgt de schakelaar (geen `test.fail` meer). `mfaOntbreekt` is getest met afdwingen aan.                                            |
| S-07 | Laag (informatielek)              | Bij een fout van de AI-dienst kwam de ruwe foutinhoud (status + 200 tekens) in de foutmelding voor de gebruiker.                                                                                             | Code `askAI`.                                                                                    | **Opgelost.** De gebruiker krijgt een gewone zin; de details gaan alleen naar `ai_events`.                                                                                                                                                                                   | tsc, vitest.                                                                                                                                    |
| S-08 | Laag (misbruik/kosten)            | De limiet per gebruiker van de kookhulp zit in het geheugen (per serverinstantie). Testbetalingen en makerabonnementen (abonneren/opzeggen in een lus) hebben geen limiet en maken onbeperkt testrijen.      | Code.                                                                                            | **Open.** Vóór echte betalingen: limiet in de databank (zoals `admin_rate_limits`) per gebruiker en actie. Credits en het maandbudget blijven de harde rem op AI-kosten.                                                                                                     | —                                                                                                                                               |
| S-09 | Laag (integriteit)                | Factuurnummer = aantal + 1 (`volgendNummer`). Twee gelijktijdige aanvragen geven hetzelfde nummer; UNIQUE weigert de tweede.                                                                                 | Code.                                                                                            | **Opgelost in de app (fase 9).** Nummer = hoogste nummer van dit jaar + 1 (niet meer het aantal); bij een UNIQUE-botsing (23505) opnieuw met het volgende nummer, max. 5 keer (`voegFactuurIn`, ook voor campagnefacturen). Een sequence per jaar blijft een optie bij de echte provider; geen migratie nodig. | `factuurnummer.test.ts` (o.a. twee gelijktijdige aanvragen → twee nummers), fase6-premium.spec, fase5-bcc.spec. |
| S-10 | Laag                              | `mijnMakerAbonnees` telt hoogstens 200 abonnees; het aantal en de schatting kloppen daarboven niet.                                                                                                          | Code.                                                                                            | **Opgelost (fase 9).** De lijst toont de 200 nieuwste; het aantal actieve abonnees komt uit een `count`-query (status actief, periode niet voorbij). Bij een telfout: terugval op de lijst. | tsc, fase4-makers.spec (abonneelijst). |
| S-11 | Laag (ontwerp)                    | De rol `content_manager` heeft `partners.manage`: die kan partneraanvragen goedkeuren (= geverifieerde partner).                                                                                             | Rechtenmatrix.                                                                                   | **Opgelost in de app (fase 9).** `content_manager` heeft alleen nog `partners.view`; goedkeuren alleen `admin`/`super_admin`. Gesponsorde inhoud nakijken blijft via Moderatie (`content.manage`). **Rest (databank, voorstel):** de RLS van 0011 laat nog elke `is_admin` partners en campagnes bijwerken (BUG-097); de rollen in RLS volgen pas met het voorstel in `MIGRATIE-VOORSTEL-ROLLEN-RLS.md` (tabel aangevuld met partners.*). Niet uitgevoerd. | `bcc.test.ts`, fase5-bcc.spec (moderator ziet de aanvraag, geen knop). |
| S-12 | Info (toestemming)                | De push-cron keek niet naar een ingetrokken toestemming voor meldingen.                                                                                                                                      | Code.                                                                                            | **Opgelost.** Wie "Meldingen" op het account introk, wordt overgeslagen (na 0025).                                                                                                                                                                                           | tsc.                                                                                                                                            |
| S-13 | Info (sessies)                    | Na "afmelden op andere toestellen" bleef dat andere toestel werken tot het toegangstoken verliep. De app vroeg nooit of de sessie nog bestond.                                                               | E2E `fase8-privacy` (sessies).                                                                   | **Opgelost in de app.** Bij openen en terugkeren één `getUser()`. Bestaat de sessie niet meer, dan meldt dat toestel zich netjes af. **Rest:** PostgREST aanvaardt een JWT tot hij verloopt (Supabase, standaard 1 uur). Kortere JWT-duur is een instelling van de eigenaar. | E2E telefoon + desktop.                                                                                                                         |

## Wat in orde was

- Elke nieuwe serverfunctie vraagt aanmelding. Gebruikersgegevens komen uit het gecontroleerde token (`context.userId`), nooit uit de invoer.
- BCC en moderatie: elke functie loopt via `bewaker()`:
  - vaste eigenaar;
  - rol en recht;
  - alleen-lezen;
  - 120 acties per minuut;
  - auditlog (e-mailadressen niet in de details).
- Partnerfuncties controleren het lidmaatschap en de rol (`partnerWie`). Facturen van een organisatie alleen voor eigenaar en finance (BUG-181).
- Makerfuncties:
  - eigen `fan_id`;
  - geen abonnement op jezelf;
  - de maker ziet alleen voornaam, sinds wanneer en status, nooit bedragen per persoon.
- Testbetalingen weigeren zodra er een echte provider is (`testBetalingGeweigerd`).
- Logs bevatten geen persoonsgegevens: alleen tabelnamen of algemene fouttekst.
- Fase 8 zelf:
  - export en verwijderen filteren strikt op de gebruiker (unittests eisen dat);
  - "AI uit" wordt op de server afgedwongen: kop van het toestel of rij op het account, getest;
  - `wisMijnGebruiksgegevens` wist alleen de eigen rijen.

## Niet getest

- Echte Supabase Auth: echte sessies en `auth.sessions` in productie, TOTP.
- Echte opslag-RLS van `community-fotos` met een echte bucket.
- Gedrag onder gelijktijdige belasting (S-09).

## Aanvulling M5 (2 dec 2026): serverfuncties en routes uit M1–M4

Nagekeken: `vraagFoodloTaalmodel` en `vraagFoodloStand` (M3, `ai.functions.ts`), de linkimport zonder AI en
de testpagina-omleiding (M4, `import.server.ts`, `capture/link-zonder-ai.ts`), de deelmenu-ontvanger
`/api/delen` (M4) en het uitpakken van PDF/Word (`capture/inpakken.ts`). M1 en M2 voegden geen serverfuncties
toe (planner, allergieën en gezin lopen via RLS; zie de migratierepetitie).

| ID | Ernst | Wat | Stand |
|---|---|---|---|
| S-14 | Middel (beschikbaarheid) | `/api/delen` vraagt (bewust) geen aanmelding en pakte PDF/Word-stromen uit **zonder bovengrens**: een "zipbom" van enkele MB kon uitgepakt gigabytes geheugen vragen. Zonder `content-length` (chunked) las `formData()` bovendien alles in. | **Opgelost (M5)**: hoogstens 25 MB per uitgepakte stroom (`pakUit`, test `inpakken.test.ts`), POST zonder lengte wordt doorgestuurd zonder te lezen. Rest: geen snelheidslimiet per IP op `/api/delen` (hosting/WAF). |
| S-15 | Hoog (latent, migraties) — A-059 | Voorstel 0002 trok `EXECUTE` op `is_admin` in, terwijl 0008/0011/0012/0021 `is_admin(auth.uid())` in policies gebruiken: elke query van een gewone gebruiker op 14 tabellen zou falen. | **Opgelost in het voorstel (M5)**: `is_admin` blijft aanroepbaar maar zegt over andere accounts altijd `false`. Bewezen met `migratie-repetitie.mjs` en `rls-beheer.mjs` op alle voorstellen. |
| S-16 | Laag (hygiëne) | `allergeen_woorden` (0010) krijgt via de standaardrechten van Supabase tabelrechten voor anon; RLS staat aan met alleen een leesregel voor authenticated, dus anon kan niets. | Open (P3): later een apart `REVOKE`, niet in het goedgekeurde 0010. |
| S-17 | Info | `vraagFoodloTaalmodel`: aanmelding, zod, `voorAI` op elke tekst, daglimiet per gebruiker (in geheugen, zoals S-08), dagbudget in euro, `metCredits`; veiligheid deterministisch ná het model. Zonder sleutel geen netwerkverkeer. | In orde; echte LLM niet getest (geen sleutel). |
| S-18 | Info | Testpagina-omleiding `*.foodlo.test` werkt alleen als `SUPABASE_URL` een lokaal adres is (127.0.0.1/localhost); pad zonder `..`. Echte links gaan via `veiligeUrl`/`veiligOphalen` (SSRF-bescherming, grootte- en tijdslimiet). | In orde. |

### Afhankelijkheden (alleen gelezen, niets aangepast)
`bun audit` (2 dec 2026; `npm audit` kan niet zonder `package-lock.json`, en die mag er niet komen):
**5 meldingen, alle "high"**: `js-yaml` 4.3.0 (via eslint en de TanStack-build), `nanoid` 3.3.16 en
`source-map-js` 1.2.1 (via vite/postcss, alleen build) en `zod` 3.25.76. **zod 3 is de directe
afhankelijkheid van de app** en valideert de invoer van elke serverfunctie: dat is de enige melding die
invoer van gebruikers op de server raakt (geheugengebruik bij heel grote, begrensde lijsten; de app begrenst
lijsten meestal al met `.max()`). De 4.6.7-kopieën (routergenerator, build) zijn niet kwetsbaar. De andere
vier zijn build- of ontwikkelgereedschap. **Advies:** eerst `zod` naar 4.x (≥ 4.6.6) overzetten (P2; de melding geldt voor elke 3.x), dan `bun audit fix`, op een aparte branch na akkoord (bun.lock verandert dan;
dat mocht in deze missie niet).
