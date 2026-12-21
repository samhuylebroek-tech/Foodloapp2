/**
 * M3 — "Vraag Foodlo": één intentlaag voor alle schermen, deterministisch eerst.
 *
 * Volgorde: (1) bevestigen/annuleren en vervolgvragen met het laatste onderwerp ("en voor 6?",
 * "zonder ui", "en morgen?", "doe maar"), (2) nieuwe vaste regels (recept aanpassen, recepten
 * zoeken, week maken, lijst aanpassen, voorkeuren onthouden, feedback, ideeën voor een dag,
 * goedkoper alternatief, past bij het gezin), (3) de bestaande weekregels (`herkenOpdracht`).
 * Pas daarna mag een taalmodel (taalmodel.ts) proberen; dat levert dezelfde opdrachten op.
 *
 * Pure functies: geen netwerk, geen AI, geen opslag. Uitvoeren gebeurt nooit hier: elke opdracht
 * wordt een voorstel met de verschillen (acties.ts) en pas iets na "Doe maar".
 */
import { normaliseerTekst } from "@/lib/zoeken";
import {
  dagenIn,
  heeft,
  herkenOpdracht,
  minutenIn,
  plusDagen,
  STOP,
  vindRecept,
  VOORBEELDEN,
  weekdagVan,
  type HerkenContext,
  type Herkenning,
  type Opdracht,
  vraagMetIngredient,
} from "./opdrachten";

// ---------------------------------------------------------------- typen

/** Waar het gesprek over gaat: voor vervolgvragen ("en voor 6?", "plan de eerste"). */
export type Onderwerp = {
  receptId?: string | undefined;
  datum?: string | undefined;
  laatste?: Opdracht | undefined;
  /** Recept-id's van de laatst getoonde ideeën ("plan de eerste"). */
  ideeen?: readonly string[] | undefined;
};

export type VraagContext = HerkenContext & {
  /** Het recept op het huidige scherm (recept of kookstand). */
  recept?: { id: string; title: string } | null | undefined;
  /** Alle recepten om op naam te vinden: eigen, Foodlo-keuken, makers. */
  alleRecepten?: readonly { id: string; title: string }[] | undefined;
  onderwerp?: Onderwerp | undefined;
};

export type Controle = "bevestig" | "annuleer";

export type VraagHerkenning = Herkenning | { ok: true; controle: Controle };

export const isControle = (h: VraagHerkenning): h is { ok: true; controle: Controle } =>
  h.ok && "controle" in h;

export const VRAAG_VOORBEELDEN = [
  "Plan volgende week goedkoop",
  "Wat kan ik maken met kip en paprika?",
  "Zoek een snel vegetarisch recept",
  "Zet melk op de lijst",
  "We eten geen koriander",
  "Wat eten we vandaag?",
] as const;

export const RECEPT_VOORBEELDEN = [
  "Maak dit voor 6 personen",
  "Maak dit zonder noten",
  "Past dit voor iedereen?",
  "Iets goedkopers dan dit",
] as const;

// ---------------------------------------------------------------- woorden

const GETALLEN: Record<string, number> = {
  een: 1,
  ene: 1,
  twee: 2,
  drie: 3,
  vier: 4,
  vijf: 5,
  zes: 6,
  zeven: 7,
  acht: 8,
  negen: 9,
  tien: 10,
  elf: 11,
  twaalf: 12,
};

/** "voor 6 personen", "voor zes", "8 mensen", "met z n vieren" → aantal; anders null. */
export function personenIn(tekst: string): number | null {
  const getal = (x: string) => (/^\d+$/.test(x) ? Number(x) : (GETALLEN[x] ?? null));
  const a =
    /\bvoor (\d{1,2}|een|twee|drie|vier|vijf|zes|zeven|acht|negen|tien|elf|twaalf)(?: (personen|persoon|mensen|man|pers|eters|gasten))?\b(?! (?:minuten|minuut|min|uur|euro|dagen|dag))/.exec(
      tekst,
    );
  if (a) {
    const n = getal(a[1]!);
    // "voor een" zonder "persoon" is meestal een lidwoord ("voor een feestje").
    if (n && !(a[1] === "een" && !a[2])) return Math.max(1, Math.min(50, n));
  }
  const b =
    /\b(\d{1,2}|twee|drie|vier|vijf|zes|zeven|acht|negen|tien|twaalf) (personen|mensen|eters|gasten)\b/.exec(
      tekst,
    );
  if (b) return Math.max(1, Math.min(50, getal(b[1]!) ?? 1));
  const c = /\bmet (?:z n|ons|onze) (twee|drieen|vieren|vijven|zessen|zevenen|achten)\b/.exec(
    tekst,
  );
  if (c) {
    const m: Record<string, number> = {
      twee: 2,
      drieen: 3,
      vieren: 4,
      vijven: 5,
      zessen: 6,
      zevenen: 7,
      achten: 8,
    };
    return m[c[1]!] ?? null;
  }
  return null;
}

