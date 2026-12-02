# Autonome voltooiingsmissie Foodlo V2 — voortgang

Branch `claude/sleepy-euler-eghoc3` (draft-PR #1, nooit mergen). Alles getest tegen de nep-databank
(`npm run demo`); geen migratie uitgevoerd, geen echte sleutels, betalingen of AI.

## Modules
| Onderdeel | Stand | Commits |
|---|---|---|
| **M1 — Kernketen nieuwe gebruiker** | **Af** (2026-12-01/02) | 06580fa, 942fb5b, 96b05de, 8c4cbcf + afronding |
| M2 — Allergieën persistent en gesynchroniseerd | Open | — |
| M3–M5 | Open | — |

### M1 in het kort
- **Startcatalogus (A-018)**: 66 eigen recepten, statisch in de app (`src/lib/startcatalogus-data.ts`),
  zichtbaar in Ontdek naast `inspiration_recipes`. Labels glutenvrij/notenvrij/snel/budget berekend.
- **Planner uit drie bronnen (A-001)**: kookboek (+3 voorrang), gevolgde makers (+1, na 0008),
  catalogus. Zelfde harde filters; kopie naar het kookboek bij bewaren (ongedaan maken haalt ze weg).
  Mee-eter met account zonder leesbare voorkeuren → die dag alleen eigen recepten.
- **Seizoen/weer en variatie (A-009)**: koude gerechten −6 in de winter of ≤ 10 °C; eiwit/keuken niet
  twee dagen na elkaar; hoogstens twee soepen/salades; "Ander voorstel" geeft echt een andere week.
- **Lijst volgt het menu (beslissing 5, A-027)**: automatisch met ongedaan maken; instelling "eerst vragen".
- **Namen (beslissing 3, A-031)**: "Recepten" in de onderbalk, "Mijn kookprofiel". Voorraad = tab in Recepten.
- **Je eerste week (A-039/A-040)**: welkom → 5 schermen → voorstel (7 dagen vanaf vandaag) → bewaren →
  lijst → Vandaag. Gasten per dag in "Stel je week samen".
- **Dubbel gezinslid (A-036)**: duidelijke melding; koppelen via voorstel 0027 (RLS, akkoord nodig).

## Audit-ID's
| ID | Stand | Test |
|---|---|---|
| A-001 | VERIFIED | planner/bronnen.test, nieuwe-gebruiker-volledig.spec |
| A-018 | VERIFIED | startcatalogus.test, veiligheid.spec |
| A-009 | VERIFIED | planner/bronnen.test |
| A-027 | VERIFIED | lijst-sync.test, kringloop/lijst/weekmenu-lijst.spec |
| A-031 | VERIFIED | navigatie, vandaag, voorraad, personas.spec |
| A-036 | FIXED (melding); koppelen OPEN tot 0027 | gezin-dubbel.test, E2E, lid-koppelen-0027.mjs |
| A-039 | VERIFIED | nieuwe-gebruiker-volledig.spec, verbeteringen-start.spec |
| A-040 | VERIFIED | verbeteringen-start.spec, planner/bronnen.test |
| A-049 (nieuw) | VERIFIED — voorstel wachtte niet op de gezinsleden (BUG-211, veiligheid) | nieuwe-gebruiker-volledig.spec |
| A-050 (nieuw) | OPEN — Gezin bij 200 % tekst breekt namen (BUG-213, bestond al) | — |

## Testresultaten (echte aantallen, M1)
- tsc 0 fouten; vitest 112 bestanden / 1365 tests groen; lint-ratchet 0 ✗.
- PGlite `tests/rls/alles.mjs` 40/40 (nieuw: lid-koppelen-0027.mjs 20/20).
- E2E `nieuwe-gebruiker-volledig.spec` (keten + 4 scenario's + A-036): telefoon, desktop, mobiel-360 groen.
- Volledige E2E desktop: 378 geslaagd, 0 mislukt, 59 overgeslagen (34,1 min).
- kwaliteit-20 op 5 projecten: 95/100, test 1 aangepast (BUG-212) en daarna 5/5.
- Gerichte regressie telefoon + desktop (planner, lijst, onboarding, gezin, navigatie …): groen.
- Schermen zelf bekeken op 390 px licht en "Extra duidelijk" 200 %: horizontaal scrollen in
  "Je eerste week" gevonden en opgelost; te veel soep in de week gevonden en opgelost.

## Externe integraties
| Dienst | Stand |
|---|---|
| Catalogus | Werkt (statisch) |
| Makers in de planner | Technisch klaar; actief na migratie 0008 |
| Gezinsprofielen in de onboarding | Technisch klaar; actief na 0010 (tot dan op het toestel) |
| Profiel koppelen | Voorstel 0027 (RLS), wacht op akkoord |

## Beperkingen, schuld en risico's
- Kolomstandaard `profiles.onboarding_klaar` in productie aangenomen als `false` (niet nagekeken, N-2).
- Ideeën uit de tabel `inspiration_recipes` tellen (nog) niet mee als plannerkandidaat; alleen de statische catalogus.
- Lijstinstelling, aanvulschakelaar en kennismaking staan op het toestel (geen migratie).
- Telefoonbrede volledige E2E-run niet herhaald in M1 (alleen gerichte specs); WebKit niet beschikbaar.
