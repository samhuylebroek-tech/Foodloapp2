# Lanceringsplan Foodlo (M10-E, DEEL 12)
Stand: 10 december 2026. Dit is een **plan**: er is niets gelanceerd, gedeployed of gemigreerd. Elke stap met "akkoord" gebeurt pas na een expliciet ja van de eigenaar. Zie ook `PRODUCTIE-CHECKLIST.md` (P1–P20), `RELEASE_PLAN.md` (L1–L10), `MIGRATIE-RUNBOOK.md` en `docs/foodloapp-v2/migratie-voorstel/VOLGORDE.md`.

## 1. Back-up
| Stap | Wie | Status | Wat de eigenaar doet |
|---|---|---|---|
| Supabase-plan met dagelijkse back-up (PITR bij Pro) | eigenaar | WACHT OP TOESTEMMING | plan kiezen |
| Handmatige back-up vlak vóór elke migratiebundel | ontwikkelaar, met akkoord | NOG TE ONTWIKKELEN | akkoord geven, back-up bevestigen in het dashboard |
| Terugzetproef: de back-up één keer terugzetten op een leeg testproject en de app ertegen openen | eigenaar + ontwikkelaar | NOG TE ONTWIKKELEN | leeg testproject aanmaken |
| Opslag (foto's): lijst van buckets (`recipe-photos`, `community-fotos`, later `product-fotos`) meenemen in de back-up | ontwikkelaar | NOG TE ONTWIKKELEN | — |

## 2. Migratieplan
1. **Live schema vergelijken** (eigenaar levert `pg_dump --schema-only`; ontwikkelaar draait `node scripts/staging/schema-vergelijk.mjs --dump <bestand>` lokaal). Uitkomst bepaalt de basislijn. Status: WACHT OP TOESTEMMING.
2. **Staging** (apart project, geen echte gegevens): `node scripts/staging/staging-migratie.mjs --bundel volledige-reeks` eerst droog (plan + SQL), daarna pas met `--uitvoeren --bevestig <staging-ref>`. Het script weigert namen of URL's die op productie lijken. Status: AFGEWERKT EN BEWEZEN op de nep-Management-API en PGlite; WACHT OP TOESTEMMING voor staging.
3. **Volgorde**: zoals `VOLGORDE.md` (0001 … 0036, met 0036 na 0029). Elke bundel één transactie.
4. **Productie**: alleen na een geslaagde staging-run, een back-up (§1) en een schriftelijk akkoord per bundel. Status: WACHT OP TOESTEMMING.

## 3. Terugrolplan
| Situatie | Wat | Wie | Binnen |
|---|---|---|---|
| Migratie faalt halverwege | transactie rolt zelf terug; niets doen, fout melden | ontwikkelaar | meteen |
| Migratie geslaagd, app gedraagt zich fout | `.down.sql` van de laatste bundel in omgekeerde volgorde (op PGlite bewezen: beginstand op 4 gedocumenteerde resten na) | ontwikkelaar, met akkoord | 1 uur |
| Gegevens beschadigd | back-up terugzetten (§1) | eigenaar in het dashboard, ontwikkelaar begeleidt | 4 uur |
| Nieuwe app-versie fout | vorige versie opnieuw publiceren bij de hosting; de app werkt met ontbrekende tabellen/kolommen dankzij de terugval op het toestel | eigenaar | 30 minuten |
| Externe dienst valt uit | niets terugdraaien: de app zegt het eerlijk en werkt zonder (scenario 19, 24) | — | — |

## 4. Testplan
| Laag | Wat | Waar | Status |
|---|---|---|---|
| Unit | vitest, 166 bestanden / 1950 testen | lokaal/CI | AFGEWERKT EN BEWEZEN |
| Databankregels | PGlite `tests/rls/alles.mjs` (55 gevallen: RLS, repetitie, staging-script, schemavergelijking) | lokaal | AFGEWERKT EN BEWEZEN |
| E2E | 25 scenario's + 10 M9-scenario's (`ACCEPTATIE-M10.md`) op telefoon, mobiel-360, mobiel-390, tablet-768, desktop | nep-databank | AFGEWERKT EN BEWEZEN (zie uitkomsten in `ACCEPTATIE-M10.md`) |
| Toegankelijkheid | axe op alle gebruikersroutes, licht en Extra duidelijk 200 % (`a11y-m10e-hoofdroutes`) | nep-databank, 390 px | AFGEWERKT EN BEWEZEN |
| Staging | dezelfde E2E-reeks tegen staging; handmatige rondgang (`MIGRATIE-RUNBOOK.md` §5) | staging | WACHT OP TOESTEMMING |
| Echte toestellen | 2 iPhones, 2 Android-toestellen, VoiceOver/TalkBack, grote tekst, middenklasse-Android voor prestaties | toestellen | EXTERN GEBLOKKEERD |
| Beveiliging | negatieve tests, sleutelscan; externe pentest | lokaal / extern | bewezen lokaal; pentest WACHT OP TOESTEMMING |

## 5. Monitoring (eerste 14 dagen)
- Dagelijks: beheer › fouten (`app_errors`), AI-kosten t.o.v. het dagbudget, aanmeldingen, mislukte imports.
- Alarm: foutpiek (meer dan 20 nieuwe fouten per uur), AI-dagbudget op 80 %, databank boven 80 % van het plan.
- Status: de schermen bestaan en zijn op de nep-databank getest (ONVOLDOENDE GETEST tegen echte data); een externe uptime-meting is NOG TE ONTWIKKELEN (keuze eigenaar, kost).

## 6. Verantwoordelijkheden
| Rol | Wie | Taken |
|---|---|---|
| Beslisser | eigenaar (Sam) | akkoord per migratiebundel, deploy, betaal- en winkelkeuzes, juridische nalezing, sleutels |
| Ontwikkelaar | Claude Code | voorstellen, tests, droge runs, scripts; voert niets uit op staging of productie zonder akkoord |
| Jurist | extern | privacy, voorwaarden, DPA's, storeteksten |
| Support | eigenaar duidt aan | vragen via `/feedback` en e-mail, binnen 2 werkdagen |
| Wachtdienst eerste week | eigenaar + ontwikkelaar | terugrolplan §3 uitvoeren |

## 7. Acceptatiecriteria (alles moet waar zijn vóór "live")
1. Geen open bug met ernst Kritiek of Hoog in `BUG-REGISTER.md` (stand M10-E: BUG-283 Hoog is opgelost; BUG-266 staat op Middel en wacht op akkoord).
2. Volledige regressie groen op de 5 projecten, tsc, vitest, lint-ratchet 0 ✗, build, PGlite `alles.mjs`, `npm run controle-voor-push` — op de branch die gelanceerd wordt.
3. Volledige reeks voorstellen op staging uitgevoerd en teruggedraaid, met back-up en terugzetproef (§1–§3).
4. Live schema vergeleken: 0 kritieke verschillen (`schema-vergelijk.mjs` exit 0).
5. Sleutelscan van de productiebuild: 0 geheimen.
6. Juridische documenten nagelezen en gepubliceerd.
7. Echte toesteltest zonder blokkerende bevinding.
8. Allergie- en dieetregels: alle veiligheidstesten groen (deterministisch, `src/lib/veiligheid.ts`), geen gezondheids- of allergiegegevens naar externe AI.
