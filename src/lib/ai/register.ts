/**
 * M10-D (DEEL 5) — Centraal register van alle AI-aanroepen van Foodlo.
 *
 * Eén plek voor: welk model (het kleinste dat volstaat), welke kostenregel (`credit_costs`-feature),
 * welke limiet, wat er naar buiten gaat, welke privacylaag het opschoont, welke veiligheidscontrole
 * de uitvoer krijgt vóór ze getoond wordt, en wat de app doet zonder AI.
 *
 * Regels (AI_ARCHITECTURE.md):
 * - Alle aanroepen gebeuren op de server (`createServerFn`); de sleutel komt nooit in de browser.
 * - Allergie, dieet, gezondheid en namen van gezinsleden gaan nooit mee (`voorAI`, `titelsVoorAI`).
 * - Elke uitvoer die eten voorstelt, gaat op het toestel door de harde regels van `veiligheid.ts`.
 * - Elke taak heeft een weg zonder AI.
 * - Kosten: tokens en kost per actie via `metCredits` → `ai_usage` (zonder vraagtekst), aanroep +
 *   duur + foutcode via `ai_events` (zonder vraagtekst of gebruikers-id).
 *
 * Dit bestand roept zelf niets aan: het is configuratie + documentatie die door tests bewaakt wordt
 * (`register.test.ts`, `uitgaand-privacy.test.ts`).
 */

/** De modellen, centraal. Wijzigen = één regel hier (en de kostentabel nakijken). */
export const AI_MODELLEN = {
  /** Snel en goedkoop: tekst, foto lezen, korte antwoorden. Standaard voor bijna alles. */
  tekst: "google/gemini-3.8-flash",
  /** Alleen waar het model gerechten moet kennen of uitschrijven (ideeën, recept van een naam). */
  zoek: "openai/gpt-6-astra",
  /** Alleen voor "foto maken" van een gerecht zonder foto. */
  beeld: "openai/gpt-image-2.5-sunburst",
} as const;

export type ModelSoort = keyof typeof AI_MODELLEN;

/**
 * Tijdslimieten (ms). Een AI-aanroep die blijft hangen, mag de app niet laten wachten: na deze tijd
 * breekt de server af en toont de app de weg zonder AI ("Probeer het straks opnieuw").
 */
export const AI_TIJDSLIMIET_MS = {
  /** Hele antwoord van de gateway (gestreamd), inclusief lange receptimport. */
  gateway: 90_000,
  /** Vertalen van korte teksten. */
  vertalen: 30_000,
  /** Beeld maken. */
  beeld: 60_000,
  /** Staging-taalmodel (Vraag Foodlo), zie taalmodel.ts. */
  taalmodel: 8_000,
} as const;

/** Wat er naar het externe model gaat, als categorie (voor de privacytoets en de documentatie). */
export type Uitgaand =
  | "receptinhoud" // tekst/foto van een recept dat de gebruiker zelf aanlevert (geen persoonsgegevens gevraagd)
  | "gerechtnaam" // een naam van een gerecht
  | "titels" // titels van eigen recepten, opgeschoond met titelsVoorAI
  | "smaakwens" // "liever niet", opgeschoond met voorAI
  | "vrije-vraag" // vraag van de gebruiker, opgeschoond met voorAI (+ namen weg op het toestel)
  | "foto" // foto van een gerecht of ingrediënten
  | "interfacetekst" // vaste teksten van de app
  | "maand-sfeer"; // maand en weer-sfeer (geen locatie)

/** Hoe de uitvoer veilig gemaakt wordt vóór ze getoond wordt. */
export type Nacontrole =
  | "nakijken-voor-bewaren" // recept wordt eerst als voorstel getoond (NieuwReceptControle/AllergieWaarschuwing)
  | "ideeTitelToegelaten" // veiligheid.ts: titel met allergeen of buiten dieet valt af
  | "toetsVervangers" // vervangingen.ts: elke vervanger tegen allergie/dieet van wie meeëet
  | "filterAntwoord" // taalmodel.ts: antwoordtekst met allergeen/buiten dieet niet tonen
  | "engine-filters" // Vraag Foodlo: dezelfde opdrachten, door de planner- en veiligheidsfilters
  | "geen-eten"; // uitvoer stelt geen eten voor (vertaling, foto)

