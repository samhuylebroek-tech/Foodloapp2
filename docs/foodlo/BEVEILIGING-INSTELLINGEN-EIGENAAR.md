# Beveiliging: wat jij zelf moet instellen (stap voor stap)

Voor: Sam (eigenaar). Opgesteld in M11, 21 december 2026.

**Waarom dit document?** De app zelf is in M11 strenger gemaakt (zie `SECURITY-AUDIT-M11.md`). Maar een deel van
de beveiliging zit in instellingen van Supabase, Cloudflare en Lovable. Die kan alleen jij zetten: Claude heeft
(bewust) geen toegang tot je accounts en sleutels.

**Eerlijk:** een app die "niet te kraken" is, bestaat niet. Wat je hieronder doet, maakt aanvallen veel moeilijker
en beperkt de schade als er toch iets misgaat. Er blijft altijd een restrisico; daarom staat er bij elke stap
waarvoor ze dient.

**Algemene regels**
- Plak nooit een sleutel of wachtwoord in een chat, e-mail of in de code.
- Doe één stap tegelijk en test daarna even of aanmelden nog werkt (zie "Controle" onderaan elke sectie).
- Twijfel je? Sla de stap over en vraag het eerst. Niets hieronder is dringender dan een werkende app.
- De menunamen kunnen licht verschillen als Supabase of Cloudflare hun scherm aanpassen; zoek dan op het vetgedrukte
  woord.

---

## 1. Supabase — aanmelden en wachtwoorden

Open <https://supabase.com/dashboard> → kies je **productieproject** (Foodlo).

### 1a. Langere wachtwoorden en gelekte wachtwoorden weigeren
1. Klik links op **Authentication**.
2. Klik op **Sign In / Providers** (of **Providers**) → **Email**.
3. Zet **Minimum password length** op **8**.
4. Zet **Prevent use of leaked passwords** aan (vraagt een betaald Supabase-plan; staat het grijs, dan is het niet
   beschikbaar op je plan).
5. Laat "password requirements" (hoofdletters/cijfers/tekens verplicht) **uit**: lange zinnen zijn veiliger en
   makkelijker voor oudere gebruikers.
6. Klik **Save**.
7. Laat Claude daarna weten dat dit staat: dan zet Claude in de app de minimumlengte ook op 8 (anders zegt de app
   "6 tekens" terwijl Supabase 8 vraagt). Bestaande accounts met een korter wachtwoord kunnen gewoon blijven aanmelden.

### 1b. Rem op aanmeldpogingen
1. **Authentication** → **Rate Limits**.
2. Controleer (aanbevolen startwaarden; lager = strenger):
   - e-mails per uur (bevestiging, herstel): **30**
   - aanmeld- en registratiepogingen: **30 per 5 minuten per IP**
   - token verversen: laat de standaard staan
   - verificaties (OTP/2FA-codes): **30 per 5 minuten**
3. **Save**.

Waarom: aanmelden gaat rechtstreeks van de telefoon naar Supabase, niet langs onze server. Alleen hier kan je raden
van wachtwoorden afremmen.

### 1c. Terugkeer-adressen (tegen omleiden naar een valse site)
1. **Authentication** → **URL Configuration**.
2. **Site URL**: het echte adres van de app, bv. `https://app.foodloapp.com` (zonder `/` op het einde).
3. **Redirect URLs**: alleen exacte adressen van jouw app, bv.
   - `https://app.foodloapp.com/**`
   - de Lovable-preview als je die gebruikt (exact adres, bv. `https://<jouw-project>.lovable.app/**`)
   - voor de telefoon-app (Capacitor) alleen wat de ontwikkelaar opgeeft.
4. Verwijder alles wat je niet herkent (vooral `http://` en `localhost` in productie).
5. **Save**.

### 1d. Sessies
1. **Authentication** → **Sessions** (op sommige plannen onder **Settings**).
2. **Detect and revoke potentially compromised refresh tokens**: **aan**.
3. Als je plan het toelaat: **Inactivity timeout** op bv. **30 dagen** (wie een maand niet opende, meldt opnieuw aan).

