# Productaudit Foodlo V2 — kritische rondgang (deel 1)

**Datum:** 30 november – 1 december 2026
**Branch:** `claude/sleepy-euler-eghoc3` (code 31364f9)
**Hoe getest:** in de draaiende demo (`npm run demo`, nep-databank, verzonnen gegevens). Met eigen Playwright-scripts als Marie (gezin Peeters), Pieter (leeg kookboek), partner en beheerder. Klok vast op 14:00. Telefoon 390 px, ook 200 % tekst + "Extra duidelijk", en desktop 1280 px.

**Wat ik niet kon testen:**
- echte AI;
- echte websites en sociale media (geen extern netwerk in de cloud);
- echte toestellen;
- productie.

Ik heb code alleen gelezen om te bepalen of iets echt werkt, of op vaste regels draait, of in testmodus. Geen codewijzigingen.

Alle bevindingen staan ook in `docs/foodlo/AUDIT-BEVINDINGEN.json` (A-001 … A-048), met de schermen in `docs/foodlo/audit-schermen/`.

**Statussen:**
| Status | Betekenis |
|---|---|
| GROEN | werkt en getest in de demo |
| ORANJE | werkt gedeeltelijk of heeft duidelijke UX-problemen |
| ROOD | de kernbelofte faalt, of er is een ernstig risico |
| GRIJS | toekomst, testmodus, of niet te testen in de cloud-demo |

---

## 1. Samenvatting kwaliteit

Foodlo V2 is een **verzorgd, veilig en eerlijk gelabeld product met een sterke basis**:
- Vandaag;
- recept bewaren → plannen → lijst, als één keten met ongedaan maken;
- kookstand;
- waarschuwingen voor wie meeëet;
- testmodus die overal zegt dat ze testmodus is.

Het is **nog geen persoonlijke kookassistent die je week voor je regelt**. Drie dingen houden dat tegen:

1. **De slimme planner kiest alleen uit je eigen recepten.** Met de 9 demorecepten en één vegetariër in het gezin vult "Stel je week samen" 2 van de 7 dagen. Een nieuwe gebruiker (0 recepten) krijgt niets. Ontdek zit vol ideeën, maar de planner gebruikt ze niet (A-001).
2. **Veel "slimme" onderdelen zijn regels of testmodus.** Dat is goed en kostenbewust. Maar de assistent begrijpt gewone vragen ("Past dit voor Gust?", "Hoe lang moet een ei koken?") niet. "Wat eten we vandaag?" wordt zelfs een voorstel om het gerecht te vervangen (A-032, A-033). Foto-import werkt alleen met AI (A-011).
3. **Te veel ingangen en knoppen.**
   - Vijf manieren om de week te vullen.
   - Maaltijdkaarten met 5 tot 8 knoppen.
   - Op een telefoon geen gerecht boven de vouw op Week (A-005, A-006, A-007).

**Veiligheid en vertrouwen:**
- Allergieën worden overal gecontroleerd, maar:
  - ze staan in productie alleen op het toestel tot migratie 0009 (A-035);
  - samengestelde ingrediënten zoals pesto worden niet als "kan noten bevatten" herkend (A-019);
  - het label "Gesponsord" verdwijnt zodra je het recept opent (A-020).

**Commercieel** is alles netjes in testmodus gebouwd: Premium, makerabonnement, partnerportaal en het Business Control Center. Er is nog **geen overtuigende reden om te betalen** (A-046).

**Kort oordeel:**
| Onderdeel | Oordeel |
|---|---|
| Dagelijks gebruik, koken, lijst | Goed |
| Planner | Te dun |
| Eerste keer | Zwak |
| Assistent | Beperkt |
| Commercieel | Klaar om te tonen, niet om te verkopen |

---

## 2. Inventaris van alle modules

