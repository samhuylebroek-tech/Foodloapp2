# Mobiele architectuur
**Bron van waarheid voor:**
- de web-app en de PWA;
- Capacitor;
- de keuze tussen "website in de app" en "app meeleveren".

**Put uit:**
- `MOBIELE-STRATEGIE-IOS-ANDROID.md`;
- `MOBIEL-AUDIT-2026-11.md`;
- `MOBIEL-REDESIGN-MATRIX.md`;
- `PRAKTIJKTEST-TOESTELLEN.md`.

## 1. Huidige stand
- **Responsieve web-app:**
   - eerst ontworpen voor de telefoon (390 px, gecontroleerd tot 320 px en 200 % tekst);
   - tablet met een zijbalk;
   - desktop met een hoofdmenu.
- **PWA:**
   - manifest met share target, waarmee je recepten naar de app kan delen;
   - service worker met een cache;
   - offline wachtrij voor de lijst;
   - installatiehulp (`/installeren`).
- **Capacitor 8:**
   - `appId com.foodloapp.app`;
   - alleen een Android-project (`android/`, min SDK 24, target 36);
   - **geen iOS-project**, wel `@capacitor/ios`;
   - native bruggen voor de terugknop, deep links en het scherm aan houden (`src/lib/native.ts`).
- **De app laadt de live website** (`server.url = https://app.foodloapp.com`). Gevolgen:
   - er is geen eigen code in de app;
   - updates zijn meteen live;
   - zonder netwerk zie je een wit scherm.

## 2. Wat native pas oplost
Zie `DESIGNSYSTEEM.md` §7: rijke meldingen, betrouwbare achtergrondsynchronisatie, widgets en timers op een vergrendeld scherm.

## 3. Vergelijking: website in de app tegenover een meegeleverde app
Dit is punt 12 van ronde 2 en beslissing #22.

| Criterium | A. Website in de app (nu) | B. App meeleveren (app-shell, Capacitor met `webDir`) | C. Volledig native (Swift/Kotlin of React Native) |
|---|---|---|---|
| Werk tot de eerste versie | bijna klaar: iOS-project, iconen, offline-scherm | + 3–5 dagen:<br>- serverfuncties vanuit de app aanroepen (CORS, absolute API-URL);<br>- auth-redirects;<br>- build per release | maanden (herbouw); in strijd met "geen onnodige herbouw" |
| Updates | meteen, zonder winkelversie | schermwijzigingen vragen een nieuwe winkelversie (of een live-updatedienst, een externe kost) | winkelversie |
| Risico bij Apple (richtlijn 4.2) | **hoger**, zeker zonder native functies | lager | laagst |
| Offline | wit scherm zonder eigen opvang | nette offline-stand, de lijst werkt | goed |
| Prestaties bij het opstarten | hangt af van het netwerk | sneller (lokaal) | snelst |
| Native push | kan (plug-in), los van A of B | kan | kan |
| Onderhoud | één codebasis | één codebasis, twee buildpaden | twee codebases |
| Beveiliging | domein-allowlist, `cleartext: false` | idem, met een API-origin-check | — |

**Advies:**
1. Start de interne en gesloten test (TestFlight en Play) met **A, aangevuld met**:
   - een offline-scherm;
   - native push (opt-in);
   - deep links;
   - het scherm aan houden.
2. Doe tegelijk een **proef met B**. Één scherm (Lijst) via de app-shell tegen staging: dan weten we de echte werklast.
3. Kies vóór de publieke indiening, op basis van de testfeedback en het risico bij Apple.

C valt af: geen productwaarde die een herbouw rechtvaardigt.

## 4. Voor de lancering nodig
| # | Wat | Wie | Gate |
|---|---|---|---|
| M1 | iOS-project (Xcode, Mac) | ik, op een Mac of in de CI | — |
| M2 | Iconen en opstartscherm voor beide platformen | ik | — |
| M3 | Offline-scherm in de app | ik | — |
| M4 | Native push (APNs/FCM) met opt-in, maximaal 1 per dag | ik | #18, #23 |
| M5 | Ontwikkelaarsaccounts Apple en Google | jij (D-U-N-S tot 30 dagen) | #24, #25 |
| M6 | Echte toesteltest: 2 iPhones en 2 Android-toestellen, VoiceOver en TalkBack, grote systeemtekst | jij en ik | #26 |
| M7 | Storemateriaal, privacylabels, Data safety | ik bereid voor, de jurist leest na | #27 |

## 5. Wat nodig is voor echte iOS- en Android-builds (M10-E, nagekeken 2026-12-10)
Nagekeken in de repository, **zonder** build: in deze cloudomgeving is er geen Android SDK (`ANDROID_HOME` leeg), geen Mac/Xcode en geen toegang tot Google- of Apple-diensten. Er is dus **geen** APK, AAB of IPA gemaakt en niets op een toestel geprobeerd.

