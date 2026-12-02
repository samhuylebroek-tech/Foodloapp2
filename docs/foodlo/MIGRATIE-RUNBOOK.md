# Migratie-runbook Foodlo V2

**Productie valt volledig buiten dit document.** Niets hiervan wordt uitgevoerd vanuit een
Claude-sessie: er is geen toegang en dat blijft zo. Een mens met toegang voert de stappen uit op
een **aparte staging-Supabase**. De voorstellen staan in `docs/foodloapp-v2/migratie-voorstel/`
(nooit in `supabase/migrations/`, wegens de Lovable-synchronisatie).

## Staging: 0009, 0010, 0027

Akkoord eigenaar (2 dec 2026): GO voor 0009, 0010 en 0027, **enkel op staging**, met back-up en
getest terugdraaiplan. De staging-omgeving bestaat nog niet.

### 0. Vooraf (eenmalig)
1. Maak een apart Supabase-project "foodlo-staging" (eigen URL en sleutels; nooit de
   productiesleutels). Zet de sleutels alleen in de omgevingsinstellingen van de staging-app,
   nooit in de repository of in een chat.
2. Bouw het basisschema: `supabase/migrations/` in volgorde, dan
   `0002a_basislijn_recepten_fotos.up.sql` (alleen nodig op een lege databank). Gebruik
   **verzonnen** testgebruikers (geen productiegegevens, geen kopie van productie).
3. Controleer dat `groups`, `group_members` (met kolom `status`), `meal_plan`, `recipes` en
   `recipe_ingredients` bestaan: 0010 heeft ze nodig.

### 1. Lokale controle vóór staging (PGlite, geen netwerk)
```
PGLITE_DIR=<pglite-map> node tests/rls/huishouden-voeding.mjs   # 0009 + 0010
PGLITE_DIR=<pglite-map> node tests/rls/lid-koppelen-0027.mjs    # 0027 (20/20)
PGLITE_DIR=<pglite-map> node tests/rls/alles.mjs                # alles, ook heen+terug
```
Alle drie exit 0. Anders: stoppen.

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
