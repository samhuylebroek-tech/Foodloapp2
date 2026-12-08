# Prestaties: hoeveel moet een telefoon laden? (M7)

Gemeten op de productiebuild (`npm run build`), gzip-grootte zoals over het netwerk, met
`node scripts/bundelmeting.mjs` (geen extra pakketten). "Voor" is de stand bij de start van M7
(commit `1d79382`), "na" is de stand na M7 deel 5. Datum: 8 december 2026.

**Ingang**: wat elk scherm bij het opstarten laadt (React, router, Supabase-client, routetabel).
**Totaal bij eerste bezoek**: ingang + alles wat dat scherm statisch nodig heeft. Bij een tweede
scherm komt alleen het verschil erbij (de ingang staat al in de cache).

| | voor | na | verschil |
|---|---:|---:|---:|
| Ingang (elk scherm) | 264,7 kB (47 chunks) | 236,3 kB (27 chunks) | **−28,4 kB** |
| Alle JavaScript samen | 1088,0 kB | 1087,8 kB | ±0 (alleen anders verdeeld) |
| CSS | 26,2 kB | 26,5 kB | +0,3 kB (scroll-padding, M7 deel 4) |

| Scherm (totaal bij eerste bezoek) | voor | na | verschil |
|---|---:|---:|---:|
| Vandaag | 264,7 kB | 236,3 kB | −28,4 kB |
| Week | 443,0 kB | 420,6 kB | −22,4 kB |
| Lijst | 418,8 kB | 393,6 kB | −25,2 kB |
| Recepten | 348,8 kB | 324,5 kB | −24,3 kB |
| Recept + Kookstand | 458,9 kB | 434,3 kB | −24,6 kB |
| Nieuw recept | 395,1 kB | 369,9 kB | −25,2 kB |
| Voorraad | 335,0 kB | 309,5 kB | −25,5 kB |
| Ontdek | 351,5 kB | 326,0 kB | −25,5 kB |
| Vraag Foodlo | 408,3 kB | 382,3 kB | −26,0 kB |
| Instellingen | 370,0 kB | 347,7 kB | −22,3 kB |
| Mijn allergieën | 310,9 kB | 285,3 kB | −25,6 kB |
| Gezin | 331,9 kB | 307,3 kB | −24,6 kB |
| Makers | 319,3 kB | 293,8 kB | −25,5 kB |
| Stel je week samen | 383,0 kB | 357,2 kB | −25,8 kB |
| Klantenkaarten | 453,1 kB | 307,6 kB | **−145,5 kB** |

## Wat er veranderde
1. **Beheer niet meer in de opstartbundel van elke gebruiker.** Acht beheerschermen gebruikten in
   `validateSearch` een schema uit `UserIntelligence.tsx`; daardoor zaten dat beheeronderdeel,
   `AdminShell` en hun serverfuncties in de ingang van **elk** scherm. Het schema staat nu apart in
   `src/lib/user-intelligence-zoek.ts`.
2. **Helpartikels pas laden op een helppagina.** De titel van `/hulp/$slug` kwam uit de volledige
   lijst helpartikels, die zo ook in de ingang zat. Nu via een loader met een dynamische import.
3. **Streepjescodelezer (ZXing) pas bij het scannen.** `src/lib/kaart-scan.ts` importeerde ZXing
   statisch (± 120 kB gzip), ook als je Klantenkaarten alleen opende om een kaart te tonen. De
   camera-lezer laadde hem al dynamisch; nu ook het lezen uit een foto.
4. **Kalender in Week pas als je hem opent.** `react-day-picker` + `date-fns` zitten in een eigen
   chunk; die wordt vooraf opgehaald zodra de browser niets te doen heeft (zodat hij ook offline
   klaarstaat). Lukt laden toch niet, dan een rustige melding in plaats van een foutscherm
   (`LuiGrens`), en de weekpijlen blijven werken. Eigen chunk van Week: 53,2 → 34,2 kB.
5. **Foto's**: de grote foto bovenaan (receptkop, Vandaag) laadt meteen en met voorrang
   (`fetchpriority="high"`, beter voor de eerste indruk); alle andere receptfoto's laden pas als ze
   in beeld komen (`loading="lazy"`, `decoding="async"`). Ook de foto's in de moderatielijst.

## Bewust niet (nog) lui geladen
- **Klaar met koken** en **Vraag Foodlo in de kookstand**: koken moet ook zonder internet verder
  kunnen; een later geladen onderdeel kan offline mislukken.
- **De Supabase-client, React en de router** (het grootste deel van de ingang): nodig op elk scherm.

## Kost
Minder JavaScript per bezoek = minder dataverkeer (CDN) en sneller bruikbaar op oudere telefoons.
Geen invloed op AI- of databankkosten. Geen nieuwe pakketten.

## Opnieuw meten
```
npm run build && node scripts/bundelmeting.mjs
```
