# Migratie-runbook Foodlo V2

**Productie valt volledig buiten dit document.** Niets hiervan wordt uitgevoerd vanuit een
Claude-sessie: er is geen toegang en dat blijft zo. Een mens met toegang voert de stappen uit op
een **aparte staging-Supabase**. De voorstellen staan in `docs/foodloapp-v2/migratie-voorstel/`
(nooit in `supabase/migrations/`, wegens de Lovable-synchronisatie).

## Beslissingen van de eigenaar (stand 2 dec 2026)
| Voorstel | Beslissing | Waar |
|---|---|---|
| 0009, 0010, 0027 | **GO, enkel staging**, met back-up en getest terugdraaiplan | staging-Supabase (bestaat nog niet; Sam regelt ze) |
| 0026, 0028 | Nog **geen akkoord** (aanbevolen, raken dezelfde gegevens) | — |
| 0002, 0004, 0006, 0007, 0008, 0011–0025 | Nog **geen akkoord** | — |
| 0001, 0003, 0003b | Ouder, geen akkoord; niet in de repetitie (eigen tests) | — |
| Productie | **Volledig buiten scope** | nooit vanuit een Claude-sessie |

Lovable-AI voor de assistent (`FOODLO_AI_ASSISTENT_LOVABLE`) blijft uit tot akkoord. Sam regelt ook een
AI-sleutel met kostenlimiet voor staging (zie CONFIGURATIE-HANDLEIDING.md). **Er is niets uitgevoerd.**

**Wie keurt goed:** Sam (eigenaar) per voorstel, schriftelijk (in de PR of het beslissingenlogboek).
Uitvoeren doet een mens met toegang tot staging; een Claude-sessie heeft die toegang niet en krijgt ze niet.

## Repetitie op PGlite (lokaal, zonder netwerk) — M5
`tests/rls/migratie-repetitie.mjs` speelt de hele uitrol na op een replica van het huidige schema
(`supabase/migrations` + `drizzle/migrations` + basislijn 0002a) met verzonnen klantgegevens in de
bestaande tabellen (gebruikers, profielen, gezin, recepten, ingrediënten, weekmenu, voorraad, lijst):

1. alle `.up` in volgorde, elk bestand apart (tijd per bestand gelogd);
2. controles: RLS aan op elke nieuwe tabel; elke nieuwe `SECURITY DEFINER`-functie met vaste
   `search_path`; geen schrijf-policy voor anon/public op een nieuwe tabel; **geen enkele bestaande rij
   veranderd of verdwenen** (md5 per rij over de oorspronkelijke kolommen, 57 tabellen);
3. alle `.down` in omgekeerde volgorde → **schema exact gelijk aan de beginstand** (tabellen, kolommen,
   standaardwaarden, constraints, indexen, policies, functies + rechten, triggers, enums, kolom- en
   tabelrechten) en klantgegevens exact gelijk;
4. opnieuw alle `.up` → schema exact gelijk aan na stap 1, bestaande rijen nog steeds ongewijzigd;
5. de RLS-tests met `--met` (rls-recepten, rls-gezin, rls-beheer, rls-gezin-privacy) op de stand **na**
   de repetitie (0002a + up + down + up).

```
PGLITE_DIR=<pglite-map> node tests/rls/migratie-repetitie.mjs                    # alle bundels (~1 min)
PGLITE_DIR=<pglite-map> node tests/rls/migratie-repetitie.mjs --bundel staging-go  # alleen 0009/0010/0027
```

| Bundel | Voorstellen | Resultaat (2 dec 2026, exit 0) |
|---|---|---|
| `staging-go` | 0009 → 0010 → 0027 | 6 nieuwe tabellen, 7 definer-functies; down = beginstand **exact** (1493 regels), opnieuw up = 1648 regels exact |
| `staging-aanbevolen` | 0009 → 0010 → 0026 → 0027 → 0028 | idem; opnieuw up = 1651 regels exact |
| `volledig` | 0008 → … → 0028 | 46 nieuwe tabellen, 40 definer-functies; down = beginstand op 2 bewuste resten na (hieronder) |
| `alle-voorstellen` | 0002, 0004, 0006, 0007, 0008 → … → 0028 | 47 tabellen, 42 functies; 3 bewuste resten |