| Module | Groep | Status | Motivatie |
|---|---|---|---|
| Vandaag | Dagelijks | 🟢 GROEN | Gerecht, beginuur ("Begin om 15:40 · aan tafel om 18:30"), "Zet op mijn lijst", "Start koken", mee-eters, weer (testgegevens). Te veel knoppen onder de kaart. |
| Week (weekmenu) | Dagelijks | 🟠 ORANJE | Werkt. Na herstel: op 390 px het gerecht boven de vouw en ingangen met uitleg (A-005/A-006). Bij 200 % tekst nog niet. |
| Maaltijd toevoegen/wijzigen/verwijderen | Dagelijks | 🟢 GROEN | Menu, lijst en kost veranderen samen. Melding met "Ongedaan maken". |
| Eetmomenten | Dagelijks | 🟢 GROEN | Ontbijt, middag en avond instelbaar. Geen tussendoortjes. |
| Personen per maaltijd / mee-eters | Dagelijks | 🟠 ORANJE | Werkt in de demo. Op het account pas na 0010. Veel rode waarschuwingen. |
| Stel je week samen (slimme planner) | Planner | 🟠 ORANJE | Nog altijd alleen eigen recepten (A-001, beslissing), maar lege dagen zeggen nu waarom en bieden drie uitwegen (A-003/A-002). |
| Alternatieven goedkoper/sneller/past beter | Planner | 🟠 ORANJE | Werkt, maar vindt weinig ("Geen goedkoper gerecht dat voor iedereen past"). |
| Budget | Planner | 🟠 ORANJE | Eerlijke schatting met richtprijzen. Geen echte prijzen. Op het account na 0014. |
| "Waarom"-uitleg | Planner | 🟢 GROEN | Eén reden per dag ("Pompoen is nu in het seizoen"). |
| Bibliotheek (Recepten) | Recepten | 🟢 GROEN | Filters, collecties, favorieten. Lege toestand bij 0 recepten klopt niet. |
| Receptdetail | Recepten | 🟢 GROEN | Ingrediënten per stap, porties, kost, waarschuwing voor mee-eters. |
| Bewerken / versies / dupliceren | Recepten | 🟢 GROEN | Eerder getest. Nu niet opnieuw diep getest. |
| Collecties / favorieten | Recepten | 🟢 GROEN | Werkt. Openbaar delen na 0008. |
| Ontdek / zoeken | Ontdek | 🟠 ORANJE | Thema's, makers, gesponsord. Catalogusrecepten zonder hoeveelheden. Label gesponsord weg op detail. |
| Capture: tekst plakken / berichten | Capture | 🟢 GROEN | Zonder AI gelezen, nakijkscherm, dubbel herkend. |
| Capture: handmatig | Capture | 🟢 GROEN | Alles samen of stap voor stap. |
| Capture: websites | Capture | ⚪ GRIJS | Code leest receptgegevens van de pagina zonder AI, daarna AI. Niet te testen in de cloud. |
| Capture: Instagram, TikTok, Facebook, Pinterest, YouTube | Capture | ⚪ GRIJS | Bijschrift/metadata + AI. Afgeschermd → nette uitweg. Video-link bewaren werkt. |
| Capture: foto, screenshot, kookboek, handgeschreven | Capture | 🟠 ORANJE | Alleen met AI, zonder OCR-terugval. In de demo nu een gelabelde testmodus (A-011). |
| Capture: meerdere foto's, PDF, Word, spraak | Capture | ⚪ GRIJS | Ontbreekt. |
| Capture: deelmenu | Capture | ⚪ GRIJS | In het manifest. Alleen Android-PWA, niet getest op een toestel. |
| Kookstand | Koken | 🟢 GROEN | Klaarzetten, stappen, timer, scherm blijft aan, waarschuwingen. |
| Na het koken | Koken | 🟠 ORANJE | Sterren, "niet nu", restjes, notitie. Op het account na 0015/0019. |
| Boodschappenlijst | Lijst | 🟠 ORANJE | Samentellen, afdelingen, ongedaan maken. Volgt het weekmenu niet vanzelf ("24 dingen ontbreken"). |
| Winkelmodus | Lijst | 🟢 GROEN | Werkt (eerder getest). |
| Maak mijn lijst slimmer | Lijst | 🟢 GROEN | Regels, winkelkeuze met voorbeeldindeling, eerlijk gelabeld. |
| Stuur naar winkel | Lijst | ⚪ GRIJS | Testmodus. |
| Voorraad | Keuken | 🟠 ORANJE | Drie niveaus. Tegenstrijdige uitleg bij "niet bijhouden". |
| Restjes | Keuken | 🟠 ORANJE | Werkt in de demo. Op het account na 0019. |
| Assistent (week) | Assistent | 🟠 ORANJE | Vaste regels, "Doe maar", ongedaan maken. Begrijpt veel gewone vragen niet. Geen echte AI. |
| Kookhulp op recept ("Vraag het Foodlo") | Assistent | 🟠 ORANJE | Veilige vaste vervangers. Een tweede, losse assistent. |
| Gezin en delen | Gezin | 🟠 ORANJE | Gezinsmenu, gezinslijst, rechten. Lotte staat er dubbel. Databankrechten na 0018/0025. |
| Allergie/dieet persoonlijk | Gezin | 🔴 ROOD | Alleen op het toestel tot 0009 (blijft ROOD). Verborgen allergenen (pesto …) nu wel herkend, ook op Ontdek (A-019). |
| Instellingen | Account | 🟢 GROEN | Volledig. Lang scherm. |
| Privacy, export, verwijderen | Account | 🟢 GROEN | Werkt. Toestemmingen op het account na 0025. |
| Eerste keer / registratie / kennismaking | Account | 🟠 ORANJE | Registreren werkt in de demo; leeg kookboek met drie manieren (A-039/A-040). Planner vult nog niet uit Ontdek. |
| Makers, volgen, community | Creators | 🟠 ORANJE | Werkt in de demo. Productie na 0008/0021. |
| Makerabonnement | Creators | ⚪ GRIJS | Testmodus. |
| Premium | Commercieel | ⚪ GRIJS | Testmodus. Weinig meerwaarde. |
| Partnerportaal | Commercieel | ⚪ GRIJS | Testmodus, verzonnen cijfers (gelabeld). |
| Gesponsorde inhoud | Commercieel | 🟢 GROEN | Gelabeld op Ontdek, op het receptdetail en in de kookstand (A-020). |
| Business Control Center | Commercieel | ⚪ GRIJS | Testmodus. Omzet en uitbetalingen "zou". |
| Weer | Extern | ⚪ GRIJS | Testadapter, gelabeld. |
| Echte prijzen / supermarkt | Extern | ⚪ GRIJS | Richtprijzen, testprovider. |
| Grote tekst / Extra duidelijk | Kwaliteit | 🟠 ORANJE | Meestal goed. Afkappingen ("Ter…", "Mijn planni…"), inhoud zakt onder de vouw. |
| Offline | Kwaliteit | 🟢 GROEN | Volgens eerdere tests. Nu niet opnieuw getest. |