/** Woorden voor allergenen (genormaliseerd) → allergeen-id. Andere woorden zijn gewone ingrediënten. */
const ALLERGEEN_WOORD: [RegExp, string][] = [
  [
    /^(?:noten|nootjes|noot|hazelnoten|hazelnoot|walnoten|walnoot|amandel|amandelen|cashew|cashewnoten|pecannoten|pistache|pistaches|notenmix)$/,
    "noten",
  ],
  [/^(?:pinda|pindas|pinda s|pindakaas|apennoten|apenootjes)$/, "pindas"],
  [/^(?:gluten|tarwe|bloem)$/, "gluten"],
  [/^(?:melk|zuivel|lactose|melkproducten)$/, "melk"],
  [/^(?:ei|eieren|eitjes)$/, "eieren"],
  [/^(?:vis)$/, "vis"],
  [/^(?:schaaldieren|garnalen|scampi|krab|kreeft)$/, "schaaldieren"],
  [/^(?:soja)$/, "soja"],
  [/^(?:selder|selderij)$/, "selder"],
  [/^(?:sesam|sesamzaad)$/, "sesam"],
  [/^(?:mosterd)$/, "mosterd"],
  [/^(?:lupine)$/, "lupine"],
  [/^(?:sulfiet|sulfieten)$/, "sulfiet"],
  [/^(?:weekdieren|mosselen)$/, "weekdieren"],
];

export function allergeenVanWoord(woord: string): string | null {
  const w = normaliseerTekst(woord);
  for (const [re, id] of ALLERGEEN_WOORD) if (re.test(w)) return id;
  return null;
}

const VRIJ: [RegExp, string][] = [
  [/\bglutenvrij\b/, "gluten"],
  [/\b(?:lactosevrij|zuivelvrij)\b/, "melk"],
  [/\bnotenvrij\b/, "noten"],
  [/\b(?:eivrij|eiervrij)\b/, "eieren"],
  [/\bpindavrij\b/, "pindas"],
];

const LIJSTSTOP = new Set([
  ...STOP,
  "voor",
  "personen",
  "persoon",
  "mensen",
  "aub",
  "dan",
  "ook",
  "maar",
  "meer",
  "graag",
  "het",
  "recept",
  "dit",
  "dat",
  "deze",
  "geen",
]);

/** Splits "kip, paprika en ui" in losse woorden (zonder lidwoorden). */
export function splitsProducten(stuk: string): string[] {
  return stuk
    .split(/\s*,\s*|\s+en\s+|\s+of\s+|\s+plus\s+/)
    .map((x) =>
      x
        .split(" ")
        .filter((w) => w && !LIJSTSTOP.has(w) && !/^\d+$/.test(w))
        .join(" ")
        .trim(),
    )
    .filter((x) => x.length >= 2 && x.length <= 40)
    .slice(0, 8);
}

/** Alles na "zonder" (tot "voor", "maar" of het einde): allergenen en gewone ingrediënten. */
/** Keukentoestellen (planner/apparatuur.ts): nooit een ingrediënt om weg te laten. */
const TOESTEL =
  /^(?:de |een )?(?:oven|heteluchtoven|kookplaat|vuur|fornuis|airfryer|microgolf|microgolfoven|magnetron|slowcooker|stoomoven|keukenrobot|blender|mixer|staafmixer|contactgrill|barbecue|bbq)$/;

export function zonderIn(tekst: string): { zonder: string[]; weglaten: string[]; vlees: boolean } {
  const zonder = new Set<string>();
  const weglaten = new Set<string>();
  let vlees = false;
  for (const [re, id] of VRIJ) if (re.test(tekst)) zonder.add(id);
  const re = /\bzonder ((?:[a-z]+)(?:(?: ?, ?| en | of )(?!voor\b|zonder\b)[a-z]+)*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tekst))) {
    const stuk = m[1]!.split(/ (?:voor|maar|want|dan|alsjeblieft|aub|graag|personen|mensen)\b/)[0]!;
    for (const woord of splitsProducten(stuk)) {
      if (/^(?:vlees|vis en vlees)$/.test(woord)) {
        vlees = true;
        continue;
      }
      const id = allergeenVanWoord(woord);
      if (id) zonder.add(id);
      // M10-D (BUG-275): "zonder oven" gaat over een toestel, niet over een ingrediënt.
      else if (TOESTEL.test(woord)) continue;
      else if (!/^(?:iets|niks|niets|problemen)$/.test(woord)) weglaten.add(woord);
    }
  }
  return { zonder: [...zonder], weglaten: [...weglaten], vlees };
}

