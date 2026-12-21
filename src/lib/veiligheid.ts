/**
 * Eén veiligheidsregel voor allergieën en dieet, overal dezelfde (Vandaag, Week, Keuken, Ontdek).
 *
 * - Allergieën zijn een harde grens: een gerecht met een mogelijk allergeen wordt nooit voorgesteld.
 * - Ontbrekende ingrediënten = geen garantie: met gekozen allergieën wordt zo'n gerecht nooit
 *   automatisch voorgesteld, en bij openen zegt Foodlo dat het niet gecontroleerd kon worden.
 * - De titel telt mee ("Pindasaté"), zodat een vage ingrediëntregel geen gat laat.
 *
 * Alles draait op het toestel. Dit is hulp, geen garantie: het etiket blijft de bron.
 */
import { allergenenIn, type AllergeenTreffer } from "@/lib/allergenen";
import type { Dieet } from "@/lib/kennismaking";
import type { Recipe } from "@/lib/types";
import { soortVan } from "@/lib/weekmenu-voorstel";
import { normaliseerTekst } from "@/lib/zoeken";
import { zonderSysteemTags } from "@/lib/sponsor-herkomst";

export type Gerecht = { title: string; tags?: string[]; ingredienten: string[] };

export type AllergieOordeel =
  | { status: "geen-allergieen" }
  | { status: "ok" }
  | { status: "allergeen"; treffers: AllergeenTreffer[] }
  | { status: "onbekend" };

/** Dierlijke producten die niet in een veganistisch gerecht horen (naast vlees, vis, melk, ei). */
const NIET_VEGAN = [
  "honing",
  "gelatine",
  "ansjovis",
  "vissaus",
  "oestersaus",
  "lardon",
  // A-Z-test 21 dec 2026: melkbestanddelen die de melkregel niet herkende.
  "casein",
  "caseine",
  "lactose",
  "wei",
  "weipoeder",
  "wei-eiwit",
];
/**
 * A-Z-test 21 dec 2026: vlees dat de soortregel niet herkende. Niet voor vegetariërs, veganisten
 * én pescotariërs (die eten vis, geen vlees).
 */
const ONHERKEND_VLEES = [
  "reuzel",
  "ossenstaart",
  "osso buco",
  "merguez",
  "herten",
  "reerug",
  "reefilet",
  "reevlees",
  "reeragout",
  "wildzwijn",
  "everzwijn",
  "fazant",
  "patrijs",
  "duif",
  "kwartel",
  "struisvogel",
  "paard",
  "geitenvlees",
  "bokkenvlees",
  "zwezerik",
  "pens",
  "levertje",
  "leverworst",
  "leverpastei",
  "leverkaas",
  "kalfslever",
  "kippenlever",
  "runderlever",
  "varkenslever",
  "eendenlever",
  "ganzenlever",
  "foie gras",
  "niertjes",
  "tong van het rund",
  "beenmerg",
  "runderfond",
  "kalfsfond",
  "kippenfond",
  "vleesfond",
  "wildfond",
  "escargot",
  "kikkerbil",
];
/** Ook niet vegetarisch, al herkent de soortregel ze niet altijd als vlees of vis. */
const NIET_VEGETARISCH = ["gelatine", "ansjovis", "vissaus", "oestersaus", "lardon", "spekjes"];

function namen(g: Gerecht) {
  return g.ingredienten.map((n) => n.trim()).filter(Boolean);
}

function heeft(tekst: string, woorden: string[]) {
  return woorden.some((w) => new RegExp(`(^|[^a-z])${normaliseerTekst(w)}`).test(tekst));
}

export function allergieOordeel(g: Gerecht, allergieen: readonly string[]): AllergieOordeel {
  if (!allergieen.length) return { status: "geen-allergieen" };
  const ingr = namen(g);
  const treffers = allergenenIn([...ingr, g.title], [...allergieen]).map((t) => {
    // De titel alleen tonen als hij de enige aanwijzing is.
    const zonderTitel = t.ingredienten.filter((n) => n !== g.title);
    return zonderTitel.length ? { ...t, ingredienten: zonderTitel } : t;
  });
  if (treffers.length) return { status: "allergeen", treffers };
  if (!ingr.length) return { status: "onbekend" };
  return { status: "ok" };
}

function beperkendDieet(dieet: Dieet | undefined | null) {
  return dieet === "vegetarisch" || dieet === "veganistisch" || dieet === "pescotarisch";
}

const VEGA_LABEL = ["vegetarisch", "vega", "veganistisch", "vegan", "plantaardig"];
const VEGAN_LABEL = ["veganistisch", "vegan", "plantaardig"];

/**
 * Past dit gerecht bij het gekozen dieet? "alles" en "weinig vlees" sluiten niets uit.
 * Zonder ingrediënten kan Foodlo het niet weten: dan alleen als het gerecht zelf zegt dat het past
 * (label of titel "vegetarisch", "vegan"…).
 */
