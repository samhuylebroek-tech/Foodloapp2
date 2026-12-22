/**
 * Allergenen herkennen in ingrediëntnamen (de 14 EU-allergenen, Verordening 1169/2011).
 * Dit is een **hulp, geen garantie**: we kennen de samenstelling van een product niet
 * (bv. bouillon met selder of gluten). Daarom altijd "mogelijk" en nooit stil wegfilteren.
 */
import { normaliseerTekst } from "@/lib/zoeken";

export type AllergeenId =
  | "gluten"
  | "schaaldieren"
  | "eieren"
  | "vis"
  | "pindas"
  | "soja"
  | "melk"
  | "noten"
  | "selder"
  | "mosterd"
  | "sesam"
  | "sulfiet"
  | "lupine"
  | "weekdieren";

type Regel = {
  id: AllergeenId;
  naam: string;
  woorden: string[];
  /**
   * Samengestelde producten en sauzen waarin het allergeen vaak verborgen zit (pesto, praliné,
   * worcestersaus …). Ze tellen even zwaar als `woorden`; de waarschuwing zegt er "kan … bevatten" bij.
   */
  samengesteld?: string[];
  niet?: string[];
};

export const ALLERGENEN: Regel[] = [
  {
    id: "gluten",
    naam: "Gluten",
    woorden: [
      "tarwe",
      "bloem",
      "spelt",
      "rogge",
      "gerst",
      "haver",
      "pasta",
      "spaghetti",
      "tagliatelle",
      "lasagne",
      "macaroni",
      "noedel",
      "brood",
      "paneermeel",
      "couscous",
      "bulgur",
      "bier",
      "seitan",
      "peperkoek",
      "beschuit",
      "bladerdeeg",
      "pizzadeeg",
      "wrap",
      "tortilla",
      "croutons",
    ],
    samengesteld: [
      "sojasaus",
      "ketjap",
      "worcester",
      "panko",
      "orzo",
      "gnocchi",
      "griesmeel",
      "semolina",
      "ravioli",
      "tortellini",
      "penne",
      "fusilli",
      "linguine",
      "farfalle",
      "rigatoni",
      "udon",
      "ramen",
      "mie",
      "cracker",
      "pizza",
      "focaccia",
      "baguette",
      "ciabatta",
      "pita",
      "^naan",
      "croissant",
      "pannenkoek",
      "wafel",
      "cake",
      "koek",
      "taart",
      "speculoos",
      "granola",
      "muesli",
      "frangipane",
      "baklava",
      "surimi",
    ],
    niet: [
      "bloemkool",
      "maisbloem",
      "rijstbloem",
      "glutenvrij",
      "boekweit",
      "rijstnoedel",
      "maistortilla",
      "zonnebloem",
    ],
  },
  {
    id: "schaaldieren",
    naam: "Schaaldieren",
    woorden: ["garna", "krab", "kreeft", "scampi", "langoustine", "rivierkreeft"],
    samengesteld: ["gamba", "kroepoek", "trasi", "terasi", "bisque", "paella", "surimi"],
  },
  {
    id: "eieren",
    naam: "Eieren",
    woorden: ["ei", "eieren", "eigeel", "eiwit", "eidooier", "mayonaise", "mayo"],
    samengesteld: [
      "eiernoedel",
      // A-Z-test 21 dec 2026: eierpasta en eiersalade werden niet herkend.
      "eierpasta",
      "eiersalade",
      "eierkoek",
      "aioli",
      "hollandaise",
      "bearnaise",
      "tartaarsaus",
      "remoulade",
      "meringue",
      "tiramisu",
      "carbonara",
      "quiche",
      "pannenkoek",
      "wafel",
      "frangipane",
      "surimi",
      "krabstick",
      // M9 C-01 (BUG-250): Grana Padano bevat lysozym uit ei (E1105); Lijst slimmer stelde het
      // voor als goedkoper alternatief voor parmezaan, ook bij een eiallergie.
      "grana padano",
    ],
  },
  {
    id: "vis",
    naam: "Vis",
    woorden: [
      "vis",
      "zalm",
      "tonijn",
      "kabeljauw",
      "ansjovis",
      "makreel",
      "forel",
      "haring",
      "koolvis",
      "tilapia",
      "vissaus",
      "sardien",
      "pangasius",
      "heilbot",
      "schol",
      "zeebaars",
      "dorade",
      "zeeduivel",
      "wijting",
      "schelvis",
    ],
    samengesteld: [
      "worcester",
      "surimi",
      "krabstick",
      "dashi",
      "bonito",
      "caesar",
      "tarama",
      "kaviaar",
    ],
    niet: ["inktvis"],
  },
  {
    id: "pindas",
    naam: "Pinda's",
    woorden: ["pinda", "arachide", "satesaus", "pindakaas"],
    samengesteld: ["sate", "satay", "gado gado", "pad thai", "studentenhaver"],
  },
  {
    id: "soja",
    naam: "Soja",
    woorden: ["soja", "tofu", "tempeh", "edamame", "miso", "ketjap"],
    samengesteld: ["tamari", "teriyaki", "hoisin", "natto"],
    niet: ["tamarinde"],
  },
  {
    id: "melk",
    naam: "Melk (lactose)",
    woorden: [
      "melk",
      "room",
      "boter",
      "kaas",
      "yoghurt",
      "mascarpone",
      "ricotta",
      "parmezaan",
      "parmigiano",
      "grana padano",
      "mozzarella",
      "feta",
      "karnemelk",
      "kwark",
      "creme fraiche",
      "zure room",
      "geitenkaas",
      "emmentaler",
      "gruyere",
      "cheddar",
      "burrata",
      "ghee",
      "halloumi",
      "=paneer",
      "brie",
      "camembert",
      "gouda",
      "pecorino",
      "comte",
      "gorgonzola",
      "roquefort",
      "skyr",
      "kefir",
      "labneh",
    ],
    samengesteld: [
      "pesto",
      "bechamel",
      "tzatziki",
      "raita",
      "lassi",
      "custard",
      "witte chocolade",
      "tiramisu",
      "carbonara",
      "quiche",
      "pannenkoek",
      "wafel",
    ],
    niet: [
      "kokosmelk",
      "amandelmelk",
      "havermelk",
      "sojamelk",
      "rijstmelk",
      "pindakaas",
      "kokosroom",
      "kokosyoghurt",
      "sojayoghurt",
      "boterham",
    ],
  },
  {
    id: "noten",
    naam: "Noten",
    woorden: [
      "hazelno",
      "walno",
      "amandel",
      "cashew",
      "pecan",
      "pistache",
      "macadamia",
      "paranoot",
      "noten",
      "notenmix",
    ],
    samengesteld: [
      "pesto",
      "pijnboompit",
      "frangipane",
      "praline",
      "marsepein",
      "marsepijn",
      "nougat",
      "gianduja",
      "nutella",
      "amaretti",
      "amaretto",
      "granola",
      "muesli",
      "dukkah",
      "romesco",
      "baklava",
      "macaron",
      "studentenhaver",
    ],
    niet: ["nootmuskaat", "kokosnoot"],
  },
  {
    id: "selder",
    naam: "Selder",
    woorden: ["selder", "selderij", "knolselder", "bleekselder"],
    samengesteld: ["bouillon", "soepgroente"],
  },
  {
    id: "mosterd",
    naam: "Mosterd",
    woorden: ["mosterd"],
    samengesteld: ["mayonaise", "vinaigrette", "piccalilly", "remoulade", "dijon"],
  },
  {
    id: "sesam",
    naam: "Sesam",
    woorden: ["sesam", "tahin"],
    samengesteld: [
      "hummus",
      "houmous",
      "humus",
      "halva",
      "dukkah",
      "furikake",
      "gomasio",
      "baba ganoush",
    ],
  },
  {
    id: "sulfiet",
    naam: "Sulfiet",
    // A-Z-test 21 dec 2026: ook het meervoud "gedroogde abrikozen".
    woorden: ["wijn", "wijnazijn", "gedroogde abrikoos", "gedroogde abrikozen"],
    samengesteld: ["balsamico", "rozijn", "sherry", "cider", "^vermout", "gedroogd fruit"],
    niet: ["wijnsteen"],
  },
  { id: "lupine", naam: "Lupine", woorden: ["lupine"] },
  {
    id: "weekdieren",
    naam: "Weekdieren",
    woorden: [
      "mossel",
      "oester",
      "inktvis",
      "calamar",
      "sint jakobsvrucht",
      // A-Z-test 21 dec 2026: "sint-jakobsschelpen" werd niet herkend.
      "jakobsschelp",
      "jakobsvrucht",
      "coquille",
      "slak",
      "octopus",
    ],
    samengesteld: ["vongole", "kokkel", "zeekat", "paella"],
  },
];