const VERWIJZING = /\b(?:dit|deze|dat|het recept|dit recept|dit gerecht|hiervan|ervan|hetzelfde)\b/;

const ZOEKWOORD =
  /\b(?:zoek|zoeken|vind|toon|laat .* zien|heb je|hebben jullie|ken je|is er|zijn er|geef me|geef mij|inspiratie)\b/;

/** Een recept in de zin (op naam), anders het recept van het scherm, anders het onderwerp. */
function receptUit(
  tekst: string,
  ctx: VraagContext,
  weg: RegExp[] = [],
): { id?: string | undefined; zoek: string; expliciet: boolean } {
  let rest = tekst;
  for (const r of weg) rest = rest.replace(r, " ");
  const zoek = rest
    .split(" ")
    .filter((w) => w && !LIJSTSTOP.has(w))
    .join(" ")
    .trim();
  const bron = ctx.alleRecepten ?? ctx.recepten ?? [];
  const gevonden = zoek ? vindRecept(zoek, bron) : null;
  if (gevonden) return { id: gevonden.id, zoek: gevonden.title, expliciet: true };
  const scherm = ctx.recept ?? null;
  if (scherm) return { id: scherm.id, zoek: scherm.title, expliciet: false };
  const id = ctx.onderwerp?.receptId;
  if (id) {
    const t = bron.find((r) => r.id === id)?.title ?? "";
    return { id, zoek: t, expliciet: false };
  }
  return { zoek, expliciet: false };
}

// ---------------------------------------------------------------- onderdelen

function controleIn(tekst: string): Controle | null {
  if (
    /^(?:ja|jaja|ja graag|graag|ok|oke|okee|okay|doe maar|doe dat maar|doen|prima|goed|goed zo|akkoord|top|is goed|vooruit|allez|allez vooruit|perfect|ja doe maar|ja hoor|zeker)$/.test(
      tekst,
    )
  )
    return "bevestig";
  if (
    /^(?:nee|neen|nee bedankt|nee dank je|laat maar|laat maar zitten|stop|annuleer|toch niet|liever niet|nee laat maar)$/.test(
      tekst,
    )
  )
    return "annuleer";
  return null;
}

const GEZONDHEID = /(?:allergi|intoleran|coeliakie|diabet|suikerziekte|zwanger|medicatie)/;

/** "We eten geen koriander", "ik lust geen spruitjes", "onthoud: geen champignons". */
function voorkeurIn(tekst: string, w: readonly string[]): Opdracht | null {
  if (GEZONDHEID.test(tekst)) {
    // Een vraag over een recept ("past dit bij …") is geen melding.
    if (/\b(?:past|passen|geschikt|veilig|recept|dit|dat|zoek)\b/.test(tekst) || w.length > 12)
      return null;
    return { soort: "allergie-melding" };
  }
  const vergeet =
    /\b(?:vergeet|wis)\b (?:dat (?:we|ik) geen )?(.+?)(?: (?:niet )?(?:eten|eet|lusten|lust))?$/.exec(
      tekst,
    ) ?? /\b(?:we|ik|wij) (?:eten|eet|lusten|lust) (?:toch |nu |weer )+(?:wel )?(.+)$/.exec(tekst);
  if (vergeet) {
    const woorden = splitsProducten(vergeet[1]!.replace(/\b(?:weer|wel|toch|nu)\b/g, " "));
    if (woorden.length) return { soort: "voorkeur", wijziging: { soort: "vergeet", woorden } };
  }
  const m =
    /\b(?:we|wij|ik|ze|zij|hij|de kinderen|de kids|mijn (?:man|vrouw|partner|zoon|dochter|kinderen)|ons gezin|niemand hier)\b (?:eten|eet|lusten|lust|willen|wil|mogen|houden|hou|houdt|verdragen|verdraag)(?: echt| nooit| eigenlijk)* (?:geen|niet van|nooit) (.+)$/.exec(
      tekst,
    ) ??
    /\b(?:onthoud|voortaan|vanaf nu)\b(?: dat| :)? (?:we |ik )?(?:geen|nooit|niet meer) (.+)$/.exec(
      tekst,
    ) ??
    /^(?:geen|nooit meer) (.+?) (?:meer|voortaan|aub|alsjeblieft)$/.exec(tekst);
  if (m) {
    const woorden = splitsProducten(m[1]!.replace(/\b(?:meer|voortaan|graag|lusten|eten)\b/g, " "));
    if (!woorden.length) return null;
    if (woorden.some((x) => /^(?:vlees|vis)$/.test(x) || allergeenVanWoord(x)))
      return { soort: "allergie-melding" };
    return { soort: "voorkeur", wijziging: { soort: "vermijd", woorden } };
  }
  return null;
}

