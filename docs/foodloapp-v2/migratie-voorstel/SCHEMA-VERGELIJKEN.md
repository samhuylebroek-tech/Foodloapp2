# Live schema vergelijken met de repository (M10-E) — voor de eigenaar

**Waarom:** vóór er één migratievoorstel op staging of productie komt, moet vaststaan dat het live schema
gelijk is aan wat de repository verwacht. Vooral de drie gezinsfuncties die de app aanroept
(`zoek_gebruiker`, `nodig_gezinslid`, `accepteer_gezin`) staan niet in `supabase/migrations`; hun live
definitie is onbekend (M10-A punt 6, voorstel 0032). Claude heeft **geen** toegang tot de live databank en
vraagt die ook niet. Jij maakt de dump; de vergelijking gebeurt daarna volledig lokaal.

## 1. Dump maken (jij, op je eigen computer)
Alleen de structuur, geen gegevens:
```
supabase db dump --linked --schema public,storage -f schema-live.sql
```
of met PostgreSQL-hulpmiddelen: `pg_dump --schema-only --schema=public --schema=storage … > schema-live.sql`.
Het wachtwoord typ je zelf in je terminal; plak het nooit in een chat of bestand in de repository.
Een dump met gegevens (`COPY`/`INSERT`) wordt herkend: die regels worden genegeerd en nooit getoond.

## 2. Vergelijken (lokaal, geen netwerk)
```
npm install --prefix /tmp/pglite @electric-sql/pglite@0.5.12     # eenmalig, buiten de repo
PGLITE_DIR=/tmp/pglite node scripts/staging/schema-vergelijk.mjs --dump schema-live.sql --rapport /tmp/schema-rapport.md
```
- Standaard verwacht de tool: repo-migraties + basislijn 0002a (productie heeft 0002a al, 11 nov 2026).
- `--met 0009,0010,0027` of `--bundel staging-go`: als die voorstellen op het doel al zouden moeten staan
  (bv. een staging na de repetitie). `--zonder-basislijn`: zonder 0002a.
- Exit 0 = geen verschil met ernst kritiek/hoog; exit 1 = wel (zie rapport); exit 2 = verkeerd gebruik.

## 3. Wat er vergeleken wordt
Tabellen en kolommen (type, NOT NULL, standaardwaarde), RLS aan/uit, constraints (incl. FK en ON DELETE),
indexen, policies (rollen, commando, USING, WITH CHECK), functies (argumenten, SECURITY DEFINER,
search_path, vingerafdruk van de body — de body zelf wordt nooit getoond), triggers en enums. Van het schema
`storage` (beheerd door Supabase) tellen alleen RLS op `storage.objects` en de policies.

Ernst: **kritiek** = rechten/RLS/policy, een SECURITY DEFINER-functie of een van de drie gezinsfuncties, een
ontbrekende tabel; **hoog** = ontbrekende kolom/trigger/constraint, ander type; **info** = extra kolom,
andere standaardwaarde, index.

## 4. Bewijs (alleen PGlite)
`PGLITE_DIR=<map> node tests/staging/schema-vergelijk.mjs` (ook in `tests/rls/alles.mjs`): handgeschreven
dumps in echte `pg_dump`- en `supabase db dump`-opmaak, PGlite-dumps van de repo (0 verschillen), negen soorten
nagebootste afwijkingen (elk gevonden met de juiste ernst), `--met 0032`, dump met gegevens, verkeerd gebruik.
**Niet bewezen:** dat de tool elke opmaak van elke pg_dump-versie leest (getest: opmaak van pg_dump 15 en de
aanhalingstekens van `supabase db dump`). Een onbekende instructie wordt overgeslagen; vergelijk bij twijfel
de tellingen bovenaan het rapport.