### 1e. Tweede stap (2FA)
- Voor beheerders bestaat dit al: volg `docs/foodloapp-v2/2FA-STAPPENPLAN-EIGENAAR.md`.
- **Authentication** → **Multi-Factor** → **TOTP (App Authenticator)**: **Enabled**.
- 2FA voor alle gebruikers is bewust (nog) niet aangeboden: dat heeft pas zin met een extra databankregel. Wil je
  het? Zeg het, dan maakt Claude daar eerst een voorstel voor.

### 1f. CAPTCHA — nog NIET aanzetten
Supabase kan bij aanmelden een CAPTCHA vragen (Cloudflare Turnstile). **Zet dit nog niet aan**: de app stuurt nog
geen CAPTCHA mee, dus dan kan niemand meer aanmelden. Wil je het, vraag Claude eerst de app aan te passen.

**Controle sectie 1:** meld je af en weer aan in de app; vraag een wachtwoordherstel aan voor een testaccount en
controleer dat de link naar jouw eigen app-adres gaat.

---

## 2. Supabase — opslag van foto's
1. Links **Storage** → klik op elke bucket met foto's (bv. `recipe-photos`, `maker-fotos`, `community-fotos`).
2. Klik op de drie puntjes of **Edit bucket**.
3. **Restrict file upload size**: aan, **20 MB**.
4. **Allowed MIME types**: `image/jpeg, image/png, image/webp, image/gif` (geen `image/svg+xml`, geen `text/html`).
5. **Save**. Herhaal voor elke fotobucket.

Waarom: de app controleert dit al, maar wie de app omzeilt, botst dan nog op Supabase.

**Controle:** voeg in de app een foto toe aan een recept; die moet gewoon verschijnen.

---

## 3. Supabase — welke schema's de API toont
1. Links **Project Settings** (tandwiel) → **Data API** (of **API**).
2. Bij **Exposed schemas** mogen alleen `public` en `graphql_public` staan.
3. **Nooit** `foodlo_intern` toevoegen (komt er pas na voorstel 0038; daar staan de interne controlefuncties).

---

## 4. Databankvoorstellen 0037 en 0038 (alleen met Claude, eerst op staging)
- **0037 — gedeelde rem**: zonder dit voorstel werkt de app ook (rem per server). Met 0037 telt de rem over alle
  servers heen.
- **0038 — "orakels" dicht (BUG-266)**: niemand kan nog vragen "zit persoon A in gezin B?". **Gevolg dat je moet
  willen:** gezinsleden en vrienden zoeken kan dan alleen nog met het **volledige e-mailadres** of de exacte
  **@naam**, niet meer op een stukje van de naam. De uitnodigingslink en QR-code blijven werken.
- Uitvoeren gebeurt nooit zonder jouw schriftelijke "ja", en eerst op een apart staging-project met back-up
  (`docs/foodloapp-v2/migratie-voorstel/VOLGORDE.md`).

---

## 5. Optioneel: eigen geheim voor de rem
Na 0037 bewaart de databank alleen een versleutelde vingerafdruk van IP-adres of gebruiker. Daarvoor gebruikt de
server standaard de service-sleutel. Wil je een apart geheim:
1. Maak een lange willekeurige tekst (bv. met een wachtwoordbeheerder, 40+ tekens).
2. Zet die als omgevingsvariabele **`FOODLO_REM_GEHEIM`** bij de hosting (Lovable: **Project** → **Settings** →
   **Environment** / **Secrets**; Cloudflare: **Workers & Pages** → je app → **Settings** → **Variables and Secrets**
   → type **Secret**).
3. Wijzig het daarna niet zonder reden (de tellers beginnen dan opnieuw; verder geen gevolg).

---

## 6. Cloudflare (als de app via Cloudflare loopt)
Open <https://dash.cloudflare.com> → kies je domein.