**Bewuste resten na `.down`** (staan ook in het `.down`-bestand zelf): 0021 laat de opslagbucket
`community-fotos` staan (bestanden worden nooit stil gewist); 0022 laat de ingetrokken schrijfrechten op
`admin_audit_log` ingetrokken (veiliger; RLS liet al niets toe); 0002 laat de enumwaarde `finance` staan
(PostgreSQL kan die niet weghalen). Geen enkele rest in de staging-bundels.

**Gevonden en opgelost door de repetitie (M5):**
- **A-059** — 0002 trok `EXECUTE` op `is_admin` in, maar 0008/0011/0012/0021 gebruiken
  `is_admin(auth.uid())` in hun policies: na 0002 + die voorstellen faalde **elke** query van een gewone
  gebruiker op 14 tabellen (partners, facturen, abonnementen, meldingen …) met "permission denied for
  function is_admin". 0002 houdt de functie nu aanroepbaar, maar ze antwoordt voor andere accounts altijd
  `false` (S7: niets verklappen). Test: `rls-beheer.mjs` met alle voorstellen (0 afwijkingen).
- 0002.down liet een los kolomrecht `UPDATE (message)` op `feedback` achter; nu exact terug.
- Ter info (geen fout): `allergeen_woorden` (0010) heeft tabelrechten voor anon via de standaardrechten
  van Supabase; RLS staat aan en er is alleen een leesregel voor authenticated, dus anon kan niets.
  Opschonen kan later met een apart `REVOKE` (P3), niet in het goedgekeurde 0010.

## Volgorde en afhankelijkheden van alle voorstellen
| Voorstel | Vereist | Raakt bestaande tabellen | RLS-wijziging |
|---|---|---|---|
| 0002a | lege databank (alleen nieuwe omgevingen) | recipes, storage | ja (basislijn) |
| 0002 | — | policies van 22 beheer-/telemetrietabellen, feedback, is_admin | ja |
| 0004 | app met `eigen_weekmenu()` eerst | profiles (kolomrecht) | ja |
| 0006 | — | — | nieuwe tabel |
| 0007 | — | pantry_items (kolom) | nee |
| 0008 | — | — | nieuwe tabellen |
| 0009 | — | — | nieuwe tabel |
| 0010 | groups, group_members, meal_plan, recipes, recipe_ingredients | — | nieuwe tabellen |
| 0011 | 0008 | — | nieuwe tabellen |
| 0012 | 0011 | — | nieuwe tabellen |
| 0013–0016 | — | — | nieuwe tabellen |
| 0017 | — | — | nieuwe tabellen |
| 0018 | — | shopping_items-policy | ja |
| 0019 | — | — | nieuwe tabel |
| 0020 | — | pantry_items (kolom) | nee |
| 0021 | 0008 (0017 optioneel) | storage (bucket) | nieuwe tabellen |
| 0022 | 0008, 0011, 0012, 0021 | admin_audit_log (rechten), platform_settings (rij) | ja |
| 0023 | 0011, 0012, 0022 | — | nieuwe tabellen |
| 0024 | — | — | nieuwe tabellen |
| 0025 | — | functie groep_recht (BUG-164) | ja |
| 0026 | 0010 | allergeen_woorden (rijen) | nee |
| 0027 | 0010 | — | nieuwe tabel + functies |
| 0028 | 0009, 0010 | maaltijd_veilig_voor | functie |

## Staging: 0009, 0010, 0027

Akkoord eigenaar (2 dec 2026): GO voor 0009, 0010 en 0027, **enkel op staging**, met back-up en
getest terugdraaiplan. De staging-omgeving bestaat nog niet: alles hieronder is voorbereid, niets is
uitgevoerd.

### 0. Vooraf (eenmalig)
1. Maak een apart Supabase-project "foodlo-staging" (eigen URL en sleutels; nooit de
   productiesleutels). Zet de sleutels alleen in de omgevingsinstellingen van de staging-app,
   nooit in de repository of in een chat.
2. Bouw het basisschema. **Sinds M8 met één commando** (§1c hieronder):
   `--opbouwen` voert op een leeg project uit: aanvulling (rol `sandbox_exec`) →
   `supabase/migrations/` → brug `inspiration_*` (BUG-011) → **`drizzle/migrations/`** →
   `0002a_basislijn_recepten_fotos.up.sql` → bucket `recipe-photos`. Let op: vóór M8 stond hier
   alleen `supabase/migrations` + 0002a; dat volstaat **niet** (`groups`, `group_members` en 28 andere
   tabellen staan in `drizzle/migrations`, de inspiratietabellen nergens, de bucket nergens).
   Gebruik **verzonnen** testgebruikers (geen productiegegevens, geen kopie van productie).