export function pastBijDieet(g: Gerecht, dieet: Dieet | undefined | null): boolean {
  if (!beperkendDieet(dieet)) return true;
  if (!namen(g).length) {
    const tekst = normaliseerTekst([g.title, ...zonderSysteemTags(g.tags)].join(" "));
    const label = dieet === "veganistisch" ? VEGAN_LABEL : VEGA_LABEL;
    if (dieet !== "pescotarisch" && !heeft(tekst, label)) return false;
    if (dieet === "pescotarisch" && !heeft(tekst, [...VEGA_LABEL, "vis"])) return false;
  }
  return dieetVolgensWoorden(g, dieet);
}

/**
 * M10-D (BUG-276): samenstellingen die op een vlees- of viswoord ENDEN ("boerenkip",
 * "scharrelkip", "hoevevarken", "wildzalm") herkende de soortregel niet (die kijkt alleen naar het
 * begin van een woord). Alleen echte samenstellingen (langer dan het woord zelf; het losse woord
 * vangt de soortregel al), en niet als het woord plantaardig begint ("vegaburger", "tofuworst").
 * Liever een vegetarisch gerecht te veel weglaten dan vlees voorstellen.
 */
const EIND_VLEES = [
  "kip",
  "kippen",
  "kalkoen",
  "varken",
  "varkens",
  "rund",
  "vlees",
  "spek",
  "ham",
  "hesp",
  "worst",
  "worsten",
  "gehakt",
  "lam",
  "eend",
  "konijn",
  "biefstuk",
  "steak",
  "bacon",
  "burger",
  "kotelet",
  "ribbetjes",
];
const EIND_VIS = [
  "vis",
  "zalm",
  "tonijn",
  "kabeljauw",
  "garnaal",
  "garnalen",
  "mossel",
  "mosselen",
  "haring",
  "makreel",
  "ansjovis",
  "sardine",
  "sardines",
  "forel",
  "kreeft",
  "krab",
  "scampi",
];
const PLANTAARDIG_BEGIN =
  /^(vega|veggie|vegan|vegetarisch|plantaardig|vrucht|fruit|kokos|tofu|tempeh|seitan|soja|groente|bonen|linzen|kikkererwten|quinoa|paddenstoel|champignon|falafel|jackfruit)/;

export function samenstellingSoort(tekst: string): "vlees" | "vis" | null {
  const tokens = normaliseerTekst(tekst)
    .split(/[^a-z]+/)
    .filter((t) => t && !PLANTAARDIG_BEGIN.test(t));
  const eindigt = (lijst: string[]) =>
    tokens.some((t) => lijst.some((w) => t.length > w.length && t.endsWith(w)));
  if (eindigt(EIND_VLEES)) return "vlees";
  if (eindigt(EIND_VIS)) return "vis";
  return null;
}

/** Alleen wat de woorden zeggen (titel, labels, ingrediënten); geen oordeel over wat ontbreekt. */
function dieetVolgensWoorden(g: Gerecht, dieet: Dieet | undefined | null): boolean {
  if (!beperkendDieet(dieet)) return true;
  const ingr = namen(g);
  const soort = soortVan(
    { title: g.title, description: "", tags: zonderSysteemTags(g.tags) } as unknown as Recipe,
    ingr,
  );
  if (soort === "vlees") return false;
  if (soort === "vis" && dieet !== "pescotarisch") return false;
  const samen = samenstellingSoort([g.title, ...ingr].join(" "));
  if (samen === "vlees") return false;
  if (samen === "vis" && dieet !== "pescotarisch") return false;
  const tekst = normaliseerTekst([g.title, ...ingr].join(" "));
  if (heeft(tekst, ONHERKEND_VLEES)) return false;
  // Vis, schaal- en weekdieren die de soortregel mist (worcestershiresaus, surimi, …): de
  // allergenenregels kennen ze wél. Niet voor vegetariërs en veganisten.
  if (
    dieet !== "pescotarisch" &&
    allergenenIn([...ingr, g.title], ["vis", "schaaldieren", "weekdieren"]).length
  )
    return false;
  if (dieet === "vegetarisch" && heeft(tekst, NIET_VEGETARISCH)) return false;
  if (dieet === "veganistisch") {
    if (heeft(tekst, NIET_VEGAN)) return false;
    if (allergenenIn([...ingr, g.title], ["melk", "eieren"]).length) return false;
  }
  return true;
}

/** Mag Foodlo dit gerecht uit zichzelf voorstellen? (allergie + dieet samen) */
export function magVoorstellen(
  g: Gerecht,
  wie: { allergieen?: readonly string[] | undefined; dieet?: Dieet | null | undefined },
): boolean {
  const a = allergieOordeel(g, wie.allergieen ?? []);
  if (a.status === "allergeen" || a.status === "onbekend") return false;
  return pastBijDieet(g, wie.dieet);
}

/**
 * Een AI-idee is alleen een titel (je allergieën en dieet gaan nooit naar de AI). Op het toestel
 * valt af wat al in de titel een gekozen allergeen of iets buiten je dieet noemt. Wat overblijft is
 * nog níét gecontroleerd: dat gebeurt pas als het recept met ingrediënten gemaakt is.
 */
export function ideeTitelToegelaten(
  titel: string,
  wie: { allergieen?: readonly string[] | undefined; dieet?: Dieet | null | undefined },
): boolean {
  if (allergenenIn([titel], [...(wie.allergieen ?? [])]).length) return false;
  return dieetVolgensWoorden({ title: titel, ingredienten: [] }, wie.dieet);
}