/**
 * Korte woorden (ei, vis) alleen als heel woord, langere ook als deel van een woord.
 * Een woord met "^" ervoor alleen aan het begin van een woord ("^naan" niet in "banaan"), met "="
 * alleen als heel woord ("=paneer" niet in "paneermeel").
 */
function treft(naam: string, woord: string): boolean {
  const tokens = naam.split(" ");
  if (woord.startsWith("=")) return tokens.includes(woord.slice(1));
  if (woord.startsWith("^")) {
    const begin = woord.slice(1);
    return tokens.some((t) => t.startsWith(begin));
  }
  if (woord.includes(" ")) return naam.includes(woord);
  if (woord.length <= 3) return tokens.includes(woord);
  return tokens.some((t) => t.includes(woord));
}

export type AllergeenTreffer = {
  id: AllergeenId;
  naam: string;
  ingredienten: string[];
  /** De ingrediënten hierboven die alleen als samengesteld product treffen ("kan … bevatten"). */
  samengesteld?: string[];
};

const normWoord = (w: string) =>
  w.startsWith("^") || w.startsWith("=")
    ? `${w[0]}${normaliseerTekst(w.slice(1))}`
    : normaliseerTekst(w);

function trefRegel(ing: string, r: Regel): "direct" | "samengesteld" | null {
  const n = normaliseerTekst(ing);
  if (r.niet?.some((x) => n.includes(x))) return null;
  if (r.woorden.some((w) => treft(n, normWoord(w)))) return "direct";
  if (r.samengesteld?.some((w) => treft(n, normWoord(w)))) return "samengesteld";
  return null;
}

export function allergenenIn(ingredienten: string[], gekozen: string[]): AllergeenTreffer[] {
  if (!gekozen.length) return [];
  const uit: AllergeenTreffer[] = [];
  for (const r of ALLERGENEN) {
    if (!gekozen.includes(r.id)) continue;
    const hits: string[] = [];
    const verborgen: string[] = [];
    for (const ing of ingredienten) {
      const soort = trefRegel(ing, r);
      if (!soort || hits.includes(ing)) continue;
      hits.push(ing);
      if (soort === "samengesteld") verborgen.push(ing);
    }
    if (hits.length)
      uit.push({
        id: r.id,
        naam: r.naam,
        ingredienten: hits,
        ...(verborgen.length ? { samengesteld: verborgen } : {}),
      });
  }
  return uit;
}

/** "pesto (kan noten bevatten)" voor een samengesteld product, anders gewoon de naam. */
export function trefferRegel(t: AllergeenTreffer): string {
  return t.ingredienten
    .map((i) => (t.samengesteld?.includes(i) ? `${i} (kan ${t.naam.toLowerCase()} bevatten)` : i))
    .join(", ");
}