3. Controleer dat `groups`, `group_members` (met kolom `status`), `meal_plan`, `recipes` en
   `recipe_ingredients` bestaan: 0010 heeft ze nodig.

### 1. Lokale controle vóór staging (PGlite, geen netwerk)
```
PGLITE_DIR=<pglite-map> node tests/rls/huishouden-voeding.mjs   # 0009 + 0010
PGLITE_DIR=<pglite-map> node tests/rls/lid-koppelen-0027.mjs    # 0027 (20/20)
PGLITE_DIR=<pglite-map> node tests/rls/migratie-repetitie.mjs --bundel staging-go  # heen, terug, heen
PGLITE_DIR=<pglite-map> node tests/rls/alles.mjs                # alles, ook heen+terug
```
Alle vier exit 0. Anders: stoppen.

### 1a. Met Claude uitvoeren (script, M7)
Stappen 1b, 3, 4 en 6 zitten in één script dat Claude (of jij) kan starten zodra er een staging-project
is. **Voorbereid en getest tegen een nep-API; nog nooit tegen een echte dienst gedraaid.**

```
node scripts/staging/staging-migratie.mjs --project-ref <ref>                # droog: toont het plan
SUPABASE_ACCESS_TOKEN=… node scripts/staging/staging-migratie.mjs --project-ref <ref> --uitvoeren
```

Wat het script doet (via de Supabase Management API, `POST /v1/projects/{ref}/database/query`):
1. weigert zonder `--project-ref`, bij een gekend productieproject (uit `supabase/config.toml`,
   `.env.example` en de Supabase-client; de waarde wordt nooit getoond), bij een projectnaam zonder
   "staging", bij een andere API dan `api.supabase.com` en bij een rapport in de repository;
2. **droog is de standaard**: geen enkel netwerkverzoek, alleen het plan;
3. met `--uitvoeren`: vereisten controleren (basisschema aanwezig, bundel nog niet) → schema-afdruk
   vóór → `0009 → 0010 → 0027` up → de controles van stap 4 → down in omgekeerde volgorde →
   afdruk vergelijken met vóór (**moet leeg zijn; anders stopt het en doet het géén tweede up**) →
   opnieuw up → controles → afdruk gelijk aan de eerste up;
4. schrijft een Markdown-rapport **buiten** de repository (standaard in `/tmp`, alleen leesbaar voor
   jou) en eindigt met exit 0 (geslaagd), 1 (controle faalde, zie rapport) of 2 (geweigerd).

Het token (een persoonlijk toegangstoken van Supabase, Account › Access Tokens) zet je **alleen in je
eigen terminal**, nooit in een bestand of chat; het script toont het nooit en verbergt het ook in
foutmeldingen. Een Claude-sessie heeft dat token niet en vraagt er niet om.

**Wie mag het starten:** alleen na de back-up van stap 2 en met het schriftelijke akkoord van Sam
voor dit project. Daarna blijft stap 5 (handmatige controle in de app) nodig.

Test zonder netwerk (18 controles in 11 gevallen, o.a. productieref geweigerd, naam zonder "staging" geweigerd na één
projectvraag, token nergens in uitvoer of rapport, een `.down` die iets laat staan → stop):
```
PGLITE_DIR=<pglite-map> node tests/staging/staging-migratie.mjs
npx vitest run tests/staging                         # de pure veiligheidsregels
```

### 1c. Leeg staging-project volledig opbouwen (M8, `--opbouwen`)
Voor een **nieuw, leeg** project "foodlo-staging" (gids voor Sam: `LIVE-TESTVERSIE.md`). Eén commando
doet stap 0.2, 0.3 en daarna §1a (bundel heen, terug, heen):

```
node scripts/staging/staging-migratie.mjs --project-ref <ref> --opbouwen              # droog: plan (67 bestanden)
SUPABASE_ACCESS_TOKEN=… node scripts/staging/staging-migratie.mjs --project-ref <ref> --opbouwen --uitvoeren
```

1. Zelfde weigeringen als §1a (ref verplicht, geen productieref, naam met "staging", alleen
   `api.supabase.com`, rapport buiten de repo, token nooit getoond).
2. **Weigert (exit 2, niets gewijzigd)** als `public` al tabellen of eigen functies heeft
   (functies van extensies tellen niet), of als de bucket `recipe-photos` al bestaat.