---

## 3. Volledig klaar (in de demo, met de huidige backend)

- **Vandaag** als startscherm: één gerecht, wanneer beginnen, wat nog nodig is, meteen naar de lijst of koken (scherm 01).
- **Recept uit geplakte tekst**, zonder AI:
  - ingrediënten, hoeveelheden en stappen correct;
  - nakijkscherm "Er is nog niets bewaard";
  - dubbel recept herkend ("Dit lijkt op je recept …", scherm 12, 13).
- **Keten recept → plannen → lijst**: "In je planning gezet · lijst: 4 erbij" met "Ongedaan maken". Bij elk ingrediënt staat "voor Preisoep met aardappel" en de weekkost wordt bijgewerkt (scherm 15, 16).
- **Kookstand**:
  - klaarzetten;
  - stap per stap met ingrediënten per stap;
  - timer (2:30:00);
  - scherm blijft aan;
  - waarschuwing "past niet bij vegetarisch — Gust eet mee";
  - vervangers zonder AI;
  - "Smakelijk gegeten?" met sterren, "Niet nu", "Niet voor mij", restjes met richtdatum en notitie (scherm 22–25).
- **Boodschappen samentellen**: "citroen stond al op je lijst — samengeteld".
- **Assistent-acties**: voorstel met verschillen (menu, lijst, kost, mee-eters), "Doe maar", ongedaan maken. Altijd eerlijk gelabeld: "Zonder AI: vaste regels" of "Testmodus".
- **Privacy & toestemmingen, AI-gebruik**: helder, met "Nooit je vraag of je allergieën".
- **Testmodus overal eerlijk**: weer, prijzen, mandje, Premium, partnercijfers, BCC-omzet en uitbetalingen.

## 4. Gedeeltelijk klaar

| Onderdeel | Wat werkt | Wat ontbreekt |
|---|---|---|
| Slimme planner | Rekent met mee-eters, dieet, tijd, seizoen, weer, budget, variatie. Toont een reden. | Alleen eigen recepten. Lege dagen zonder uitweg. Kost van een half menu. Volgende week niet op de lijst. |
| Lijst | Samentellen, afdelingen, "Slim aanvullen", "Maak mijn lijst slimmer". | Volgt de week niet vanzelf. Keukenmaten ("2 el boter") als te kopen. |
| Voorraad | Drie niveaus, plek, bijna op → lijst. | Uitleg spreekt "Wat kan ik koken?" tegen. |
| Assistent | Acht soorten opdrachten met veilige uitvoering. | Gewone vragen, het huidige recept, één assistent i.p.v. twee. |
| Foto-import | Code met AI is er. | Geen terugval. Niet te zien in de demo. |
| Links en sociale media | Code met slimme volgorde (gratis eerst) en goede foutmeldingen. | Niet getest met echte links. |
| Ontdek | Thema's, makers, feed, gesponsord. | Catalogusrecepten zonder hoeveelheden. Label weg op detail. Geen veiligheidsregel op detail. |
| Gezin | Mee-eters, privacy van de reden, gezinsmenu en -lijst. | Op het account pas na 0009/0010. Dubbele personen. |
| Na het koken, restjes, budget, suggesties, meldingen | Werkt in de demo. | Op het account pas na 0014–0019. |
| Grote tekst | Meestal goed. | Afkappingen in de kop. Hoofdinhoud zakt weg. |

## 5. Ontbreekt

