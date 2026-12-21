# Migratievoorstellen — volgorde, afhankelijkheden, risico en terugdraaien (M10-E)

> **Niets hiervan is uitgevoerd** — niet op productie, niet op staging (er is nog geen staging).
> Alles hieronder is bewezen op **PGlite** (PostgreSQL in WebAssembly) bovenop de repo-migraties
> (`supabase/migrations` + `drizzle/migrations`) + basislijn `0002a`. Dat bewijst de SQL en de volgorde,
> **niet** dat het live schema gelijk is aan de repo (zie "Vóór een echte stagingrun").

## Bewijs (10 dec 2026, branch `claude/sleepy-euler-eghoc3`)
| Wat | Commando | Uitkomst |
|---|---|---|
| Hele reeks 0001 … 0038 heen, alle downs omgekeerd, opnieuw heen; schema- en gegevensvergelijking; RLS-tests op de eindstand | `PGLITE_DIR=<map> node tests/rls/migratie-repetitie.mjs --bundel volledige-reeks` | exit 0 |
| Zelfde reeks via het staging-script tegen een **nep**-Management API (droog, weigeringen, echte run, tweede run stopt) | `PGLITE_DIR=<map> node tests/staging/staging-migratie.mjs` | exit 0 |
| Alle RLS-/voorstel-tests samen | `PGLITE_DIR=<map> node tests/rls/alles.mjs` | exit 0 |
| Live schema vergelijken met de repo (tool, getest met PGlite-dumps) | `node scripts/staging/schema-vergelijk.mjs --dump <bestand>` | zie `SCHEMA-VERGELIJKEN.md` |

## De botsing 0001 ↔ 0029 (`stores`) — opgelost in de voorstellen
- **Vroeger:** 0001 en 0029 maakten allebei `public.stores`. In volgorde liep `up` wel (0029 gebruikt
  `IF NOT EXISTS`), maar het resultaat was een mengvorm: `group_id … ON DELETE CASCADE` uit 0001 (gezin weg =
  winkels weg, tegen de belofte van 0029 in), twee `updated_at`-triggers, geen standaard-eigenaar; en
  `0029.down` faalde (`cannot drop table stores because other objects depend on it`). `0001.down` wiste ook de
  winkels van 0029.
- **Nu:** 0029 is de enige eigenaar van `stores`. 0001 = sjablonen, productvoorkeuren, extra velden op een
  boodschap, bucket `product-fotos`. Nieuw voorstel **0036** = de `store_id`-verwijzingen (boodschap,
  geschiedenis, sjabloonregel, productvoorkeur) + `kleur`/`loyalty_store_slug` op `stores`; 0036 stopt met een
  duidelijke fout als 0001 of 0029 ontbreekt.
- Gevolg voor de app: geen. De app gebruikt `stores` (0029) en controleert eerst of de tabel bestaat; 0001 en
  0036 worden door de app (nog) niet gebruikt.

## Volgorde en afhankelijkheden
Uitvoeren op nummer (0003 vóór 0003b); terugdraaien in **omgekeerde** volgorde. "RLS" = wijzigt rechten
(vraagt volgens CLAUDE.md tests, terugdraaiplan en uitdrukkelijk akkoord). Status: **H** = wacht op toestemming
eigenaar; **H (GO staging)** = eigenaar gaf op 2 dec 2026 GO voor staging alleen.