3. Voert elk bestand apart uit, in deze volgorde (`opbouwBestanden()` in `scripts/staging/veiligheid.mjs`):
   `scripts/staging/basis/00-supabase-aanvulling.sql` (rol `sandbox_exec`, NOLOGIN; drizzle 0019
   geeft die rol rechten) → `supabase/migrations/*.sql` (op naam) →
   `scripts/staging/basis/10-inspiratie-tabellen.sql` (BUG-011: vorm uit `types.ts`, met de twee
   vreemde sleutels; leesregels komen uit drizzle 0046) → `drizzle/migrations/*.sql` (op naam) →
   `0002a` → `scripts/staging/basis/90-opslag-buckets.sql` (`recipe-photos`, privé, 10 MB, alleen
   afbeeldingen; `community-fotos` hoort bij 0021 en wordt **niet** aangemaakt).
4. Basiscontroles: alle 52 tabellen uit de migraties bestaan; RLS aan op elke tabel in `public`;
   kernfuncties (`has_share`, `groep_recht`, `samen_in_groep`, `is_admin`, `handle_new_user`); trigger
   op `auth.users` (nieuw account → profiel); 0002a-regels voor recepten en foto's; bucket privé.
5. Daarna §1a: 0009 → 0010 → 0027 heen, runbookcontroles, terug (exact gelijk), heen.
6. **Stopt bij het eerste falende bestand** (exit 1); het rapport zegt welk bestand en waarom. Het
   project is dan half opgebouwd: verwijderen en een nieuw leeg project maken (het script bouwt nooit
   verder op een niet-leeg project).

Bekende onzekerheden op een echte Supabase (niet te testen zonder project): drizzle 0018 maakt
`pg_cron` (schema `pg_catalog`) en `pg_net` aan — op Supabase toegestaan, maar nooit vanuit dit script
uitgeprobeerd; drizzle 0019 geeft `sandbox_exec` rechten op tabellen in `cron`, wat afhangt van de rechten
van de rol `postgres` op dat schema. Faalt een van beide, dan stopt het script bij dat bestand.

Test zonder netwerk (23 controles): `PGLITE_DIR=<pglite-map> node tests/staging/staging-opbouwen.mjs`
(leeg → opbouwen → 58 tabellen met RLS, policies, functies, nieuw account → profiel, RLS op recepten en
foto's; schema = RLS-replica + bundel op 4 bewuste verschillen bij `inspiration_*` na; nogmaals opbouwen
geweigerd; alleen een bucket → geweigerd; ontbrekend `pg_cron` → stop bij 0018). Ook in `tests/rls/alles.mjs`.

### 1b. Terugdraaiplan testen op staging zelf (vóór gebruikers erbij komen)
Na stap 3 hieronder, op staging en met de verzonnen testaccounts: voer de `.down` in omgekeerde
volgorde uit, controleer dat de app terugvalt op "Alleen op dit toestel (wacht op activatie)" zonder
fout, en voer daarna de `.up` opnieuw uit. Vergelijk het schema vóór en na met
`pg_dump --schema-only --schema=public` (diff moet leeg zijn). Pas dan is het terugdraaiplan "getest".

### 2. Back-up
- Staging: Database → Backups → handmatige back-up, **of** `pg_dump --schema=public
  --schema=auth -Fc` naar een bestand buiten de repository. Noteer tijdstip en bestandsnaam.
- Test het terugzetten één keer op een wegwerpdatabank (`pg_restore --clean`) vóór stap 3.

### 3. Volgorde (elk bestand is één transactie: BEGIN … COMMIT)
| Stap | Bestand | Vereist | Wat |
|---|---|---|---|
| 1 | `0009_persoonlijke_voeding.up.sql` | basisschema | eigen allergieën/dieet op het account, alleen de eigen rij leesbaar |
| 2 | `0010_huishouden_leden.up.sql` | groups, group_members, meal_plan, recipes, recipe_ingredients | gezinsleden (ook zonder account), lid_voeding, mee-eters, `maaltijd_veilig_voor` |
| 3 | `0027_lid_koppelen.up.sql` | 0010 | gezinsprofiel koppelen aan een account, alleen met akkoord van dat account |

Aanbevolen, **apart akkoord nodig** (raakt dezelfde gegevens):
- `0026_allergeen_woorden_samengesteld.up.sql` (na 0010): verborgen allergenen (pesto, praliné …)
  ook in de servercheck.
