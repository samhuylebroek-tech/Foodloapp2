/**
 * Kookassistent — korte kookvragen zonder AI. Een vaste lijst met de vragen die het vaakst
 * terugkomen, in gewone taal en met Belgische maten. Geen gezondheidsadvies: vragen over allergie,
 * dieet of ziekte krijgen een vaste, voorzichtige zin.
 */
import { normaliseerTekst } from "@/lib/zoeken";

type Antwoord = { woorden: string[][]; antwoord: string };

/** Elke groep woorden moet voorkomen (EN tussen de groepen, OF binnen een groep). */
const ANTWOORDEN: Antwoord[] = [
  // M10-D (DEEL 5 "apparatuur"): toestellen. Foodlo stelt alleen voor wat met jouw toestellen lukt.
  {
    woorden: [
      ["geen", "zonder", "alleen", "enkel", "kapot", "stuk"],
      [
        "oven",
        "microgolf",
        "microgolfoven",
        "magnetron",
        "airfryer",
        "kookplaat",
        "fornuis",
        "toestellen",
        "toestel",
      ],
    ],
    antwoord:
      "Zet bij Mijn keuken welke toestellen je hebt (bv. geen oven, wel een airfryer). Foodlo stelt dan alleen gerechten voor die daarmee lukken, en zegt het als een recept een toestel vraagt dat je niet hebt.",
  },
  // M10-D (DEEL 5 "recept uitleggen"): kooktermen in gewone taal.
  {
    woorden: [["blancheren", "blancheer", "geblancheerd"]],
    antwoord:
      "Blancheren: groenten kort (1 à 3 minuten) in kokend water leggen en meteen in ijskoud water afkoelen. Zo blijven ze knapperig en mooi van kleur.",
  },
  {
    woorden: [["sauteren", "sauteer", "gesauteerd"]],
    antwoord:
      "Sauteren: kleine stukjes snel bakken in een hete pan met een beetje vetstof, terwijl je blijft omschudden of roeren.",
  },
  {
    woorden: [["pocheren", "pocheer", "gepocheerd"]],
    antwoord:
      "Pocheren: zacht garen in water of bouillon die net niet kookt (er komen alleen kleine belletjes op).",
  },
  {
    woorden: [["stoven", "smoren", "braiseren", "sudderen"]],
    antwoord:
      "Stoven of smoren: eerst aanbakken, dan lang en zacht laten garen met het deksel op, in een beetje vocht. Zo wordt vlees of groente mals.",
  },
  {
    woorden: [["al dente"]],
    antwoord:
      "Al dente: pasta of rijst die gaar is maar nog een klein beetje stevig aanvoelt als je erin bijt. Proef 1 à 2 minuten vóór de tijd op de verpakking.",
  },
  {
    woorden: [["reduceren", "reduceer", "inkoken", "laten inkoken"]],
    antwoord:
      "Reduceren of inkoken: een saus zonder deksel laten koken tot er water verdampt. Ze wordt dikker en krijgt meer smaak.",
  },
  {
    woorden: [["marineren", "marinade", "gemarineerd"]],
    antwoord:
      "Marineren: vlees, vis of groenten een tijd in een mengsel van olie, zuur (citroen, azijn) en kruiden laten liggen, in de koelkast. Gooi gebruikte marinade van rauw vlees weg of kook ze eerst.",
  },
  {
    woorden: [["au bain marie", "bain marie", "waterbad"]],
    antwoord:
      "Au bain-marie: een kom boven een pan met zacht kokend water zetten, zonder dat de kom het water raakt. Zo smelt of gaart iets heel zacht (bv. chocolade).",
  },
  {
    woorden: [["roux"]],
    antwoord:
      "Roux: gelijke delen boter en bloem samen laten garen en dan al roerend warme melk of bouillon toevoegen. Dat is de basis van een witte saus.",
  },
  {
    woorden: [
      ["ei", "eieren", "eitje"],
      ["koken", "kook", "hard", "zacht", "lang"],
    ],
    antwoord:
      "Leg de eieren in kokend water. Zacht: 6 minuten. Wasmoe: 8 minuten. Hard: 10 minuten. Daarna even onder koud water.",
  },
  {
    woorden: [
      ["pasta", "spaghetti", "penne", "macaroni"],
      ["hoeveel", "persoon", "per"],
    ],
    antwoord: "Reken 100 g droge pasta per persoon als hoofdgerecht, 60 à 70 g voor kinderen.",
  },
  {
    woorden: [["rijst"], ["hoeveel", "persoon", "per"]],
    antwoord: "Reken 75 à 80 g droge rijst per persoon.",
  },
  {
    woorden: [["rijst"], ["koken", "kook", "water", "lang"]],
    antwoord:
      "Spoel de rijst, neem 1,5 keer zoveel water als rijst, breng aan de kook en laat 12 à 15 minuten zacht garen met het deksel op. Daarna 5 minuten laten rusten.",
  },
  {
    woorden: [
      ["aardappel", "aardappelen", "patatten"],
      ["koken", "kook", "lang", "gaar"],
    ],
    antwoord:
      "Kook stukken aardappel 15 à 20 minuten in water met wat zout. Gaar als een mes er zonder weerstand in gaat.",
  },
  {
    woorden: [["hetelucht", "heteluchtoven", "ventilatie", "boven en onder", "onder en boven"]],
    antwoord:
      "Bij hetelucht zet je de oven ongeveer 20 °C lager dan bij boven- en onderwarmte. 200 °C boven/onder is dus ongeveer 180 °C hetelucht.",
  },
  {
    woorden: [["oven"], ["voorverwarmen", "voorverwarm", "opwarmen", "warm"]],
    antwoord:
      "Verwarm de oven 10 à 15 minuten voor. Zo begint je gerecht meteen op de juiste temperatuur.",
  },
  {
    woorden: [
      ["zout", "zouter", "gezouten"],
      ["te", "veel", "teveel"],
    ],
    antwoord:
      "Te zout? Voeg meer van de rest toe (water, room, groenten of aardappel), of een scheutje citroensap of een snuifje suiker om het te verzachten.",
  },
  {
    woorden: [
      ["pikant", "heet", "scherp", "pittig"],
      ["te", "veel", "teveel"],
    ],
    antwoord:
      "Te pikant? Roer er yoghurt, kokosmelk of room door, of serveer met rijst of brood. Een kneepje limoen helpt ook.",
  },
  {
    woorden: [
      ["saus", "soep", "jus"],
      ["dun", "binden", "dikker", "lopend"],
    ],
    antwoord:
      "Saus te dun? Roer 1 el maïzena door 2 el koud water en roer dat in de kokende saus. Laat 1 minuut doorkoken.",
  },
  {
    woorden: [
      ["kip", "kipfilet", "gevogelte"],
      ["gaar", "temperatuur", "kern", "roze"],
    ],
    antwoord:
      "Kip is gaar bij 74 °C in de kern. Zonder thermometer: het vlees is wit en het sap loopt helder.",
  },
  {
    woorden: [
      ["vlees", "steak", "biefstuk", "gebraad"],
      ["rusten", "rust"],
    ],
    antwoord:
      "Laat vlees na het bakken 5 minuten rusten onder aluminiumfolie. Zo blijft het sappig.",
  },
  {
    woorden: [
      ["restje", "restjes", "overschot", "bewaren"],
      ["koelkast", "lang", "hoelang", "bewaren"],
    ],
    antwoord:
      "Laat restjes snel afkoelen en zet ze afgedekt in de koelkast. Eet ze binnen 2 à 3 dagen op, of vries ze in.",
  },
  {
    woorden: [["invriezen", "diepvries", "vriezen", "ontdooien"]],
    antwoord:
      "Vries in porties in en schrijf de datum erop. Ontdooi in de koelkast, niet op het aanrecht. Wat ontdooid is, vries je niet opnieuw in.",
  },
  {
    woorden: [
      ["ui", "uien", "ajuin"],
      ["tranen", "huilen", "snijden"],
    ],
    antwoord:
      "Gebruik een scherp mes en zet de ui eerst 10 minuten in de koelkast. Dan heb je minder last van tranen.",
  },
  {
    woorden: [["eetlepel", "el", "theelepel", "tl", "ml", "lepel"]],
    antwoord:
      "1 eetlepel (el) is ongeveer 15 ml, 1 theelepel (tl) ongeveer 5 ml. 1 kopje is ongeveer 250 ml.",
  },
  {
    woorden: [
      ["look", "knoflook"],
      ["teen", "teentje", "hoeveel", "gedroogd", "poeder"],
    ],
    antwoord: "1 teentje look is ongeveer ½ theelepel geperste look of ⅛ theelepel lookpoeder.",
  },
  {
    woorden: [["kruiden"], ["gedroogd", "gedroogde", "vers", "verse"]],
    antwoord:
      "Gedroogde kruiden zijn sterker: neem ongeveer een derde van de hoeveelheid verse kruiden.",
  },
];

