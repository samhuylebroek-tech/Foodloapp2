# Foodlo publiceren — stappenplan voor de eigenaar

Dit is het startpunt. Elke stap verwijst naar het document met de details.
Claude publiceert niets zelf en voert niets uit op een echte databank. Dat doe jij,
of iemand die jij aanduidt, in deze volgorde.

## Vooraf: wat er klaar is
- **Alle code staat op de branch `claude/sleepy-euler-eghoc3`.** Ze komt via een pull request in `v2/dev`.
- **De volledige testronde slaagt.** Die bestaat uit:
  - de controles op GitHub (unit, databankregels, schermen en E2E op 5 schermformaten);
  - de lokale regressie.
- **De databankvoorstellen 0001–0038 zijn alleen op een nep-databank getest (PGlite).**
  - Ze zijn heen-terug-heen gedraaid en de volledige reeks is groen.
  - Ze zijn **nog nooit op een echte databank uitgevoerd.**

## Stap 1 — Samenvoegen in v2/dev
Geef Claude in het gesprek uitdrukkelijk "ja" om de pull request samen te voegen in `v2/dev`.

## Stap 2 — Back-up van productie
Maak in Supabase een volledige back-up van de productiedatabank en controleer dat je hem kan terugzetten.
Zie `LANCERINGSPLAN.md` §1.

## Stap 3 — Proefdraaien op een aparte testomgeving (staging)
1. Maak een nieuw Supabase-project. Er moet "staging" in de naam staan. Zet er geen echte klantgegevens in.
2. Volg `LIVE-TESTVERSIE.md`. Het script draait standaard droog. Echt uitvoeren doe je pas met `--uitvoeren --bevestig <ref>`.
3. Voer de voorstellen uit in de volgorde van `docs/foodloapp-v2/migratie-voorstel/VOLGORDE.md`.
4. Doorloop de app op de testomgeving met de acceptatiescenario's uit `ACCEPTATIE-M10.md`.
5. Pas als alles werkt: verder naar stap 4.

## Stap 4 — Beveiligingsinstellingen (eenmalig)
Volg `BEVEILIGING-INSTELLINGEN-EIGENAAR.md` van boven naar onder:
- **wachtwoorden en aanmelden:** wachtwoordregels, rem op aanmeldpogingen, terugkeer-adressen en sessies;
- **tweestapsverificatie (TOTP):** aanzetten. Ze is verplicht voor beheerders, dus stel je eigen tweede stap in vóór je de nieuwe versie publiceert (`docs/foodloapp-v2/2FA-STAPPENPLAN-EIGENAAR.md`);
- **foto-opslag:** limieten op de opslag van foto's;
- **API:** welke schema's de API toont;
- **geheim voor de rem:** stel `FOODLO_REM_GEHEIM` in als geheim in de hosting, nooit in de code;
- **Cloudflare/Lovable:** https en firewall;
- **meldpunt voor lekken:** bevestig het contactadres in `security.txt`.

## Stap 5 — Migraties op productie
Doe dit alleen na een geslaagde stap 3 en met een verse back-up.
- Voer dezelfde voorstellen in dezelfde volgorde uit (`VOLGORDE.md`).
- Bij een probleem: gebruik het terugrolplan in `LANCERINGSPLAN.md` §3. Elke `*.up.sql` heeft een `*.down.sql`.

## Stap 6 — Publiceren
1. Voeg `v2/dev` samen in `main`. Dit is jouw beslissing; Claude doet dit niet.
2. Publiceer via Lovable (of je hosting).
3. Laat de sleutelscan op de build lopen met de echte omgeving: `node scripts/sleutel-scan.mjs .output/public .output/server`.

## Stap 7 — Controle na het publiceren
- **Beveiligingsheaders:** controleer ze live (`BEVEILIGING-INSTELLINGEN-EIGENAAR.md` §10).
- **Rooktest:** doorloop de checklist `PRODUCTIE-CHECKLIST.md` (P1–P20).
- **Opvolging:** volg de eerste 14 dagen op volgens `LANCERINGSPLAN.md` §5.

## Wat bewust nog uit staat
- **Echte betalingen** blijven uit tot er juridisch, fiscaal en beveiligingsakkoord is.
- **Echte bestellingen bij supermarkten** blijven uit. Er is alleen een testmandje en `BEVESTIGING_MOGELIJK = false`.
- **Bekende kwetsbaarheden in pakketten** (vite, zod e.a.) zijn nog niet bijgewerkt. Dat gebeurt in een aparte opdracht, omdat er code mee kan veranderen.
- **CAPTCHA en 2FA voor gewone gebruikers** staan nog niet aan. Zie `SECURITY-AUDIT-M11.md`.