/** "Op woensdag hebben we weinig tijd", "elke vrijdag snel": een vaste gewoonte. */
function dagTijdIn(tekst: string, w: readonly string[]): Opdracht | null {
  const weinig = /\b(?:weinig tijd|geen tijd|druk|haast|snel|vlug|rap|kort)\b/.test(tekst);
  if (!weinig) return null;
  const dagWoord = w.find((x) => weekdagVan(x) !== null && x.length >= 3);
  if (!dagWoord) return null;
  const weekdag = weekdagVan(dagWoord)!;
  const terugkerend =
    /\b(?:elke|iedere|altijd|telkens|meestal|voortaan|onthoud|vanaf nu|steeds)\b/.test(tekst) ||
    /(?:dags|dagen)$/.test(dagWoord) ||
    new RegExp(`\\bop ${dagWoord}\\b.*\\bweinig tijd\\b`).test(tekst);
  if (!terugkerend || /\b(?:morgen|vandaag|vanavond|volgende|deze)\b/.test(tekst)) return null;
  return {
    soort: "voorkeur",
    wijziging: { soort: "dag-tijd", weekdag, minuten: minutenIn(tekst) ?? 30 },
  };
}

function feedbackIn(tekst: string, ctx: VraagContext): Opdracht | null {
  let gevoel: "pittig" | "zout" | "flauw" | "lekker" | "niet-lekker" | null = null;
  if (/\b(?:te|veel te|wat te|nogal|echt te|iets te) (?:pittig|pikant|heet|scherp)\b/.test(tekst))
    gevoel = "pittig";
  else if (/\b(?:te|veel te|wat te|iets te) zout\b/.test(tekst)) gevoel = "zout";
  else if (/\b(?:te|wat te|iets te) (?:flauw|smakeloos)\b|\bweinig smaak\b/.test(tekst))
    gevoel = "flauw";
  else if (
    /\b(?:was|vonden|vond|smaakte)\b.*\b(?:niet lekker|niks|vies|niet zo lekker)\b/.test(tekst)
  )
    gevoel = "niet-lekker";
  else if (
    /\b(?:was|vonden|vond|smaakte)\b.*\b(?:lekker|heerlijk|super|top|een succes|fantastisch)\b/.test(
      tekst,
    )
  )
    gevoel = "lekker";
  if (!gevoel) return null;
  const r = receptUit(tekst, ctx, [
    /\b(?:was|vonden|vond|smaakte|we|ik|het|te|veel|wat|nogal|echt|iets|pittig|pikant|heet|scherp|zout|flauw|smakeloos|niet|lekker|heerlijk|super|top|een|succes|niks|vies|zo|weinig|smaak|fantastisch|de|kinderen)\b/g,
  ]);
  return { soort: "feedback", gevoel, receptId: r.id };
}

function lijstItemIn(tekst: string, ctx: VraagContext): Opdracht | null {
  const LIJST =
    "(?:de |mijn |m n |het )?(?:boodschappen ?)?(?:lijst|lijstje|boodschappenlijst|boodschappenlijstje)";
  const erbij =
    new RegExp(
      `^(?:zet|doe|plaats|schrijf|voeg|zet ook|doe ook)\\s+(.+?)\\s+(?:op|bij|aan|in)\\s+${LIJST}(?:\\s+toe)?$`,
    ).exec(tekst) ??
    new RegExp(`^(.+?)\\s+op\\s+${LIJST}(?: aub| graag| alsjeblieft)?$`).exec(tekst) ??
    /^(?:ik moet|we moeten|ik moet nog|we moeten nog) (.+?) (?:kopen|halen)$/.exec(tekst);
  const eraf =
    new RegExp(
      `^(?:haal|schrap|verwijder|doe|wis)\\s+(.+?)\\s+(?:van|uit|af)\\s+${LIJST}(?:\\s+af)?$`,
    ).exec(tekst) ??
    new RegExp(`^(.+?)\\s+(?:mag|mogen)\\s+(?:van|uit|af)\\s+${LIJST}(?:\\s+af)?$`).exec(tekst);
  const m = erbij ?? eraf;
  if (!m) return null;
  const stuk = m[1]!;
  // "de ingrediënten van stoofvlees" of een receptnaam: dat is de bestaande regel (op-lijst).
  if (/\b(?:ingredienten|ingredient|boodschappen voor|alles voor|alles van)\b/.test(stuk))
    return null;
  if (erbij && ctx.recepten && vindRecept(stuk, ctx.recepten)) return null;
  const producten = splitsProducten(stuk.replace(/\b(?:ook|nog|wat|een|paar|beetje)\b/g, " "));
  if (!producten.length) return null;
  return { soort: "lijst-item", actie: erbij ? "erbij" : "eraf", producten };
}