const GEZONDHEID = [
  "allerg",
  "intoleran",
  "zwanger",
  "diabet",
  "suikerziekte",
  "ziek",
  "medicijn",
  "dokter",
  "baby",
  "veilig voor",
];

export const GEZONDHEID_ANTWOORD =
  "Over allergieën, gezondheid en wat jij mag eten geeft Foodlo geen persoonlijk advies. Kijk naar de waarschuwing bij het recept, lees altijd het etiket en vraag het bij twijfel aan je arts.";

export const GEEN_ANTWOORD =
  'Daar heeft Foodlo nog geen vast antwoord op. Probeer het korter, bijvoorbeeld "hoe lang eieren koken" of "saus te dun".';

/** Vaste kookhulp. `null` = geen vast antwoord. */
export function regelAntwoord(vraag: string): string | null {
  const n = ` ${normaliseerTekst(vraag)} `;
  if (!n.trim()) return null;
  if (GEZONDHEID.some((g) => n.includes(g))) return GEZONDHEID_ANTWOORD;
  const heeft = (w: string) =>
    n.includes(` ${normaliseerTekst(w)} `) || (w.length > 4 && n.includes(normaliseerTekst(w)));
  const treffer = ANTWOORDEN.find((a) => a.woorden.every((groep) => groep.some(heeft)));
  return treffer?.antwoord ?? null;
}

/** Voorbeeldvragen voor de knopjes in het paneel. */
export const VOORBEELDVRAGEN = [
  "Hoe lang eieren koken?",
  "Mijn saus is te dun",
  "Hetelucht of boven en onder?",
];