### 6a. Altijd https
1. **SSL/TLS** → **Overview**: modus **Full (strict)**.
2. **SSL/TLS** → **Edge Certificates**:
   - **Always Use HTTPS**: aan
   - **Minimum TLS Version**: **TLS 1.2**
   - **Automatic HTTPS Rewrites**: aan
   - **HSTS**: de app stuurt dit zelf al mee. Zet het hier **pas** aan als **alle** subdomeinen (ook mail, www,
     oude testadressen) https hebben. "Preload" pas daarna en alleen bewust: terugdraaien duurt maanden.

### 6b. Firewall en rem (WAF)
1. **Security** → **WAF** → **Managed rules**: de gratis **Cloudflare Managed Ruleset** aan (standaardinstellingen).
2. **Security** → **WAF** → **Rate limiting rules** → **Create rule**. Voorstel (begin ruim, verstrak later):
   - Naam: `serverfuncties`; als **URI Path** begint met `/_serverFn/` → **300 verzoeken per minuut per IP** →
     actie **Block** voor 1 minuut.
   - Naam: `api`; als **URI Path** begint met `/api/` → **60 per minuut per IP** → **Block** 1 minuut.
     (De cron-route `/api/public/meldingen/run` gebruikt een geheim; dat blijft werken.)
3. **Security** → **Bots**: **Bot Fight Mode** aan. Test daarna de app op je telefoon; blokkeert het echte
   gebruikers, zet het weer uit.
4. **Security** → **Settings**: **Browser Integrity Check** aan; **Security Level** op **Medium**.
5. Optioneel tegen grote verzoeken (zie zod in BUG-297): **Rules** → maak een regel die verzoeken naar `/_serverFn/`
   groter dan **1 MB** blokkeert (Content-Length). Foto's gaan rechtstreeks naar Supabase, niet via deze route.

Let op: aanmelden gaat naar Supabase, niet langs Cloudflare. Cloudflare beschermt dus de app en haar
serverfuncties; aanmelden beschermt Supabase (sectie 1b).

---

## 7. Lovable (als de app via Lovable gepubliceerd wordt)
1. Publiceer zoals altijd.
2. Kijk daarna of de beveiligingskoppen echt meekomen: ga naar <https://securityheaders.com>, vul je app-adres in,
   klik **Scan**. Verwacht: **A** of **A+**. Staat er "Content-Security-Policy missing", laat het Claude weten.
3. Werkt de **voorbeeldweergave in de Lovable-editor** niet meer (wit vak)? Dan blokkeert de nieuwe regel "niet in
   een kader tonen" die preview. Oplossing: omgevingsvariabele **`FOODLO_FRAME_ANCESTORS`** met de **exacte**
   adressen die de app in een kader mogen tonen, gescheiden door een spatie, bv. `https://lovable.dev`. Geen
   sterretjes (`*`): die worden genegeerd. Zet dit **niet** voor productie als het niet nodig is.

---

## 8. security.txt (meldpunt voor wie een lek vindt)
Het bestand `public/.well-known/security.txt` bevat nu een **voorlopig** adres `security@foodloapp.com`.
1. Maak dat adres echt aan (of kies een ander dat je leest) en laat het Claude weten.
2. De regel **Expires** staat op 1 december 2027: zet ieder jaar een herinnering om die datum te verlengen.

---

## 9. Afhankelijkheden (pakketten) bijwerken
Er zijn bekende zwakke plekken in gebruikte pakketten (zie `SECURITY-AUDIT-M11.md` §9; belangrijkste: **zod** op de
server en **vite** bij het ontwikkelen). Claude mocht in M11 geen pakketten wijzigen. Geef akkoord, dan werkt Claude
ze bij in een aparte, geteste stap.

---

## 10. Nadat alles staat — korte controle
- [ ] Aanmelden, afmelden, wachtwoord herstellen werkt (sectie 1).
- [ ] Foto toevoegen werkt (sectie 2).
- [ ] securityheaders.com geeft A of A+ (sectie 7).
- [ ] Een recept-link inlezen werkt nog.
- [ ] De telefoon-app (als die al bestaat) meldt nog aan.
- [ ] security.txt-adres bestaat (sectie 8).

Gaat iets mis na een instelling? Zet die ene instelling terug zoals ze was; niets hiervan wist gegevens.