| # | Voorstel | Vereist | RLS | Risico bij uitvoeren | Terugdraaien (wat gaat verloren) | Status |
|---|---|---|---|---|---|---|
| 0002a | basislijn recepten/foto's | repo-migraties | ja | **Alleen nieuwe omgevingen**; productie heeft dit al (eigenaar 11 nov) | herstelt te ruime regels | n.v.t. productie |
| 0001 | sjablonen, productvoorkeuren, merk/variant/foto/afgevinkt | repo (`in_groep`, `loyalty_stores`, `update_updated_at_column`) | ja (nieuwe tabellen) | laag, additief; bucket `product-fotos` | sjablonen/voorkeuren/extra velden weg; **bucket blijft** (eerst leeg via Storage-API) | H |
| 0002 | beheerrechten, feedback, `is_admin`, rol finance | repo | **ja** | middel: beheerscherm verandert | heropent BUG-097/105/106; enumwaarde `finance` blijft | H |
| 0003 | bewaartermijnen telemetrie | repo (pg_cron op Supabase) | nee | gewiste rijen zijn echt weg (doel) | alleen functie/planning weg; gewiste rijen komen niet terug | H (termijnen kiezen) |
| 0003b | bewaartermijnen inhoud/contact | 0003 | nee | idem | idem | H |
| 0004 | weekmenuvoorkeuren privé (BUG-119) | repo | **ja** (kolomrecht) | laag | BUG-119 terug | H |
| 0006 | feedback op voorstellen | repo | ja | laag | reacties weg | H |
| 0007 | houdbaarheid voorraad | repo | nee | laag | datums weg | H |
| 0008 | makers, publiceren, volgen, community | `is_admin` (repo) | ja | middel (openbare inhoud) | makerprofielen, publicaties, volgers weg | H |
| 0009 | persoonlijke voeding (allergie, art. 9) | repo | ja | **hoog-gevoelig** (gezondheid) | accountkopie weg; toestel blijft | **H (GO staging)** |
| 0010 | gezinsleden, mee-eters, `maaltijd_veilig_voor` | gezinstabellen (repo) | ja | **hoog-gevoelig** | leden/voorkeuren weg | **H (GO staging)** |
| 0011 | partners, campagnes, gesponsord | 0008 | ja | middel (externe partijen) | alles van partners weg; eerst 0012.down | H |
| 0012 | premium, testfacturen | 0011 | ja | testmodus | testabonnementen/-facturen weg | H |
| 0013 | planprofiel, vereisten | repo | ja | laag | terug naar toestel | H |
| 0014 | budget per week | repo | ja | laag | terug naar toestel | H |
| 0015 | kookmomenten | repo | ja | laag | terug naar toestel | H |
| 0016 | suggestie-instellingen | repo | ja | laag | terug naar toestel | H |
| 0017 | samenwerking (toewijzen, meldingen, log) | repo | ja | middel (gezin) | terug naar toestel | H |
| 0018 | kijker op gezinslijst (BUG-163) | repo | **ja** | middel | lek BUG-163 terug, geen gegevens weg | H |
| 0019 | restjes | repo | ja | laag | terug naar toestel | H |
| 0020 | voorraadplek | repo | nee | laag | plekken weg | H |
| 0021 | makerabonnement (test), community | 0008 (0017 optioneel) | ja | testmodus | testabonnementen weg; **bucket `community-fotos` blijft** | H |
| 0022 | Business Control Center (test) | 0008, 0011, 0012, 0021 | ja | testmodus | auditrechten blijven ingetrokken (bewust) | H |
| 0023 | premiumbeheer (test) | 0011, 0012, 0022 | ja | testmodus | catalogus weg | H |
| 0024 | AI-gebruik per dag, testmandjes | repo | ja | laag | terug naar toestel | H |
| 0025 | privacy, toestemmingen, BUG-164 | repo | **ja** | middel | BUG-164 terug | H |
| 0026 | verborgen allergenen (server) | 0010 | nee | laag | rijen van 0026 weg | H |
| 0027 | gezinsprofiel koppelen | 0010 | ja | middel | voorstellen-tabel weg | **H (GO staging)** |
| 0028 | voeding sync naar servercheck | 0009, 0010 | ja | middel | functie terug naar 0010 | H |
| 0029 | winkels (`stores`) | repo | ja | laag | winkels op account weg; eerst 0036.down | H |
| 0030 | eigen prijzen | repo | ja | laag (nooit publiek) | eigen prijzen weg | H |
| 0031 | makerprofiel, statistiek | 0008 (0015 optioneel) | ja | middel (foto's) | links/foto's/totalen weg; bestanden eerst via Storage-API | H |
| 0032 | gezinsuitnodigingsfuncties reproduceerbaar | repo (`in_groep`) | functies | **live definitie onbekend** (zie hieronder) | exact de drizzle-tekst terug | H |
| 0033 | likes | 0008 | ja | laag | likes weg | H |
| 0034 | wie kookt | 0010 | ja | laag | keuze kok weg | H |
| 0035 | populair | 0008, 0033 | functie | laag | functie weg, likes blijven | H |
| 0036 | winkelkoppeling (store_id, kleur) | **0001 én 0029** | nee | laag | koppelingen weg; winkels en sjablonen blijven | H |
| 0037 | gedeelde rem (`rem_tellers`, `rem_neem`) — M11 | repo | nee (alleen service_role) | laag | tabel + functies weg; app valt terug op geheugenrem | H |
| 0038 | orakels dicht (BUG-266), `zoek_gebruiker` alleen volledig e-mail of @naam — M11 | **0032 én 0037** | functies | middel (zoeken op naam valt weg = beslissing) | omhullingen weg, originelen terug naar public, `zoek_gebruiker` = tekst 0032 | H |

Bewuste resten na alle downs (in de `.down`-bestanden uitgelegd, in de test als uitzondering benoemd):
enumwaarde `admin_role.finance` (0002), ingetrokken schrijfrechten op `admin_audit_log` (0022), buckets
`product-fotos` (0001) en `community-fotos` (0021).

## Bundels in het staging-script
- `staging-go` (standaard): 0009 → 0010 → 0027 — de enige bundel met GO van de eigenaar (staging alleen).
- `volledige-reeks`: alles hierboven behalve 0002a (die zit in `--opbouwen`). **Geen GO.** Standaard droog;
  echt uitvoeren vraagt `--uitvoeren --bevestig <project-ref>` en weigert: een gekende productieref, een ref die in
  `SUPABASE_URL`/`VITE_SUPABASE_URL`/`DATABASE_URL`/… van je omgeving staat, een projectnaam zonder "staging" of
  met "prod"/"live", een niet-leeg doel voor `--opbouwen`, een doel waarop al een voorstel staat.

## Vóór een echte stagingrun (eigenaar)
1. Apart Supabase-project "foodlo-staging" (geen klantgegevens), back-up-instelling aan.
2. Live schema van productie vergelijken met de repo: `pg_schema-only`-dump (door de eigenaar gemaakt, zie
   `SCHEMA-VERGELIJKEN.md`) → `node scripts/staging/schema-vergelijk.mjs --dump <bestand>`. Afwijkingen eerst
   verklaren (vooral `zoek_gebruiker`, `nodig_gezinslid`, `accepteer_gezin`, BUG-011-volgorde).
3. Pas daarna: droge run lezen, schriftelijk akkoord, dan pas `--uitvoeren`.