### 5.1 Wat er al is
| Onderdeel | Stand | Bewijs |
|---|---|---|
| `capacitor.config.ts` | `appId com.foodloapp.app`, laadt `https://app.foodloapp.com`, `cleartext: false`, allowlist `*.foodloapp.com`, `errorPath: offline.html` | bestand |
| Offline-pagina | `public/offline.html` bestaat (pas actief na een nieuwe app-build) | bestand |
| Android-project | `android/` met min SDK 24, compile/target SDK 36, `versionCode 1`, `versionName "1.0"`, alleen `INTERNET`-recht | `android/variables.gradle`, `android/app/build.gradle`, `AndroidManifest.xml` |
| iOS-project | **ontbreekt** (`ios/` bestaat niet); `@capacitor/ios` staat wel in de devDependencies | — |
| Native bruggen | terugknop, deep links, scherm aan houden (`src/lib/native.ts`) | code |

### 5.2 Gevonden bij het nakijken
- **Android-project niet gesynchroniseerd:** `@capacitor-community/keep-awake` staat in `package.json` en wordt in `src/lib/native.ts` gebruikt, maar staat niet in `android/capacitor.settings.gradle`. Vóór een build: `npx cap sync android` (lokaal, geen nieuw pakket). Zonder sync werkt "scherm aan houden" niet in de Android-app; de web-app valt dan terug op de Wake Lock van de browser.
- **Geen deep-link-intentfilter:** `AndroidManifest.xml` heeft alleen de launcher. Voor links als `https://app.foodloapp.com/recepten/…` die de app openen zijn nodig: een `intent-filter` met `android:autoVerify="true"` voor `app.foodloapp.com`, en het bestand `/.well-known/assetlinks.json` (met de SHA-256 van de ondertekeningssleutel) op dat domein. Voor iOS: Associated Domains + `/.well-known/apple-app-site-association`. Geen van beide bestaat nu (`public/.well-known/` ontbreekt).
- **Versiebeheer:** `versionCode 1` / `versionName "1.0"` staan vast; elke Play-upload vraagt een hogere `versionCode`.

### 5.3 Stappen voor een Android-build (eigenaar of CI met Android SDK)
1. Java 21 en Android SDK (platform 36, build-tools) installeren; `ANDROID_HOME` zetten.
2. `npm ci` (of `bun install --frozen-lockfile`) → `npx cap sync android`.
3. Debug-build: `cd android && ./gradlew assembleDebug` → testen op een echt toestel en de emulator (TalkBack, systeemtekst 200 %).
4. Release: een **uploadsleutel** maken en buiten de repository bewaren (nooit committen; Play App Signing aanzetten), `./gradlew bundleRelease` → `.aab`.
5. Play Console (account van de eigenaar): interne test → gesloten test; Data safety-formulier, privacybeleid-URL, doelgroep, inhoudsclassificatie.

### 5.4 Stappen voor een iOS-build (Mac met Xcode nodig)
1. Op een Mac: `npx cap add ios` → `npx cap sync ios`; in Xcode Bundle ID `com.foodloapp.app`, team van het Apple-ontwikkelaarsaccount.
2. Iconen en opstartscherm (alle formaten), `Info.plist`: alleen de rechten die echt gebruikt worden (camera voor receptfoto's, microfoon voor inspreken, met uitleg in gewone taal).
3. Associated Domains (deep links) en, als gekozen, push (APNs-sleutel bij de eigenaar).
4. Archiveren → TestFlight (intern) → test op 2 iPhones met VoiceOver en grote tekst (Dynamic Type).
5. App Store Connect: privacylabels ("Nutrition labels"), leeftijd, screenshots; let op richtlijn 4.2 (zie §3: met A is het risico hoger).

### 5.5 Wie doet wat
| Wat | Wie | Status |
|---|---|---|
| `npx cap sync android`, intentfilter + `assetlinks.json` voorbereiden | ontwikkelaar (lokaal, met akkoord) | NOG TE ONTWIKKELEN |
| Android SDK / Mac met Xcode | eigenaar of betaalde CI-runner | EXTERN GEBLOKKEERD |
| Ontwikkelaarsaccounts Apple (D-U-N-S) en Google, ondertekeningssleutels | eigenaar | WACHT OP TOESTEMMING |
| Echte toesteltest (2 iPhones, 2 Android, VoiceOver/TalkBack, grote tekst) | eigenaar en ontwikkelaar | NOG TE ONTWIKKELEN |
| Keuze A (website in de app) of B (app meeleveren) | eigenaar, na de gesloten test | WACHT OP TOESTEMMING |
