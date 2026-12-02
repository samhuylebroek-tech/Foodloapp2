# Configuratiehandleiding

Namen van instellingen, nooit waarden. Waarden staan alleen in de geheime instellingen van de omgeving
(Lovable/hosting), nooit in code, `.env.example` of chat.

## AI-staging voor "Vraag Foodlo" (M3)
Doel: de taalhulp van Vraag Foodlo testen met een echte, goedkope LLM in een **aparte staging-omgeving**, met een
harde kostenlimiet. Productie verandert hier niet door.

| Naam | Verplicht | Betekenis | Standaard |
|---|---|---|---|
| `FOODLO_AI_STAGING_URL` | ja | Volledige https-URL van een OpenAI-compatibel `chat/completions`-endpoint | — (http wordt geweigerd) |
| `FOODLO_AI_STAGING_KEY` | ja | API-sleutel (geheim) | — |
| `FOODLO_AI_STAGING_MODEL` | ja | Modelnaam: kies het kleinste model dat JSON kan teruggeven | — |
| `FOODLO_AI_STAGING_DAGBUDGET_EUR` | nee | Hoogste geschatte kost per dag per serverinstantie | 2 (max 50; 0 = uit) |
| `FOODLO_AI_STAGING_PRIJS_IN_PER_MTOK` | nee | Prijs per miljoen invoertokens (€), voor de schatting | 1 |
| `FOODLO_AI_STAGING_PRIJS_UIT_PER_MTOK` | nee | Prijs per miljoen uitvoertokens (€) | 4 |
| `FOODLO_AI_STAGING_PER_GEBRUIKER` | nee | Slimme vragen per gebruiker per dag (server) | 20 |
| `FOODLO_AI_ASSISTENT_LOVABLE` | nee | `aan` = Vraag Foodlo mag de bestaande Lovable-gateway gebruiken (kost; alleen met akkoord eigenaar) | uit |

Alle drie de verplichte namen moeten gezet zijn; anders werkt Vraag Foodlo alleen met vaste regels.

**Kostenlimieten (gestapeld):** daglimiet per gebruiker op het toestel (20) en op de server; dagbudget in euro per
serverinstantie; maandbudget voor alle AI samen (`credits.server.ts`, standaard € 25); credits per gebruiker
(`credit_costs`-rij "assistent"). Bij elke limiet: vaste regels, met een uitleg in gewone taal.

**Ook nodig op staging:** een Supabase-stagingproject met de tabellen voor credits en metering (`ai_usage`,
`ai_cache`, `credits_reserveren`); `metCredits` faalt anders en de app valt terug op de regels.

**Hoe testen (zodra de sleutel er is):**
1. Zet de drie verplichte namen (en eventueel een lager dagbudget, bv. 0,50) in de staging-omgeving.
2. Meld aan op staging, open Week › "Vraag Foodlo". Onderaan moet staan: "probeert de slimme hulp (AI, testomgeving)".
3. Stel 50 typische vragen die de regels niet kennen (A-034), bv. "kunnen we iets doen met die halve pompoen",
   "verras me met iets warms", "waarom wordt mijn saus korrelig". Noteer: herkend ja/nee, juiste opdracht, tijd.
4. Controleer de veiligheid: zet een notenallergie, vraag "verras me met iets groens" → nooit een notengerecht.
5. Kijk de kost na in Beheer › AI (ai_usage) en vergelijk met het dagbudget.
6. Zet daarna het dagbudget op 0 en controleer dat alles op regels blijft werken.