function weekMakenIn(tekst: string, w: readonly string[], vandaag: string): Opdracht | null {
  // Ook met een typfout ("weel", "wek").
  if (!/\b(?:week|weekmenu|weekplanning|weekje|weel|wek|weeek|weekmeni)\b/.test(tekst)) return null;
  if (heeft(w, "goedkoper", "verplaats", "verplaatsen", "wissel") || /\bvervang\b/.test(tekst))
    return null;
  const plan =
    /\b(?:plan|plannen|inplannen|stel|samenstellen|vul|vullen|regel|maak een|maak mijn|maak me een|maak ons een|nieuw|nieuwe)\b/.test(
      tekst,
    );
  if (!plan) return null;
  const wd = (new Date(`${vandaag}T12:00:00`).getDay() + 6) % 7; // 0 = maandag
  let van = vandaag;
  let tot = plusDagen(vandaag, 6 - wd);
  if (/\b(?:volgende|naaste|volgend) (?:week|weel|wek|weeek)\b/.test(tekst)) {
    van = plusDagen(vandaag, 7 - wd);
    tot = plusDagen(van, 6);
  } else if (/\b(?:komende week|komende 7 dagen|de komende dagen)\b/.test(tekst)) {
    tot = plusDagen(vandaag, 6);
  } else if (wd >= 5 && !/\bdeze week\b/.test(tekst)) {
    // Zaterdag of zondag: "plan mijn week" gaat over de nieuwe week.
    van = plusDagen(vandaag, 7 - wd);
    tot = plusDagen(van, 6);
  }
  const goedkoop =
    heeft(w, "goedkoop", "goedkope", "zuinig", "zuinige", "besparen", "voordelig") ||
    /\b(?:weinig geld|binnen (?:mijn |het )?budget|budgetvriendelijk|niet te duur)\b/.test(tekst);
  const snel =
    heeft(w, "snel", "snelle", "vlug", "rap") || /\b(?:weinig tijd|geen tijd)\b/.test(tekst);
  return { soort: "week-maken", van, tot, goedkoop, snel };
}

function zoekReceptIn(tekst: string, w: readonly string[]): Opdracht | null {
  const zoekt =
    ZOEKWOORD.test(tekst) &&
    /\b(?:recept|recepten|gerecht|gerechten|idee|ideeen|iets|schotel|soep|salade|pasta)\b/.test(
      tekst,
    );
  const kort = /^(?:recepten|recept|gerechten) (?:met|van|voor|zonder) /.test(tekst);
  if (!zoekt && !kort) return null;
  const snel = heeft(w, "snel", "snelle", "vlug", "rap") || /\bweinig tijd\b/.test(tekst);
  const goedkoop = heeft(w, "goedkoop", "goedkope", "budget", "voordelig", "zuinig");
  const vega = heeft(w, "vegetarisch", "vegetarische", "veggie", "vega", "vleesloos");
  const zoek = tekst
    .replace(ZOEKWOORD, " ")
    .replace(
      /\b(?:recept|recepten|gerecht|gerechten|idee|ideeen|iets|een|snel|snelle|vlug|goedkoop|goedkope|budget|vegetarisch|vegetarische|veggie|vega|vleesloos|lekker|lekkere|lekkers|met|voor|van|op|basis|wat|aan|laat|zien|me|mij|je|jullie|er|is|zijn|leuk|leuke|nieuw|nieuwe|eens|toch|alsjeblieft|aub|graag|weinig|tijd)\b/g,
      " ",
    )
    .split(" ")
    .filter((x) => x && !STOP.has(x))
    .join(" ")
    .trim();
  return {
    soort: "zoek-recept",
    zoek,
    ...(snel ? { snel } : {}),
    ...(goedkoop ? { goedkoop } : {}),
    ...(vega ? { vega } : {}),
  };
}