- Recepten uit **PDF, Word, meerdere foto's, spraak**. Deelmenu op iPhone.
- **OCR zonder AI** voor foto's en kookboeken.
- **Planner met catalogus en makerrecepten**, en meerdere weken in één keer.
- **Volledige startcatalogus** met hoeveelheden, stappen, tijden en foto's met beeldrecht.
- **Echte AI-ervaring** gemeten op staging (kwaliteit en kost per vraag).
- **Spraak in de kookstand** (voorlezen, "volgende").
- **Registratie in de demo** en een geteste eerste-keerstroom.
- **Echte prijzen, winkels, weer, betalingen, uitbetalingen, KYC.**
- **Een overtuigend Premium-aanbod.**

---

## 6. Kritische UX-bevindingen

### 6.1 Per persona (de 10 vragen, kort)

| Persona | Begrijpt meteen? | Hoofdactie duidelijk? | Grootste struikelblok | Voelt persoonlijk/intelligent? |
|---|---|---|---|---|
| **Eerste keer** | Niet te testen: registreren faalt in de demo met een onware melding (A-039). Met een leeg kookboek: "Geen recepten gevonden. Probeer een andere zoekterm…" (A-040). | Nee: Recept toevoegen toont zes tegels én het hele formulier (A-015). | Planner zegt "Voeg er eerst een paar toe". De eerste week lukt niet. | Nee. |
| **Druk gezin** | Ja, Vandaag. | Ja: "Zet op mijn lijst", "Start koken". | Week samenstellen vult 2/7 dagen. De lijst mist 24 dingen tot je "Zet erop" vindt (A-027). | Deels: mee-eters en waarschuwingen zijn sterk. |
| **Kookt nauwelijks** | Ja. | Ja: de kookstand is rustig. | Geen spraak of voorlezen. Te veel knoppen op de maaltijdkaart. | Ja in de kookstand. |
| **Ervaren thuiskok** | Ja. | Ja. | Ontdek-recepten zonder hoeveelheden. Geen import van PDF of meerdere foto's. | Matig. |
| **Alleen bewaren** | Ja. | Tekst plakken is uitstekend. | Foto en link niet te zien in de demo. Formulier staat altijd open. | — |
| **Beperkt budget** | Ja: kost per week en per gerecht, eerlijk "schatting". | "Maak mijn week goedkoper" werkt. | Stelt Griekse salade voor in december bij 4 °C. Geen echte prijzen. "Dit menu € 17,40" voor 2 dagen (A-002). | Deels. |
| **Dagelijkse gebruiker** | Ja. | Ja. | Week: eerst scrollen voor je een gerecht ziet (A-005). Assistent begrijpt weinig (A-033). | Deels. |

**Te veel stappen of invullen:**
- Inplannen vanaf een recept via een kaal datumveld (A-022).
- De lijst moet je zelf aanvullen (A-027).

**Terugvindbaarheid:**
- Recepten zitten onder "Keuken".
- "Mijn keuken" in Instellingen gaat over je oven (A-031).

**Onnodige schermen:**
- Dubbele "Terug".
- Dubbele titel "Boodschappen".

### 6.2 Dubbele functies en verwarrende namen
- **Vijf ingangen** om de week te vullen:
  - "Vul aan met voorstellen";
  - "Laat Foodlo kiezen";
  - "Stel mijn week samen";
  - "Vraag de assistent";
  - "Slim aanvullen". Dat laatste gaat over de lijst, niet over de week.
- **Twee assistenten:** /assistent (week) en "Vraag het Foodlo" op een recept, met andere mogelijkheden.
- **"Keuken"** (tab) tegenover **"Mijn keuken"** (toestellen).
- **"Aanmelden"** tegenover **"Inloggen"** op hetzelfde scherm.
- **Tagline** "Ontdek je volgende favoriete recept" tegenover de visie "persoonlijke kookassistent".

### 6.3 Visueel
**Sterk:**
- warme kleuren;
- serif-titels;
- grote knoppen;
- rustige kaarten;
- Vandaag-kaart met foto;
- consistente testmodus-labels.

**Zwak:**
- **Week op 390 px:** titel, Opties, planningkeuze, weekband en kostkaart. Geen gerecht te zien (scherm 02).
- **Bij 200 % tekst:** alleen "Weekmenu", "Opties" en "Mijn planni…" (scherm 03).
- **Maaltijdkaarten** met 4–8 knoppen maken de week onrustig (scherm 17).
- **Desktop:** het weekraster begint met zeven lege "Ontbijt + Toevoegen"-vakken (scherm 04).
- **Recept bij 200 %:** "Ter…" en vier actieknoppen vóór de foto (scherm 36).
- **Lege toestanden:** de bibliotheek spreekt van filters terwijl er niets is (scherm 10).
- **Demo-inhoud:** "Stoofvlees met frietjes" zonder frietjes. Een gebruiker met een volle week maar 0 recepten. BCC: "Nog nooit actief" bij "Actief vandaag 1" (A-045).

---

## 7. Samenhangproblemen (ketens getest)