- `0028_voeding_sync.up.sql` (na 0009 en 0010): de servercheck leest voor een gezinslid mét
  account ook diens eigen allergieën (alleen waar/onwaar, nooit welke), en `bijgewerkt_op` komt
  van de databankklok (betere conflictherkenning tussen toestellen). Zonder 0028 geeft de server
  "veilig" voor een gezinslid dat zijn allergie alleen op zijn eigen account zette.
  Test: `tests/rls/voeding-sync-0028.mjs` (15/15).

### 4. Controles achteraf (databank)
In de SQL-editor van staging:
```sql
select to_regclass('public.persoonlijke_voeding'), to_regclass('public.huishouden_leden'),
       to_regclass('public.lid_voeding'), to_regclass('public.maaltijd_eters'),
       to_regclass('public.lid_koppelingen');                         -- geen NULL
select relname, relrowsecurity from pg_class
 where relname in ('persoonlijke_voeding','huishouden_leden','lid_voeding','maaltijd_eters','lid_koppelingen');
                                                                     -- overal true
select proname, prosecdef from pg_proc
 where proname in ('maaltijd_veilig_voor','stel_lid_koppeling_voor','aanvaard_lid_koppeling');
                                                                     -- prosecdef = true
```
Met twee verzonnen testaccounts (A en B, zelfde gezin) via de app of de REST-API met hun eigen
sessie: B leest **geen** rij van A in `persoonlijke_voeding`; B leest `lid_voeding` van een lid
alleen als `delen_met_gezin` aan staat.

### 5. Handmatige controle in de app (staging-build, telefoon + desktop)
1. Account A, toestel 1: Instellingen › Mijn allergieën en voorkeuren → "Noten" → Bewaren →
   "Ja, bewaar op mijn account". Het label wordt **"Op al je toestellen"**.
2. Account A, toestel 2 (andere browser): zelfde scherm toont "Noten" en "Op al je toestellen";
   Week › gerecht toevoegen: pasta met hazelnootpesto staat geblokkeerd; receptdetail en
   kookstand waarschuwen.
3. Toestel 2: "Sesam" erbij en bewaren terwijl toestel 1 tegelijk "Vis" bewaart → melding
   "We hebben beide samengevoegd"; daarna staan Noten, Sesam en Vis op beide toestellen.
4. Gezin: lid zonder account met allergie toevoegen (toestemming verplicht); B ziet "past niet"
   zonder reden.
5. 0027: A stelt koppeling voor aan B; B aanvaardt; het profiel staat er één keer, allergie blijft.
6. Instellingen › Mijn gegevens downloaden bevat `persoonlijke_voeding`, `lid_voeding`;
   account verwijderen laat geen rij achter (`tests/rls/account-verwijderen.mjs` dekt dit lokaal).

### 6. Terugdraaien (omgekeerde volgorde, elk één transactie)
```
0028_voeding_sync.down.sql          (alleen als 0028 liep)
0027_lid_koppelen.down.sql
0026_allergeen_woorden_samengesteld.down.sql  (alleen als 0026 liep)
0010_huishouden_leden.down.sql
0009_persoonlijke_voeding.down.sql
```
Gevolg: accountkopieën van allergieën en gezinsleden verdwijnen (de bedoeling); de app valt
automatisch terug op het toestel ("Alleen op dit toestel (wacht op activatie)"), zonder fout.
Lukt terugdraaien niet: back-up uit stap 2 terugzetten. Lokaal bewezen: elke PGlite-test hierboven
doet heen + terug.

### 7. Wat de app daarna anders doet (A-035)
De app-code is al klaar (M2) en kijkt zelf of de tabel bestaat (`isOntbrekendeTabel`):
- "Mijn allergieën en voorkeuren" toont **"Op al je toestellen"** in plaats van
  "Alleen op dit toestel (wacht op activatie)"; Instellingen toont hetzelfde.
- Eerste keer: wat op het toestel staat, gaat pas naar het account **na toestemming**. Staat er op
  een toestel meer dan op het account, dan kiest de gebruiker ("Ook op mijn account zetten" /
  "Hier weghalen"). Nooit stil overschrijven.
- Een tweede toestel haalt de allergieën op bij openen, bij terugkeren naar de app en elke
  2 minuten; de schermen tekenen dan opnieuw. Zonder internet geldt de laatst bekende kopie.
- Gelijktijdige wijziging: allergieën samengevoegd (unie) met melding.
- Gezinsleden zonder account en hun allergieën staan op het gezin in plaats van op het toestel.

A-035 gaat pas naar **VERIFIED** als stap 5 op staging slaagt. Tot dan: FIXED in app-code.