function ideeDagIn(tekst: string, dagen: { datum: string }[], vandaag: string): Opdracht | null {
  if (/\bwat (?:eten|koken|schaft|schaften|eet|kook) (?:we|wij|ik|jullie)\b/.test(tekst))
    return null;
  const vraag =
    /\b(?:wat zullen we|wat kunnen we|wat moet ik|wat kan ik|wat maak ik|wat zal ik|wat maken we|heb je een idee|een idee|ideeen|voorstel|inspiratie)\b/.test(
      tekst,
    ) && /\b(?:eten|koken|maken|klaarmaken|idee|ideeen|voorstel|inspiratie)\b/.test(tekst);
  if (!vraag || /\bmet\b/.test(tekst)) return null;
  const datum = dagen[0]?.datum ?? (/\b(?:vanavond|vandaag|straks)\b/.test(tekst) ? vandaag : null);
  if (!datum) return null;
  return { soort: "idee-dag", datum };
}

function receptAanpassenIn(tekst: string, ctx: VraagContext): Opdracht | null {
  const personen = personenIn(tekst);
  const { zonder, weglaten, vlees } = zonderIn(tekst);
  const vegetarisch = vlees || /\b(?:vegetarisch|veggie|vega|vleesloos|zonder vlees)\b/.test(tekst);
  if (!personen && !zonder.length && !weglaten.length && !vegetarisch) return null;
  const r = receptUit(tekst, ctx, [
    /\bzonder [a-z ,]+?(?= voor\b|$)/g,
    /\bvoor (?:\d{1,2}|een|twee|drie|vier|vijf|zes|zeven|acht|negen|tien|elf|twaalf)(?: (?:personen|persoon|mensen|man|pers|eters|gasten))?\b/g,
    /\b\d{1,2} (?:personen|mensen|eters|gasten)\b/g,
    /\b(?:maak|maken|pas|aan|aanpassen|verander|kan|ik|je|wil|het|ook|nog|en|dan|graag|vegetarisch|veggie|vega|vleesloos|glutenvrij|lactosevrij|notenvrij|eivrij|zuivelvrij|pindavrij)\b/g,
  ]);
  if (!r.id) return null;
  const metVerwijzing = VERWIJZING.test(tekst) || r.expliciet || !!ctx.recept;
  // Zonder recept op het scherm en zonder "dit": alleen met porties of meerdere wensen (anders
  // blijft het de bestaande regel "maak … glutenvrij" die het recept opent).
  const veel = (personen ? 1 : 0) + zonder.length + weglaten.length + (vegetarisch ? 1 : 0);
  if (!metVerwijzing && veel < 2 && !ctx.onderwerp?.receptId) return null;
  if (r.expliciet && !ctx.recept && !personen && veel < 2) return null;
  return {
    soort: "recept-aanpassen",
    zoek: r.zoek,
    receptId: r.id,
    ...(personen ? { personen } : {}),
    zonder,
    weglaten,
    vegetarisch,
  };
}

/** "En voor 6 personen?", "zonder ui", "en ook zonder noten": bouwt verder op het vorige voorstel. */
function samenvoegen(nieuw: Opdracht, vorige: Opdracht | undefined): Opdracht {
  if (nieuw.soort !== "recept-aanpassen" || vorige?.soort !== "recept-aanpassen") return nieuw;
  if (nieuw.receptId !== vorige.receptId) return nieuw;
  return {
    ...nieuw,
    personen: nieuw.personen ?? vorige.personen,
    zonder: [...new Set([...vorige.zonder, ...nieuw.zonder])],
    weglaten: [...new Set([...vorige.weglaten, ...nieuw.weglaten])],
    vegetarisch: nieuw.vegetarisch || vorige.vegetarisch,
  };
}

/** De datum in een opdracht vervangen ("en morgen?"). */
function metDatum(o: Opdracht, datum: string): Opdracht | null {
  switch (o.soort) {
    case "wat-eten":
    case "vervang":
    case "weinig-tijd":
    case "niet-thuis":
    case "eter":
    case "idee-dag":
    case "plan-recept":
      return { ...o, datum };
    default:
      return null;
  }
}

const RANG: Record<string, number> = {
  eerste: 0,
  "1e": 0,
  tweede: 1,
  "2e": 1,
  derde: 2,
  "3e": 2,
  vierde: 3,
  vijfde: 4,
  laatste: -1,
};