| Keten | Resultaat |
|---|---|
| Opgeslagen recept → planning → lijst | ✅ Werkt in één stap, met ongedaan maken. |
| Weekvoorstel bewaren (volgende week) → lijst | ❌ "lijst: niets nieuw". Pas later via Slim aanvullen (A-004). |
| Weekmenu → lijst algemeen | ⚠️ Lijst 6 items, terwijl "24 dingen ontbreken". Je moet het zelf aanzetten (A-027). |
| Personen/mee-eters → waarschuwingen | ✅ Week, Vandaag, lijst ("Niet voor Gust"), kookstand, vervangen: overal dezelfde regel. |
| Allergie overal | ⚠️ Regel is overal gelijk. Maar: Ontdek-detail zonder controle, pesto niet herkend (A-019), opslag alleen op het toestel (A-035). |
| Vervangen (assistent) → lijst en kost | ✅ "Gedaan · lijst: 4 erbij", kost −€ 8,60, ongedaan maken. |
| Voorraad → lijst | ⚠️ "Al in huis?"-groep en "Heb ik al" werken. Bij "niet bijhouden" spreekt de uitleg de berekening tegen (A-030). |
| Restjes → planner | ⚠️ Na het koken wordt een restje gevraagd. De assistent kent restjes. In de planner niet verder getest. |
| Makerrecept plannen zoals eigen | ✅ Gesponsord makerrecept heeft "Inplannen" en "Op mijn lijst" zoals een eigen recept. ⚠️ Een Foodlo-keuken-idee moet eerst "Toevoegen aan mijn recepten" en heeft geen hoeveelheden. |
| Assistent kent huidige maaltijd | ❌ /assistent kent de week, niet het recept dat je bekijkt of kookt. Er zijn twee aparte assistenten. |
| Premium/makerrechten overal | ✅ Volgens eerdere tests (BUG-180, -184) en de code. Niet opnieuw getest. |
| Dubbele invoer | Allergieën staan zowel bij "Kennismaking aanpassen" als bij "Mijn allergieën en voorkeuren". Lotte bestaat als profiel en als uitgenodigd account (A-036). |

---

## 8. Visie en onderscheidend vermogen — eerlijke antwoorden

**Waarom zou je Foodlo dagelijks openen?**
Vandaag zegt wat je eet, wanneer je moet beginnen en wat er nog ontbreekt. Dat is een echte dagelijkse reden. Maar alleen als je week al gepland is, en dat laatste lukt Foodlo zelf te weinig.
→ Verbetering: planner vult de week ook uit de catalogus (A-001). Vandaag biedt bij een lege avond meteen drie passende ideeën.

**Is het beter dan een gewone receptenapp?**
Ja in de keten (plannen → lijst → koken met mee-eters) en in veiligheid. Nee in inhoud: de eigen catalogus is dun (geen hoeveelheden), import uit foto's en sociale media is niet bewezen.
→ Verbetering: volwaardige startcatalogus en echte importtests op staging.

**Is de planner intelligent genoeg?**
De logica is goed: harde filters, score, reden, alternatieven, budget, weer en seizoen. De uitkomst niet: met een realistisch klein kookboek komt er een half lege week uit, en een koude salade in december.
→ Verbetering: catalogus mee laten tellen, uitleg welke voorwaarde het krapst is, seizoen zwaarder laten wegen, feedback zichtbaar laten meewegen.

**Is bewaren uitzonderlijk eenvoudig?**
Tekst plakken wel. De rest is niet aangetoond: foto alleen met AI, links niet testbaar hier, geen PDF/spraak/meerdere foto's. Het startscherm is overvol.
→ Verbetering: eerst kiezen, dan pas het formulier. Foto-testadapter in de demo. Later OCR op het toestel.

**Voelt het als één assistent?**
Nog niet. Er zijn twee assistenten en vijf planner-ingangen. De assistent begrijpt "Wat eten we vandaag?" verkeerd.
→ Verbetering: één "Vraag Foodlo" met de context van het scherm. Regels voor de 20 meest gestelde vragen.

**Is het beter voor een gezin?**
Ja, dit is de sterkste kant: wie eet mee, waarschuwingen zonder de reden te verraden, gezinsmenu en gezinslijst. Maar het rust in productie op opslag op het toestel (0009/0010), en de demo staat vol rode waarschuwingen.

**Zijn creator- en partnerfuncties logisch?**
Ja, als structuur: makers, volgen, abonnement in testmodus, gelabelde campagnes, moderatie, uitbetalingen "zou". Ze zijn goed gescheiden van de consumentenervaring. Ze voegen nu nog weinig toe aan de gebruiker, en het label "Gesponsord" valt weg op het recept.

**Is er een reden voor Premium?**
Nee. Alles blijft gratis, Premium = seizoenskalender + 3 sjablonen.
→ Kandidaten: onbeperkte foto-import en slimme hulp, meerdere weken plannen, gezinsprofielen op alle toestellen, echte winkelprijzen. Eerst navragen bij gebruikers.