export type AiTaak = {
  id: string;
  /** Naam van de serverfunctie. */
  functie: string;
  /** Bestand van de serverfunctie. */
  bestand: "src/lib/ai.functions.ts" | "src/lib/vertaal.functions.ts";
  model: ModelSoort | "taalmodel-provider";
  /** Kostenregel in `credit_costs` (metCredits). null = geen credits, wel een eigen rem. */
  feature: string | null;
  /** Extra rem bovenop de credits (dag/maandlimiet zitten al in metCredits). */
  rem: string;
  uitgaand: readonly Uitgaand[];
  /** Waar de privacylaag zit (server-side). */
  privacy: string;
  nacontrole: Nacontrole;
  /** Wat de app doet zonder AI (geen sleutel, uitgezet, limiet, fout). */
  terugval: string;
};

export const AI_TAKEN: readonly AiTaak[] = [
  {
    id: "import_url",
    functie: "importRecipeFromUrl",
    bestand: "src/lib/ai.functions.ts",
    model: "tekst",
    feature: "import_url",
    rem: "credits + cache (url)",
    uitgaand: ["receptinhoud"],
    privacy: "alleen de inhoud van de pagina; eerst JSON-LD/microdata zonder AI",
    nacontrole: "nakijken-voor-bewaren",
    terugval: "JSON-LD → microdata → receptZonderAi (link-zonder-ai.ts) → handmatig",
  },
  {
    id: "gerecht_foto",
    functie: "recipeFromPhoto",
    bestand: "src/lib/ai.functions.ts",
    model: "tekst",
    feature: "gerecht_foto",
    rem: "credits",
    uitgaand: ["foto"],
    privacy: "alleen de foto die de gebruiker kiest",
    nacontrole: "nakijken-voor-bewaren",
    terugval: "handmatig invoeren",
  },
  {
    id: "import_foto",
    functie: "importRecipeFromScreenshot",
    bestand: "src/lib/ai.functions.ts",
    model: "tekst",
    feature: "import_foto",
    rem: "credits",
    uitgaand: ["foto"],
    privacy: "alleen de gekozen schermafbeeldingen",
    nacontrole: "nakijken-voor-bewaren",
    terugval: "tekst plakken of handmatig",
  },
  {
    id: "import_tekst",
    functie: "importRecipeFromText",
    bestand: "src/lib/ai.functions.ts",
    model: "tekst",
    feature: "import_tekst",
    rem: "credits + cache (tekst)",
    uitgaand: ["receptinhoud"],
    privacy: "alleen de geplakte recepttekst",
    nacontrole: "nakijken-voor-bewaren",
    terugval: "receptregels zelf ontleden (recept-tekst.ts) of handmatig",
  },
  {
    id: "ingredienten_foto",
    functie: "recognizeIngredients",
    bestand: "src/lib/ai.functions.ts",
    model: "tekst",
    feature: "ingredienten_foto",
    rem: "credits",
    uitgaand: ["foto"],
    privacy: "alleen de foto",
    nacontrole: "nakijken-voor-bewaren",
    terugval: "ingrediënten typen",
  },
  {
    id: "suggesties",
    functie: "ontdekSuggesties",
    bestand: "src/lib/ai.functions.ts",
    model: "tekst",
    feature: "suggesties",
    rem: "credits + cache",
    uitgaand: ["titels", "maand-sfeer"],
    privacy: "titelsVoorAI op favorieten en bekende titels",
    nacontrole: "ideeTitelToegelaten",
    terugval: "startcatalogus + regels (suggesties.ts)",
  },
  {
    id: "foto_maken",
    functie: "gerechtFoto",
    bestand: "src/lib/ai.functions.ts",
    model: "beeld",
    feature: "foto_maken",
    rem: "credits",
    uitgaand: ["gerechtnaam"],
    privacy: "alleen de titel",
    nacontrole: "geen-eten",
    terugval: "geen foto (kleurvlak met initialen)",
  },
  {
    id: "gerecht_voorstellen",
    functie: "gerechtVoorstellen",
    bestand: "src/lib/ai.functions.ts",
    model: "zoek",
    feature: "suggesties",
    rem: "credits + cache",
    uitgaand: ["gerechtnaam"],
    privacy: "alleen de getypte gerechtnaam",
    nacontrole: "nakijken-voor-bewaren",
    terugval: "zoeken in eigen recepten en de Foodlo-keuken",
  },
  {
    id: "recept_van_naam",
    functie: "receptVanNaam",
    bestand: "src/lib/ai.functions.ts",
    model: "zoek",
    feature: "import_tekst",
    rem: "credits + cache",
    uitgaand: ["gerechtnaam", "smaakwens"],
    privacy: "hintVoorAI (\"Vermijd: …\" opgeschoond)",
    nacontrole: "nakijken-voor-bewaren",
    terugval: "handmatig of uit de Foodlo-keuken",
  },
  {
    id: "web_zoeken",
    functie: "zoekReceptenOpWeb",
    bestand: "src/lib/ai.functions.ts",
    model: "tekst",
    feature: "web_zoeken",
    rem: "credits + cache 24 u (geen taalmodel: model \"geen\")",
    uitgaand: ["gerechtnaam"],
    privacy: "alleen de zoekterm; geen taalmodel",
    nacontrole: "nakijken-voor-bewaren",
    terugval: "eigen recepten en Foodlo-keuken",
  },
  {
    id: "weekmenu_ideeen",
    functie: "weekmenuIdeeen",
    bestand: "src/lib/ai.functions.ts",
    model: "zoek",
    feature: "suggesties",
    rem: "credits + cache",
    uitgaand: ["titels", "smaakwens", "maand-sfeer"],
    privacy: "voorAI op 'vermijd' en 'wensen', titelsVoorAI op bekende titels",
    nacontrole: "ideeTitelToegelaten",
    terugval: "planner-engine met eigen recepten en Foodlo-keuken",
  },
  {
    id: "stappen_verbeteren",
    functie: "verbeterStappen",
    bestand: "src/lib/ai.functions.ts",
    model: "tekst",
    feature: "import_tekst",
    rem: "credits + cache",
    uitgaand: ["receptinhoud"],
    privacy: "alleen de stappen van het recept",
    nacontrole: "nakijken-voor-bewaren",
    terugval: "stappen blijven zoals ze zijn",
  },
  {
    id: "kookhulp",
    functie: "assistentHulp",
    bestand: "src/lib/ai.functions.ts",
    model: "tekst",
    feature: "assistent",
    rem: "credits + 30 per gebruiker per dag (Venster)",
    uitgaand: ["vrije-vraag", "gerechtnaam"],
    privacy: "voorAI op vraag en recepttitel",
    nacontrole: "filterAntwoord",
    terugval: "vaste tips (vragen.ts, vervangingen.ts)",
  },
  {
    id: "vraag_foodlo",
    functie: "vraagFoodloTaalmodel",
    bestand: "src/lib/ai.functions.ts",
    model: "taalmodel-provider",
    feature: "assistent",
    rem: "credits + per gebruiker per dag (Venster) + dagbudget in euro (staging) + cache",
    uitgaand: ["vrije-vraag", "gerechtnaam"],
    privacy: "bereidVoorAI op het toestel (namen → 'iemand') + voorAI op de server",
    nacontrole: "engine-filters",
    terugval: "intentlaag zonder AI (intentie.ts)",
  },
  {
    id: "vertalen",
    functie: "translateTexts",
    bestand: "src/lib/vertaal.functions.ts",
    model: "tekst",
    feature: null,
    rem: "40 per bezoeker per 10 min + plafond per uur + cache",
    uitgaand: ["interfacetekst", "receptinhoud"],
    privacy: "geen profiel; recepttekst alleen als de gebruiker vertalen kiest",
    nacontrole: "geen-eten",
    terugval: "tekst blijft Nederlands",
  },
];

export function modelVoor(soort: ModelSoort): string {
  return AI_MODELLEN[soort];
}