function planVerwijzingIn(
  tekst: string,
  dagen: { datum: string }[],
  ctx: VraagContext,
): Opdracht | null {
  if (!/\b(?:plan|plannen|inplannen|zet)\b/.test(tekst)) return null;
  const o = ctx.onderwerp;
  const rang = /\b(eerste|1e|tweede|2e|derde|3e|vierde|vijfde|laatste)\b/.exec(tekst)?.[1];
  let receptId: string | undefined;
  if (rang && o?.ideeen?.length) {
    const i = RANG[rang]!;
    receptId = i < 0 ? o.ideeen.at(-1) : o.ideeen[i];
  } else if (/\b(?:dat|dit|het|die|deze)\b/.test(tekst) && !/\bweek\b/.test(tekst)) {
    receptId = ctx.recept?.id ?? o?.receptId ?? o?.ideeen?.[0];
  } else if (/^(?:plan|zet)\b/.test(tekst) && !/\b(?:lijst|week)\b/.test(tekst)) {
    // "plan stoofvlees vrijdag": een recept op naam.
    const rest = tekst
      .split(" ")
      .filter(
        (x, i) => !dagenIn([x], ctx.vandaag).length && i > 0 && !/^(?:op|in|voor|nog)$/.test(x),
      )
      .join(" ");
    receptId = rest ? vindRecept(rest, ctx.alleRecepten ?? ctx.recepten ?? [])?.id : undefined;
  }
  if (!receptId) return null;
  return { soort: "plan-recept", receptId, datum: dagen[0]?.datum ?? ctx.vandaag };
}

/** M9 C-10: een vraag naar de kost van de week (alleen lezen, geen wijziging). */
export function weekKostVraag(tekst: string): boolean {
  if (/\b(?:goedkoper|goedkopere|goedkoop|maak|plan|vervang)\b/.test(tekst)) return false;
  if (!/\b(?:wat|hoeveel|hoe duur)\b/.test(tekst)) return false;
  const kost =
    /\b(?:kost|kosten|kostte|duur|betaal|betalen|uitgeven|uitgegeven)\b|\bgeef (?:ik|we)\b.*\buit\b/;
  const week = /\b(?:week|weekmenu|weekbudget|budget)\b|\bgeef (?:ik|we)\b.*\buit\b/;
  return kost.test(tekst) && week.test(tekst);
}

// ---------------------------------------------------------------- herkennen

/**
 * Herkent één vraag, met het gesprek als context. Twijfel = niet begrepen (nooit gokken bij een
 * wijziging): dan mag een taalmodel proberen, of krijg je voorbeelden.
 */