**Is het bruikbaar zonder uitleg?**
Vandaag, kookstand en lijst: ja. Week, Recept toevoegen en de assistent: niet zonder zoeken.

**Wat ontbreekt om aanbevolen te worden?**
Een "wow" in de eerste 5 minuten:
1. bewaar een recept van Instagram of een foto;
2. krijg meteen een volle, passende week;
3. met een kloppende lijst.

Vandaag lukt stap 1 alleen met plakken, stap 2 niet bij een klein kookboek, en stap 3 alleen na "Zet erop".

---

## 9. Geprioriteerde verbeterlijst

**Veilig = veilig in app-code:** zonder migratie, zonder fundamentele productkeuze, zonder gevoelige gegevensverwerking te wijzigen.

| # | Id | Prio | Veilig | Verbetering |
|---|---|---|---|---|
| 1 | A-019 | P0 | ✅ | Samengestelde ingrediënten (pesto, praliné, satésaus, granola, marsepein …) als "kan noten bevatten". Veiligheidsregel ook op Ontdek-detail. |
| 2 | A-001 | P0 | ✅* | Planner vult aan uit de catalogus en gevolgde makers, gelabeld, met dezelfde veiligheidscontrole. *Hangt af van de kwaliteit van de catalogus (A-018). |
| 3 | A-035 | P0 | ❌ | Allergieën op het account (migratie 0009/0010, akkoord). Tot dan een melding op een ander toestel. |
| 4 | A-032 | P1 | ✅ | "Wat eten we vandaag/morgen?" → toon het geplande gerecht, geen vervanging. |
| 5 | A-005 | P1 | ✅ | Week: eerste maaltijd boven de vouw op 390 px en bij 200 %. |
| 6 | A-027 | P1 | ✅ | Lijst: "Je weekmenu vraagt nog N dingen — Zet ze erop" als hoofdkaart. |
| 7 | A-040 | P1 | ✅ | Lege bibliotheek: echte lege toestand + "Kies startrecepten". |
| 8 | A-039 | P1 | ✅ | Registreren in de nep-databank + E2E-test eerste keer. |
| 9 | A-020 | P1 | ✅ | "Gesponsord" ook op detail, kookstand en weekmenu. |
| 10 | A-003 | P1 | ✅ | Lege dagen: zeg welke voorwaarde het krapst is + 3 uitwegen. |
| 11 | A-002 | P1 | ✅ | "Dit menu … voor 2 van 7 dagen". |
| 12 | A-004 | P1 | ✅ | Na bewaren van een weekvoorstel: "Nu op je lijst zetten?". |
| 13 | A-006 | P1 | ✅ | Eén hoofdknop "Plan mijn week". "Slim aanvullen" hernoemen en naar Lijst verplaatsen. |
| 14 | A-015 | P1 | ✅ | Recept toevoegen: eerst kiezen, dan het formulier. |
| 15 | A-022 | P1 | ✅ | Inplannen met dagknoppen en een waarschuwing bij een bezette dag. |
| 16 | A-033 | P1 | ✅ | Assistent: "past … voor X", "maak … glutenvrij", kookvragen via vaste tips; één ingang. |
| 17 | A-037 | P1 | ✅ | Bij een allergie (niet dieet) korte bevestiging bij handmatig plannen. |
| 18 | A-011 | P1 | ✅ | Testadapter voor foto-import in de demo (gelabeld). |
| 19 | A-038 | P1 | ✅ | BUG-204 (andere agent). |
| 20 | A-036 | P1 | ❌ | Kindprofiel koppelen aan het uitgenodigde account (gevoelig). |
| 21 | A-031 | P1 | ❌ | Tab "Keuken" → "Recepten"; "Mijn keuken" → "Mijn kookprofiel" (beslissing). |
| 22 | A-018 | P1 | ❌ | Volledige startcatalogus (inhoud + beeldrecht). |
| 23 | A-012 | P1 | ❌ | Importtests met echte links op staging. |
| 24 | P2-reeks | P2 | meestal ✅ | Zie hieronder. |
| 25 | P3-reeks | P3 | — | Zie JSON. |

