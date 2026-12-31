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

## Stap 8 — De gsm-app (na stap 6)
De website werkt meteen op elke gsm: in de browser, en als app op het beginscherm via "Zet op beginscherm" (de uitleg staat op `/installeren`). Daarvoor is niets extra nodig.

Wil je Foodlo ook in de **Google Play Store** zetten (Android):
1. Op een computer met Android Studio: `npm install`, dan `npx cap sync android`, en open de map `android`.
2. Maak een uploadsleutel en bouw een **app-bundel (.aab)** voor release. Verhoog `versionCode` in `android/app/build.gradle` bij elke nieuwe versie.
3. Zodat links naar app.foodloapp.com meteen in de app openen: zet `public/.well-known/assetlinks.json` online met pakketnaam `com.foodloapp.app` en de SHA-256-vingerafdruk van je ondertekeningssleutel (Play Console › App-integriteit). Zonder dat bestand openen die links in de browser. Dat is veilig, maar minder handig.
4. In de Play Console: vul het privacybeleid in (`https://app.foodloapp.com/privacy`), de gegevensveiligheid (account, recepten, allergieën als gezondheidsgegevens, camera alleen voor de kaartscanner) en een testaccount voor de beoordelaars.

Wil je Foodlo in de **App Store** (iPhone):
- Je hebt een Mac met Xcode en een Apple Developer-account nodig (€ 99 per jaar). Daarna `npx cap add ios` en `npx cap sync ios`. De map `ios` bestaat nog niet in de repository.
- Zet in `ios/App/App/Info.plist` een uitleg voor de camera (`NSCameraUsageDescription`, bv. "Om je klantenkaart te scannen").
- **Risico:** Apple weigert soms apps die vooral een website tonen (richtlijn 4.2). Foodlo heeft eigen extra's (scherm aan tijdens het koken, terugknop, offline-scherm, kaartscanner), maar de kans op een eerste weigering blijft. Begin daarom met de web-app en Android.

## Wat bewust nog uit staat
- **Echte betalingen** blijven uit tot er juridisch, fiscaal en beveiligingsakkoord is.
- **Echte bestellingen bij supermarkten** blijven uit. Er is alleen een testmandje en `BEVESTIGING_MOGELIJK = false`.
- **Bekende kwetsbaarheden in pakketten** (vite, zod e.a.) zijn nog niet bijgewerkt. Dat gebeurt in een aparte opdracht, omdat er code mee kan veranderen.
- **CAPTCHA en 2FA voor gewone gebruikers** staan nog niet aan. Zie `SECURITY-AUDIT-M11.md`.