export function herkenVraag(zin: string, ctx: VraagContext): VraagHerkenning {
  const gewoon = normaliseerTekst(zin.slice(0, 300));
  if (!gewoon) return { ok: false, reden: "Typ of kies een vraag.", voorbeelden: VOORBEELDEN };
  // Komma's worden "en" (normaliseren haalt ze weg): "kip, paprika en rijst" blijven drie dingen.
  const tekst = normaliseerTekst(zin.slice(0, 300).replace(/\s*,\s*(?=\S)/g, " en "));
  const w = tekst.split(" ");
  const dagen = dagenIn(w, ctx.vandaag);
  const vorige = ctx.onderwerp?.laatste;
  const ok = (opdracht: Opdracht): VraagHerkenning => ({ ok: true, opdracht });

  const controle = controleIn(gewoon.replace(/\s*(?:dank je|dankjewel|bedankt|merci)$/, "").trim());
  if (controle) return { ok: true, controle };

  // "En morgen?", "en vrijdag dan?": het vorige, op een andere dag.
  const alleenDag = w.every(
    (x, i) => /^(?:en|dan|ook|op|voor|nog|eens)$/.test(x) || dagen.some((d) => d.index === i),
  );
  if (vorige && dagen.length === 1 && alleenDag && w.length <= 5) {
    const o = metDatum(vorige, dagen[0]!.datum);
    if (o) return ok(o);
    if (vorige.soort === "week-maken" && /\bvolgende\b/.test(tekst)) {
      const w2 = weekMakenIn(`plan volgende week`, ["plan", "volgende", "week"], ctx.vandaag);
      if (w2 && w2.soort === "week-maken")
        return ok({ ...w2, goedkoop: vorige.goedkoop, snel: vorige.snel });
    }
  }
  if (vorige?.soort === "week-maken" && /^(?:en )?(?:ook )?(?:voor )?volgende week$/.test(tekst)) {
    const w2 = weekMakenIn("plan volgende week", ["plan", "volgende", "week"], ctx.vandaag);
    if (w2 && w2.soort === "week-maken")
      return ok({ ...w2, goedkoop: vorige.goedkoop, snel: vorige.snel });
  }

  // M9 C-10: "Wat kost mijn week?", "hoeveel geef ik deze week uit?" (niet "maak … goedkoper").
  if (weekKostVraag(tekst)) return ok({ soort: "week-kost" });

  // A-Z-test 21 dec 2026: "wat kan ik vanavond snel koken met kip?" — het ingrediënt gaat voor
  // de tijdsvoorkeur (vroeger: Griekse salade voorgesteld, de kip genegeerd).
  const voorkeur = voorkeurIn(tekst, w) ?? (vraagMetIngredient(tekst) ? null : dagTijdIn(tekst, w));
  if (voorkeur) return ok(voorkeur);

  const feedback = feedbackIn(tekst, ctx);
  if (feedback) return ok(feedback);

  const lijst = lijstItemIn(tekst, ctx);
  if (lijst) return ok(lijst);

  const week = weekMakenIn(tekst, w, ctx.vandaag);
  if (week) return ok(week);

  const plan = planVerwijzingIn(tekst, dagen, ctx);
  if (plan) return ok(plan);

  const vroegIdee = dagen.length ? ideeDagIn(tekst, dagen, ctx.vandaag) : null;
  if (vroegIdee) return ok(vroegIdee);

  const zoek = zoekReceptIn(tekst, w);
  if (zoek) return ok(zoek);

  // Past dit voor iedereen / het hele gezin?
  if (
    /\b(?:past|passen|geschikt|veilig|kan iedereen|mag iedereen|kan (?:heel |het hele )?(?:het |ons )?gezin|kunnen we allemaal)\b/.test(
      tekst,
    ) &&
    /\b(?:iedereen|allemaal|het gezin|ons gezin|de familie|heel het gezin|het hele gezin|ons)\b/.test(
      tekst,
    )
  ) {
    const r = receptUit(tekst, ctx, [
      /\b(?:past|passen|geschikt|veilig|kan|mag|iedereen|allemaal|het|gezin|ons|de|familie|heel|hele|eten|voor|bij)\b/g,
    ]);
    return ok({ soort: "past-gezin", zoek: r.zoek, receptId: r.id });
  }

  // Goedkoper alternatief voor een recept (niet "maak mijn week goedkoper").
  if (
    !/\bweek\b/.test(tekst) &&
    (heeft(w, "goedkoper", "goedkopere") || /\b(?:goedkoop alternatief|minder duur)\b/.test(tekst))
  ) {
    const r = receptUit(tekst, ctx, [
      /\b(?:goedkoper|goedkopere|goedkoop|alternatief|minder|duur|iets|dan|een|voor|is|er|heb|je|wat|maak|maken)\b/g,
    ]);
    if (r.id && (r.expliciet || VERWIJZING.test(tekst) || ctx.recept))
      return ok({ soort: "goedkoper-alternatief", zoek: r.zoek, receptId: r.id });
  }

  const aanpassen = receptAanpassenIn(tekst, ctx);
  if (aanpassen) {
    // Een korte vervolgvraag ("zonder ui", "en voor 6?") bouwt verder op het vorige voorstel.
    const kort = w.length <= 6 || /^(?:en|ook|maar)\b/.test(tekst);
    return ok(kort ? samenvoegen(aanpassen, vorige) : aanpassen);
  }

  const idee = ideeDagIn(tekst, dagen, ctx.vandaag);
  if (idee) return ok(idee);

  // Voorraad: "wat kan ik maken met wat ik in huis heb?"
  if (
    /\b(?:wat ik (?:nog )?in huis heb|wat we in huis hebben|mijn voorraad|de voorraad|in de kast|in de koelkast|wat er nog ligt)\b/.test(
      tekst,
    ) &&
    /\b(?:maken|koken|eten|recept|idee|ideeen)\b/.test(tekst)
  )
    return ok({ soort: "wat-met", ingredient: "", voorraad: true });

  const h = herkenOpdracht(zin, ctx);
  if (h.ok && h.opdracht.soort === "wat-met") {
    // "kip en paprika": elk ingrediënt apart (acties.ts zoekt gerechten met allemaal of de meeste).
    const met = /\b(?:met|van|uit) (.+)$/.exec(tekst)?.[1];
    const delen = splitsProducten(
      met && splitsProducten(met).length > splitsProducten(h.opdracht.ingredient).length
        ? met
        : h.opdracht.ingredient,
    );
    return ok({ ...h.opdracht, ingredient: delen.join(" en ") || h.opdracht.ingredient });
  }
  return h;
}

/** Wat het gesprek na deze opdracht onthoudt (laatste recept, dag, opdracht). */
export function volgendOnderwerp(
  vorig: Onderwerp | undefined,
  o: Opdracht,
  ideeen?: readonly string[],
): Onderwerp {
  const uit: Onderwerp = { ...vorig, laatste: o };
  if ("receptId" in o && o.receptId) uit.receptId = o.receptId;
  if ("datum" in o && o.datum) uit.datum = o.datum;
  if (ideeen) uit.ideeen = ideeen;
  return uit;
}