**P2-reeks (#24):**
- maaltijdkaart vereenvoudigen (A-007);
- desktop-raster (A-008);
- seizoen zwaarder laten wegen (A-009);
- tijd en soort uit tekst (A-014);
- 200 %-afkappingen (A-021, A-043);
- spraak in de kookstand (A-025);
- basisvoorraad niet op de lijst (A-028);
- voorraaduitleg (A-030);
- tagline (A-041);
- demodata (A-045).

## 10. Verbeterd tijdens de audit
Deel 2 (herstel), branch `claude/sleepy-euler-eghoc3`. Beelden: `docs/foodlo/audit-schermen/<id>-voor.jpg` en `<id>-na.jpg` (390 px, licht).

| Bevinding | Prio | Wat de gebruiker merkt | Test | Commit | Beeld |
|---|---|---|---|---|---|
| A-019 | P0 | Pesto, praliné, marsepein, frangipane, nougat, granola, satésaus/kipsaté, hummus/tahin, worcestersaus, surimi, sojasaus (gluten), aioli, bouillon (selder) … tellen als mogelijk allergeen, met "pesto (kan noten bevatten)". Een idee in Ontdek toont nu "Niet geschikt voor Lotte" zoals het recept; wie Foodlo niet kon nakijken wordt bij naam genoemd. Voorstel 0026 (niet uitgevoerd) zet dezelfde woorden in de serverlijst. | unit (30+ gevallen, geen vals alarm bij banaan/paneermeel/havermout/tamarinde), PGlite 0026 25/25, E2E verbeteringen-v2 | `8cb5009` | A-019-voor/na |
| A-003 · A-002 | P1 | Bovenaan "Voor 5 dagen vond Foodlo niets" met drie uitwegen (gerecht mag twee keer · Ideeën uit Ontdek · Recept toevoegen); per dag "Voor Gust passen 3 van je 9 recepten" (naam en aantal, nooit de reden); kost "voor 2 van 7 dagen". | unit legeDagUitleg, E2E verbeteringen-planner | `0421f9d` | A-003-voor/na |
| A-040 · A-039 | P1 | Demo-registratie werkt (nieuwe, lege gebruiker). Een leeg kookboek zegt "Je kookboek is nog leeg" met drie manieren, ook in Stel je week samen. | E2E verbeteringen-start (account maken → leeg kookboek → week) | `0421f9d` | A-039/A-040-voor/na |
| A-032 · A-033 | P1 | "Wat eten we vandaag?" toont het geplande gerecht en verandert niets. "Past stoofvlees voor Gust?", "Maak de bolognese vegetarisch" (opent Pas aan op het recept met het voorstel) en kookvragen krijgen een antwoord. | unit opdrachten/acties (+14), E2E verbeteringen-v2, week-assistent | `ba7bace` | A-032/A-033-voor/na |
| A-005 · A-008 · A-043 | P1 | Op 390 px staat het eerste gerecht boven de vouw: weekband in één rij, "Hele week" naast "Vandaag", kostkaart onder de dag, lege momenten als kleine knoppen "Nog vrij". "Mijn planning" wordt niet meer afgekapt. Bij 200 % tekst past het gerecht nog altijd niet boven de vouw. | visuele controle 390 px licht + Extra duidelijk 200 %, E2E mobiel-390 kernflow/personas/navigatie | `e82f484` | A-005-voor/na |
| A-006 | P1 | Elke ingang zegt wat ze doet ("Laat Foodlo kiezen — één gerecht voor één dag", "Stel mijn week samen — alle lege dagen in één keer" …); "Slim aanvullen" heet op Week "Zet wat je nodig hebt op je lijst". Niets verwijderd. | E2E kringloop, week-voorstel, week-assistent | `e82f484` | — |
| A-027 | P1 | Bovenaan de lijst (telefoon): "Je weekmenu vraagt nog N dingen … Zet ze op mijn lijst". | E2E verbeteringen-v2, kringloop | `e82f484` | A-027-voor/na |
| A-004 | P1 | Na het bewaren van een menu verder dan 7 dagen vooruit: "Nu al op je lijst zetten?" (Ja / Later), met ongedaan maken. | E2E verbeteringen-planner | `e82f484` | — |
| A-020 | P1 | "Gesponsord · In samenwerking met …" staat ook op het receptdetail en in de kookstand zolang de campagne loopt. | E2E verbeteringen-v2 | `e82f484` | A-020-voor/na |
| A-022 · A-037 | P1 | Inplannen vanaf een recept met dagknoppen (14 dagen, "Nog vrij"/"x gepland", standaard de eerste vrije dag); bij een bezette dag "Vervang … / Zet het erbij". Kan er een allergeen in zitten voor wie meeëet, dan eerst "Toch inplannen?" (niet bij alleen dieet). | E2E verbeteringen-v2, personas | `e82f484` | A-022-voor/na |
| A-015 | P1 | "Nieuw recept" toont eerst de keuze en het naamveld; ingrediënten, bereiding en foto pas na "Zelf typen", een naam of inlezen. | E2E verbeteringen-v2, kernflow, receptinvoer | `0c4ca45` | A-015-voor/na |
| A-011 | P1 | In de demo werkt "Foto van recept" als gelabelde testmodus (vast voorbeeld, "de foto werd niet echt gelezen"). Echte herkenning blijft AI met credits; OCR op het toestel is nog open. | unit, E2E verbeteringen-v2, receptinvoer | `0c4ca45` | — |
| A-041 · A-014 | P2 | Aanmeldscherm: "Je persoonlijke kookassistent: plannen, boodschappen, koken", overal "Aanmelden". Tekst plakken leest de tijd op de regel met personen en raadt soep/salade/nagerecht. | unit recept-tekst, E2E aanmelden, recepten-bronnen | `e013f83` | A-041-voor/na |

**Niet opgelost, en waarom**
- **A-001** (planner kiest ook uit Ontdek): niet gebouwd. De catalogus heeft geen hoeveelheden (A-018), dus lijst en kost zouden niet kloppen; en het is beslissing 1. Tussenstap: de lege-dagen-uitweg hierboven.
- **A-021 / rest van A-043**: "Ter…" in de receptkop bij 200 % nog niet aangepakt.
- **A-045** (demodata stoofvlees zonder frietjes): niet aangepast, omdat veel bestaande tests op de huidige demohoeveelheden rekenen.
- **A-030, A-028, A-007, A-009, A-025, A-029, A-042**: niet aangepakt in deze ronde (P2/P3).
- **A-037** is gebouwd als korte bevestiging; dat was ook beslissing 4. Wil de eigenaar het niet, dan is het één prop (`waarschuwing`) in `PlanKiezer`.
- Server: zonder migratie 0010 + 0026 controleert alleen het toestel; leden die hun gegevens niet delen, worden op Ontdek eerlijk "niet nagekeken" genoemd.

**Testen (echte uitkomsten, 1 december 2026)**
- `tsc --noEmit`: 0 fouten. Vitest: 107 bestanden, 1333/1333 groen. Lint-ratchet t.o.v. `origin/v2/dev`: 0 ✗.
- PGlite `tests/rls/alles.mjs`: 39/39 zoals verwacht (nieuw: `allergeen-woorden-0026.mjs`, 25/25).
- Volledige E2E telefoon + desktop (één run, `--trace off`): 654 geslaagd, 1 mislukt, 78 overgeslagen (opzettelijk, bv. SCHERMEN/HERSTEL-specs). De ene mislukking (`budget.spec` op telefoon) bleek een echte fout: bewaren tijdens het laden van je profiel landde alleen op het toestel (BUG-210). Opgelost; daarna `budget.spec` 12/12 (3× herhaald, telefoon + desktop).
- kwaliteit-20 op alle 5 geconfigureerde projecten (telefoon, desktop, mobiel-360, tablet-768, groot-duidelijk): 100/100. Een 6e project (iPhone/WebKit) is in deze omgeving niet ingesteld.
- Flaky gezien: `kringloop.spec` (desktop) en `navigatie` rondleiding stap 9 elk één keer tijdens een run waarin de code wijzigde; kringloop had een race in de test zelf (BUG-209, gedicht), de rondleiding slaagde daarna in elke run.
- Schermen: `npm run schermen` voor en na; galerij in `docs/foodloapp-v2/schermen/actueel/README.md`.

## 11. Beslissingen voor de eigenaar
1. **Mag de planner uit de Foodlo-catalogus en gevolgde makers kiezen** (en dat recept bij bewaren naar je kookboek kopiëren)? Aanbevolen: ja, gelabeld "nieuw voor jou".
2. **Lijst automatisch laten meelopen met het weekmenu**, of telkens vragen? Aanbevolen: na elke weekwijziging één keer vragen, met "altijd doen" als keuze.
3. **Naamgeving**: tab "Keuken" → "Recepten"; "Mijn keuken" → "Mijn kookprofiel"; tagline "Je persoonlijke kookassistent".
4. **Bevestiging bij het handmatig plannen van een gerecht met een allergeen** voor wie meeëet (niet bij dieet of voorkeur)?
5. **Migraties 0009/0010** (allergieën en gezinsleden op het account): eerst staging en back-up.
6. **Startcatalogus**: wie schrijft of levert volledige recepten en foto's (beeldrecht)?
7. **Premium-inhoud**: welke echte meerwaarde, na gebruikersgesprekken?
8. **AI op staging**: sleutel en budget om foto-, link- en assistentkwaliteit te meten.

## 12. Nodig vóór testomgeving en productie

**Testomgeving (staging):**
- aparte Supabase met back-up;
- migraties 0008–0025 in volgorde (RLS 0002/0018/0025 met akkoord);
- AI-sleutel met laag budget;
- netwerk naar receptsites;
- 20 echte links per bron;
- echte toestellen (iPhone Safari, Android Chrome, VoiceOver/TalkBack);
- registratie van een echte nieuwe gebruiker.

**Productie:**
- A-019 en A-035 opgelost (allergieveiligheid op alle toestellen);
- A-001 of een eerlijk alternatief, zodat een nieuwe gebruiker een eerste week krijgt;
- label "Gesponsord" overal (A-020) vóór er één campagne live gaat;
- 2FA op de server (BUG-095);
- kortere JWT-duur;
- BUG-097 (RLS `is_admin`);
- geen betaalde functie live zonder gekozen provider, btw/KYC en juridische review;
- volledige E2E-run en schermrondgang groen op de releasecommit.
