/**
 * P4 — Opdrachten herkennen zonder AI.
 *
 * Vaste regels voor wat je de assistent over je week vraagt ("maak mijn week goedkoper",
 * "vervang woensdag", "ik heb morgen 15 minuten", "Gust eet zaterdag mee", "niemand thuis
 * vrijdag", "zet de ingrediënten van X op de lijst", "wat kan ik maken met pompoen",
 * "verplaats donderdag naar vrijdag"). Nederlands en Vlaams, met varianten en kleine typfouten.
 *
 * De uitkomst is een gestructureerde opdracht of "niet begrepen" met voorbeelden. Herkennen is
 * alles wat hier gebeurt: uitvoeren gebeurt nooit zonder voorstel en bevestiging (acties.ts).
 * Een AI (als die ooit ingesteld is) mag alleen herkennen wat deze regels niet herkennen, en
 * levert dan dezelfde vorm op (herkenner.ts).
 */
import { normaliseerTekst } from "@/lib/zoeken";
import { regelAntwoord } from "./vragen";

export type Soort = "vlees" | "vis" | "vega";

export type Opdracht =
  | { soort: "goedkoper" }
  | { soort: "vervang"; datum: string; gewenst?: Soort | undefined; metEter?: string | undefined }
  | { soort: "weinig-tijd"; datum: string; minuten: number }
  | { soort: "eter"; datum: string; naam: string; mee: boolean }
  | { soort: "niet-thuis"; datum: string }
  | { soort: "op-lijst"; zoek: string; receptId?: string | undefined }
  | { soort: "wat-met"; ingredient: string; voorraad?: boolean | undefined }
  | { soort: "restjes" }
  /** Fase 3: een verzameling inplannen (alleen via de knop "Inplannen", niet uit tekst). */
  | { soort: "collectie"; naam: string; receptIds: string[] }
  | { soort: "verplaats"; van: string; naar: string }
  /** A-032: "Wat eten we vandaag?" — alleen tonen wat gepland staat, niets veranderen. */
  | { soort: "wat-eten"; datum: string }
  /** A-033: "Past stoofvlees voor Gust?" — de veiligheidscontrole voor één gezinslid. */
  | { soort: "past-voor"; naam: string; zoek: string; receptId?: string | undefined }
  /** A-033: "Maak de stoofvlees glutenvrij" — doorsturen naar "Pas aan" op het recept. */
  | { soort: "aanpassen"; zoek: string; receptId?: string | undefined; doel: AanpasDoel }
  /** A-033: een korte kookvraag ("hoe lang moet een ei koken?") met een vast antwoord. */
  | { soort: "kookvraag"; antwoord: string }
  // ---- M3 (Vraag Foodlo): herkend in intentie.ts, zelfde voorstel-en-bevestig-weg ----
  /** Een recept aanpassen in het gesprek: porties, zonder allergenen of ingrediënten, vegetarisch. */
  | {
      soort: "recept-aanpassen";
      zoek: string;
      receptId?: string | undefined;
      personen?: number | undefined;
      /** Allergeen-id's ("noten", "gluten"). */
      zonder: string[];
      /** Gewone ingrediënten die eruit moeten ("ui"). */
      weglaten: string[];
      vegetarisch: boolean;
    }
  /** Recepten zoeken: eigen kookboek, Foodlo-keuken en makers die je volgt. */
  | {
      soort: "zoek-recept";
      zoek: string;
      snel?: boolean | undefined;
      goedkoop?: boolean | undefined;
      vega?: boolean | undefined;
    }
  /** Ideeën voor één dag ("wat zullen we vanavond eten?"), met "Plan dit". */
  | { soort: "idee-dag"; datum: string }
  /** Een week voorstellen (lege dagen van..tot), eventueel goedkoop of snel. */
  | { soort: "week-maken"; van: string; tot: string; goedkoop: boolean; snel: boolean }
  /** Losse producten op of van je boodschappenlijst. */
  | { soort: "lijst-item"; actie: "erbij" | "eraf"; producten: string[] }
  /** Eén recept inplannen (uit een idee of "plan dat morgen"). */
  | { soort: "plan-recept"; receptId: string; datum: string }
  /** Een goedkoper gerecht dan dit recept. */
  | { soort: "goedkoper-alternatief"; zoek: string; receptId?: string | undefined }
  /** M9 C-10: "Wat kost mijn week?" — zelfde getal en label als Week (WeekBudget). */
  | { soort: "week-kost" }
  /** Past dit recept voor iedereen in het gezin? */
  | { soort: "past-gezin"; zoek: string; receptId?: string | undefined }
  /** Iets onthouden in je voorkeuren (na bevestiging). */
  | { soort: "voorkeur"; wijziging: VoorkeurWijziging }
  /** Een allergie wordt nooit als vrije voorkeur bewaard: doorverwijzen naar Mijn allergieën. */
  | { soort: "allergie-melding" }
  /** Feedback op een gerecht ("dit was te pittig"). */
  | { soort: "feedback"; gevoel: Feedback; receptId?: string | undefined };

/** Wat Foodlo mag onthouden: altijd in je bestaande voorkeuren (weekmenu), nooit als vrije tekst. */
export type VoorkeurWijziging =
  | { soort: "vermijd"; woorden: string[] }
  | { soort: "vergeet"; woorden: string[] }
  | { soort: "dag-tijd"; weekdag: number; minuten: number };

export type Feedback = "pittig" | "zout" | "flauw" | "lekker" | "niet-lekker";

/** Wat "Pas aan" op een recept kan: vegetarisch, of zonder één allergeen. */
export type AanpasDoel = "vegetarisch" | `zonder-${string}`;

export type Herkenning =
  { ok: true; opdracht: Opdracht } | { ok: false; reden: string; voorbeelden: readonly string[] };

export type HerkenContext = {
  /** Vandaag (JJJJ-MM-DD), voor "morgen" en weekdagen. */
  vandaag: string;
  /** Namen van gezinsleden (voor "Gust eet zaterdag mee"). */
  namen?: readonly string[];
  /** Eigen recepten (voor "zet de ingrediënten van … op de lijst"). */
  recepten?: readonly { id: string; title: string }[];
};

export const VOORBEELDEN = [
  "Maak mijn week goedkoper",
  "Vervang woensdag",
  "Ik heb morgen 15 minuten",
  "Niemand thuis vrijdag",
  "Verplaats donderdag naar vrijdag",
  "Wat kan ik maken met pompoen?",
  "Wat kan ik met mijn restjes?",
  "Wat eten we vandaag?",
] as const;

// ---------------------------------------------------------------- woorden

export const WEEKDAGEN: [string, string[]][] = [
  ["maandag", ["ma", "maan"]],
  ["dinsdag", ["di", "dins"]],
  ["woensdag", ["wo", "woe", "woens"]],
  ["donderdag", ["do", "dond", "donder"]],
  ["vrijdag", ["vr", "vrij", "vrydag"]],
  ["zaterdag", ["za", "zat", "zaterdach"]],
  ["zondag", ["zo", "zon"]],
];

/** Afstand tussen twee woorden (Levenshtein), gestopt boven `max`. */
export function afstand(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let vorige = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const rij = [i];
    let kleinste = i;
    for (let j = 1; j <= b.length; j++) {
      const w = Math.min(
        vorige[j]! + 1,
        rij[j - 1]! + 1,
        vorige[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      rij.push(w);
      kleinste = Math.min(kleinste, w);
    }
    if (kleinste > max) return max + 1;
    vorige = rij;
  }
  return vorige[b.length]!;
}

/** Lijkt dit woord (met een kleine typfout) op het doel? Korte woorden moeten exact zijn. */
export function lijkt(woord: string, doel: string): boolean {
  if (woord === doel) return true;
  // Eerste letter moet kloppen: "zorgen" is geen "morgen".
  if (doel.length < 5 || woord.length < 4 || woord[0] !== doel[0]) return false;
  const max = doel.length >= 8 ? 2 : 1;
  return afstand(woord, doel, max) <= max;
}

export const heeft = (w: readonly string[], ...doelen: string[]) =>
  w.some((x) => doelen.some((d) => lijkt(x, d)));

export function plusDagen(datum: string, n: number): string {
  const d = new Date(`${datum}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Index van de weekdag (0 = maandag) als dit woord een weekdag is. */
export function weekdagVan(woord: string): number | null {
  for (let i = 0; i < WEEKDAGEN.length; i++) {
    const [naam, kort] = WEEKDAGEN[i]!;
    if (woord === naam || kort.includes(woord)) return i;
    // "woensag", "donderdg", "zatedag": typfouten in de volledige naam.
    if (woord.length >= 6 && afstand(woord, naam, 2) <= 2) return i;
    // "woensdagavond", "vrijdagmiddag"
    if (woord.startsWith(naam) && woord.length > naam.length) return i;
  }
  return null;
}

type DagTreffer = { datum: string; index: number };

/** Alle dagen in de zin, in volgorde: vandaag, morgen, overmorgen, weekdagen ("volgende …"). */
export function dagenIn(woorden: readonly string[], vandaag: string): DagTreffer[] {
  const uit: DagTreffer[] = [];
  const wdVandaag = (new Date(`${vandaag}T12:00:00`).getDay() + 6) % 7;
  woorden.forEach((w, index) => {
    if (w === "vandaag" || w === "vanavond" || lijkt(w, "vanavond")) {
      uit.push({ datum: vandaag, index });
      return;
    }
    if (w === "overmorgen" || lijkt(w, "overmorgen")) {
      uit.push({ datum: plusDagen(vandaag, 2), index });
      return;
    }
    if (w === "morgen" || w === "morgenavond" || lijkt(w, "morgen")) {
      uit.push({ datum: plusDagen(vandaag, 1), index });
      return;
    }
    // Korte afkortingen ("ma", "do", "zo") alleen als ze duidelijk een dag zijn: niet "do" als
    // werkwoord ("wat do ik") en niet "zo" in "zo snel mogelijk". Daarom: alleen na "op" of
    // vóór "naar", of als het hele woord minstens 3 letters heeft.
    const wd = weekdagVan(w);
    if (wd === null) return;
    if (w.length <= 2) {
      const voor = woorden[index - 1];
      const na = woorden[index + 1];
      if (!(voor === "op" || voor === "van" || voor === "naar" || na === "naar")) return;
    }
    let verschil = (wd - wdVandaag + 7) % 7;
    if (woorden[index - 1] === "volgende" || woorden[index - 2] === "volgende") verschil += 7;
    uit.push({ datum: plusDagen(vandaag, verschil), index });
  });
  return uit;
}

export const STOP = new Set([
  "de",
  "het",
  "een",
  "mijn",
  "m",
  "n",
  "me",
  "van",
  "voor",
  "aub",
  "alsjeblieft",
  "alstublieft",
  "graag",
  "eens",
  "even",
  "nog",
  "ik",
  "je",
  "jij",
  "wij",
  "we",
  "kan",
  "kun",
  "kunnen",
  "wil",
  "zou",
  "maken",
  "maak",
  "doen",
  "doe",
  "met",
  "iets",
  "wat",
]);

function soortIn(w: readonly string[]): Soort | undefined {
  if (heeft(w, "vegetarisch", "veggie", "vega", "vleesloos", "groenten", "veganistisch"))
    return "vega";
  if (heeft(w, "vis", "zalm", "visgerecht")) return "vis";
  if (heeft(w, "vlees", "vleesgerecht")) return "vlees";
  return undefined;
}

/** Minuten in de zin: "15 minuten", "20 min", "een kwartier", "half uur", "1 uur". */
export function minutenIn(tekst: string): number | null {
  const m = /(\d{1,3})\s*(?:minuten|minuutjes|minuut|min|mins|m)\b/.exec(tekst);
  if (m) return Math.max(5, Math.min(240, Number(m[1])));
  if (/\b(half|halve|halfuur|halfuurtje|halfke)\b/.test(tekst)) return 30;
  if (/\bkwartier(tje)?\b/.test(tekst)) return 15;
  const u = /(\d)\s*(?:uur|u)\b/.exec(tekst);
  if (u) return Math.min(240, Number(u[1]) * 60);
  if (/\been uur(tje)?\b/.test(tekst)) return 60;
  return null;
}

/** Welke naam uit het gezin staat in de zin (ook met een kleine typfout)? */
export function naamIn(woorden: readonly string[], namen: readonly string[]): string | null {
  for (const naam of namen) {
    const n = normaliseerTekst(naam).split(" ")[0] ?? "";
    if (!n) continue;
    const letters = (x: string) => [...x].sort().join("");
    const raak = (w: string) =>
      w === n ||
      (n.length >= 5 && afstand(w, n, 1) <= 1) ||
      // Twee letters omgewisseld ("Gsut"): zelfde letters, zelfde eerste letter.
      (n.length >= 4 && w.length === n.length && w[0] === n[0] && letters(w) === letters(n));
    if (woorden.some(raak)) return naam;
  }
  return null;
}

/** Recept zoeken op titel: alle (of bijna alle) zoekwoorden komen voor. */
export function vindRecept(
  zoek: string,
  recepten: readonly { id: string; title: string }[],
): { id: string; title: string } | null {
  const woorden = normaliseerTekst(zoek)
    .split(" ")
    .filter((w) => w.length >= 3 && !STOP.has(w));
  if (!woorden.length) return null;
  let beste: { r: { id: string; title: string }; score: number } | null = null;
  for (const r of recepten) {
    const titel = normaliseerTekst(r.title).split(" ");
    const raak = woorden.filter((w) =>
      titel.some((t) => t === w || t.startsWith(w) || (w.length >= 5 && afstand(t, w, 1) <= 1)),
    ).length;
    const score = raak / woorden.length;
    if (score >= 0.6 && (!beste || score > beste.score)) beste = { r, score };
  }
  return beste?.r ?? null;
}

const ZONDER: [RegExp, string][] = [
  [/\b(?:glutenvrij|zonder gluten|vrij van gluten)\b/, "zonder-gluten"],
  [/\b(?:lactosevrij|zonder (?:lactose|melk|zuivel))\b/, "zonder-melk"],
  [/\b(?:notenvrij|zonder noten)\b/, "zonder-noten"],
  [/\b(?:zonder eieren|zonder ei|eivrij)\b/, "zonder-eieren"],
  [/\bzonder (?:pinda|pindas)\b/, "zonder-pindas"],
  [/\bzonder (?:selder|selderij)\b/, "zonder-selder"],
  [/\bzonder (?:soja)\b/, "zonder-soja"],
  [/\bzonder (?:sesam)\b/, "zonder-sesam"],
  [/\bzonder (?:vis)\b/, "zonder-vis"],
];

/** "glutenvrij" → "zonder-gluten", "vegetarisch" → "vegetarisch"; anders null. */
function aanpasDoelIn(tekst: string): AanpasDoel | null {
  if (/\b(?:vegetarisch|veggie|vega|zonder vlees|vleesloos)\b/.test(tekst)) return "vegetarisch";
  for (const [re, doel] of ZONDER) if (re.test(tekst)) return doel as AanpasDoel;
  return null;
}

const niet = (reden: string): Herkenning => ({ ok: false, reden, voorbeelden: VOORBEELDEN });

// ---------------------------------------------------------------- herkennen

/**
 * Herkent één opdracht. Volgorde telt: eerst de meest specifieke (twee dagen, een lijst, een
 * naam), dan de algemene. Twijfel = niet begrepen (nooit gokken bij een wijziging).
 */
export function herkenOpdracht(zin: string, ctx: HerkenContext): Herkenning {
  const tekst = normaliseerTekst(zin.slice(0, 300));
  if (!tekst) return niet("Typ of kies een vraag.");
  const w = tekst.split(" ");
  const dagen = dagenIn(w, ctx.vandaag);
  const eersteDag = dagen[0]?.datum;

  // 1. Verplaatsen: twee dagen en "naar" / "verplaats" / "schuif" / "wissel … en …".
  const verplaatsWoord = heeft(w, "verplaats", "verplaatsen", "schuif", "schuiven", "verzet");
  const wisselTwee = heeft(w, "wissel", "ruil", "omwisselen") && dagen.length >= 2;
  if (dagen.length >= 2 && (verplaatsWoord || wisselTwee || w.includes("naar"))) {
    const [van, naar] = dagen;
    if (van!.datum === naar!.datum) return niet("Kies twee verschillende dagen.");
    return { ok: true, opdracht: { soort: "verplaats", van: van!.datum, naar: naar!.datum } };
  }

  // 2. Op de boodschappenlijst: "zet de ingrediënten van X op de lijst".
  const lijstWoord = w.some(
    (x) => lijkt(x, "lijst") || x === "lijstje" || lijkt(x, "boodschappenlijst"),
  );
  const ingredientWoord = heeft(w, "ingredienten", "ingredient", "boodschappen", "nodig");
  if (lijstWoord && (ingredientWoord || heeft(w, "zet", "plaats"))) {
    const m =
      /(?:van|voor)\s+(?:de\s+|het\s+|mijn\s+)?(.+?)\s+(?:op|aan|bij|naar)\s+(?:de\s+|mijn\s+|m n\s+)?(?:boodschappen\s*)?(?:lijst|lijstje|boodschappenlijst|boodschappenlijstje)\b/.exec(
        tekst,
      ) ??
      /(?:zet|plaats)\s+(?:de\s+|het\s+)?(.+?)\s+op\s+(?:de\s+|mijn\s+)?(?:boodschappen\s*)?(?:lijst|lijstje|boodschappenlijst)\b/.exec(
        tekst,
      );
    let zoek = (m?.[1] ?? "")
      .replace(
        /^(?:alle\s+)?(?:de\s+)?(?:ingredienten|ingredient|boodschappen)\s+(?:van|voor)\s+/,
        "",
      )
      .trim();
    if (/^(?:alle\s+)?(?:de\s+)?(?:ingredienten|ingredient|boodschappen)$/.test(zoek)) zoek = "";
    if (!zoek)
      return niet(
        "Voor welk recept? Bijvoorbeeld: zet de ingrediënten van stoofvlees op de lijst.",
      );
    const r = ctx.recepten ? vindRecept(zoek, ctx.recepten) : null;
    return { ok: true, opdracht: { soort: "op-lijst", zoek, receptId: r?.id } };
  }

  // 2b. Restjes (fase 3): "wat kan ik met mijn restjes?", "nog restjes over?".
  if (heeft(w, "restje", "restjes", "restjeskoken", "overschot", "overschotjes", "overschotten"))
    return { ok: true, opdracht: { soort: "restjes" } };

  const naam = naamIn(w, ctx.namen ?? []);

  // 2c. Past een gerecht voor iemand? "Past stoofvlees voor Gust?", "Mag Lotte de lasagne eten?"
  const pastVraag =
    /\b(?:past|passen|geschikt|veilig)\b/.test(tekst) ||
    (/\b(?:mag|kan)\b/.test(tekst) && /\beten\b/.test(tekst));
  if (naam && pastVraag && !w.includes("mee")) {
    const naamWoord = normaliseerTekst(naam).split(" ")[0] ?? "";
    const zoek = w
      .filter(
        (x) =>
          x !== naamWoord &&
          !STOP.has(x) &&
          !/^(past|passen|geschikt|veilig|mag|kan|eten|dit|dat|het|gerecht|recept|voor|wel|niet|ook|is|en)$/.test(
            x,
          ) &&
          !dagen.some((d) => w[d.index] === x),
      )
      .join(" ");
    const r = zoek && ctx.recepten ? vindRecept(zoek, ctx.recepten) : null;
    return {
      ok: true,
      opdracht: { soort: "past-voor", naam, zoek, receptId: r?.id },
    };
  }

  // 2d. Een recept aanpassen: "maak de stoofvlees glutenvrij", "maak lasagne vegetarisch".
  const doel = aanpasDoelIn(tekst);
  if (doel && heeft(w, "maak", "maken", "pas", "aanpassen", "verander")) {
    const zoek = tekst
      .replace(/\b(?:maak|maken|pas|aan|aanpassen|verander|veranderen|kan|je|ik|wil)\b/g, " ")
      .replace(
        /\b(?:glutenvrij|lactosevrij|notenvrij|vegetarisch|veggie|vega|zonder [a-z]+|vrij van [a-z]+)\b/g,
        " ",
      )
      .split(" ")
      .filter((x) => x && !STOP.has(x))
      .join(" ");
    const r = zoek && ctx.recepten ? vindRecept(zoek, ctx.recepten) : null;
    return { ok: true, opdracht: { soort: "aanpassen", zoek, receptId: r?.id, doel } };
  }

  // 3. Een gezinslid eet (niet) mee.
  if (naam && eersteDag && (w.includes("mee") || heeft(w, "meeeten", "komt", "aanschuiven"))) {
    const neen = w.includes("niet") || w.includes("geen");
    const vervangWoord = heeft(w, "vervang", "vervangen", "anders", "andere");
    if (vervangWoord && !neen)
      return {
        ok: true,
        opdracht: { soort: "vervang", datum: eersteDag, metEter: naam, gewenst: soortIn(w) },
      };
    return { ok: true, opdracht: { soort: "eter", datum: eersteDag, naam, mee: !neen } };
  }

  // 4. Niemand thuis / niet koken.
  const nietThuis =
    (w.includes("niemand") && heeft(w, "thuis", "eten", "eet")) ||
    /\bniet thuis\b/.test(tekst) ||
    /\bniet (?:koken|eten)\b/.test(tekst) ||
    /\b(?:uit eten|op restaurant|buitenshuis|op reis|weg)\b/.test(tekst) ||
    /\bgeen (?:eten|avondeten|maaltijd)\b/.test(tekst) ||
    heeft(w, "schrap", "schrappen", "annuleer");
  if (nietThuis && eersteDag)
    return { ok: true, opdracht: { soort: "niet-thuis", datum: eersteDag } };

  // 5. Weinig tijd: "ik heb morgen 15 minuten", "morgen snel iets", "morgen weinig tijd".
  //    Niet als er een ingrediënt gevraagd wordt ("snel koken met kip" → wat-met, A-Z-test).
  const minuten = minutenIn(tekst);
  const snel =
    /\bweinig tijd\b/.test(tekst) ||
    /\bgeen tijd\b/.test(tekst) ||
    heeft(
      w,
      "snel",
      "snelle",
      "sneller",
      "snels",
      "vlug",
      "vlugs",
      "haast",
      "rap",
      "rappe",
      "raps",
    );
  if (
    eersteDag &&
    (minuten !== null || snel) &&
    !heeft(w, "goedkoper") &&
    !vraagMetIngredient(tekst)
  )
    return {
      ok: true,
      opdracht: { soort: "weinig-tijd", datum: eersteDag, minuten: minuten ?? 30 },
    };

  // 6. Goedkoper.
  if (
    heeft(
      w,
      "goedkoper",
      "goedkoop",
      "goedkopere",
      "besparen",
      "bespaar",
      "zuiniger",
      "voordeliger",
    ) ||
    /\bminder (?:duur|geld|uitgeven|betalen)\b/.test(tekst) ||
    /\b(?:te duur|binnen (?:mijn |het )?budget)\b/.test(tekst)
  )
    return { ok: true, opdracht: { soort: "goedkoper" } };

  // 7. Vervangen: "vervang woensdag", "iets anders voor woensdag", "woensdag liever vis".
  const vervang =
    heeft(
      w,
      "vervang",
      "vervangen",
      "verander",
      "veranderen",
      "wissel",
      "wisselen",
      "ander",
      "andere",
      "anders",
    ) ||
    (/\bliever\b/.test(tekst) && !!soortIn(w));
  // 6b. A-032: "Wat eten we vandaag?", "wat staat er morgen op het menu?" — alleen tonen.
  if (
    !vervang &&
    (/\bwat (?:eten|koken|schaft|schaften|eet|kook)\b/.test(tekst) ||
      /\bwat staat er\b.*\b(?:menu|op tafel|gepland)\b/.test(tekst) ||
      /\bwat is het menu\b/.test(tekst) ||
      /\bwat (?:is|hebben we) (?:er )?(?:als |voor )?(?:eten|avondeten)\b/.test(tekst))
  )
    return { ok: true, opdracht: { soort: "wat-eten", datum: eersteDag ?? ctx.vandaag } };

  if (vervang && eersteDag)
    return {
      ok: true,
      opdracht: {
        soort: "vervang",
        datum: eersteDag,
        gewenst: soortIn(w),
        ...(naam && /\bmet\b/.test(tekst) ? { metEter: naam } : {}),
      },
    };
  if (vervang && !eersteDag && heeft(w, "vervang", "vervangen"))
    return niet("Welke dag wil je vervangen? Bijvoorbeeld: vervang woensdag.");

  // 8. Wat kan ik maken met …?
  const met =
    /\b(?:met|van|uit)\s+(?:de\s+|het\s+|mijn\s+|wat\s+|een\s+|die\s+)?([a-z][a-z ]{1,40})$/.exec(
      tekst,
    ) ??
    /\bik heb (?:nog )?(?:wat |een |veel )?([a-z][a-z ]{1,40}?)(?: over| liggen| in huis)?$/.exec(
      tekst,
    );
  const vraagWoord =
    heeft(w, "maken", "koken", "recept", "recepten", "idee", "ideeen") ||
    /\bwat (?:kan|doe|moet|maak)\b/.test(tekst) ||
    /\bik heb nog\b/.test(tekst);
  if (met && vraagWoord) {
    const ingredient = met[1]!
      .split(" ")
      .filter((x) => x && !STOP.has(x) && x !== "over" && x !== "liggen")
      .join(" ")
      .trim();
    if (ingredient.length >= 3) return { ok: true, opdracht: { soort: "wat-met", ingredient } };
  }

  // 9. A-033: korte kookvragen met een vast antwoord (zelfde lijst als "Vraag Foodlo").
  const antwoord = regelAntwoord(zin);
  if (antwoord) return { ok: true, opdracht: { soort: "kookvraag", antwoord } };

  if (dagen.length && !vervang)
    return niet("Wat wil je met die dag doen? Kies een voorbeeld hieronder.");
  return niet("Dat begrijp ik (nog) niet.");
}

/** Korte omschrijving van de opdracht, voor in het gesprek ("Ik begreep: …"). */
export function omschrijf(o: Opdracht, dagNaam: (datum: string) => string): string {
  switch (o.soort) {
    case "goedkoper":
      return "Je week goedkoper maken";
    case "vervang":
      return `Een ander gerecht voor ${dagNaam(o.datum)}${o.gewenst ? ` (${o.gewenst === "vega" ? "vegetarisch" : o.gewenst})` : ""}${o.metEter ? `, ${o.metEter} eet mee` : ""}`;
    case "weinig-tijd":
      return `${dagNaam(o.datum)}: hooguit ${o.minuten} minuten koken`;
    case "eter":
      return `${o.naam} eet ${dagNaam(o.datum)} ${o.mee ? "mee" : "niet mee"}`;
    case "niet-thuis":
      return `${dagNaam(o.datum)}: niemand thuis`;
    case "op-lijst":
      return `Ingrediënten van ${o.zoek} op de lijst`;
    case "wat-met":
      return `Gerechten met ${o.ingredient}`;
    case "verplaats":
      return `${dagNaam(o.van)} verplaatsen naar ${dagNaam(o.naar)}`;
    case "restjes":
      return "Wat je met je restjes kan doen";
    case "collectie":
      return `"${o.naam}" inplannen op je vrije dagen`;
    case "wat-eten":
      return `Wat er ${dagNaam(o.datum)} op het menu staat`;
    case "past-voor":
      return `Past ${o.zoek || "het gerecht"} voor ${o.naam}?`;
    case "aanpassen":
      return `${o.zoek || "Een recept"} ${o.doel === "vegetarisch" ? "vegetarisch" : o.doel.replace("zonder-", "zonder ")} maken`;
    case "kookvraag":
      return "Een kookvraag";
    case "recept-aanpassen": {
      const delen = [
        o.personen ? `voor ${o.personen} ${o.personen === 1 ? "persoon" : "personen"}` : null,
        o.vegetarisch ? "vegetarisch" : null,
        ...o.zonder.map((z) => `zonder ${z === "pindas" ? "pinda's" : z}`),
        ...o.weglaten.map((z) => `zonder ${z}`),
      ].filter(Boolean);
      return `${o.zoek || "Dit recept"} ${delen.join(", ")}`;
    }
    case "zoek-recept":
      return `Recepten zoeken${o.zoek ? ` met "${o.zoek}"` : ""}${o.snel ? ", snel" : ""}${o.goedkoop ? ", goedkoop" : ""}${o.vega ? ", vegetarisch" : ""}`;
    case "idee-dag":
      return `Ideeën voor ${dagNaam(o.datum)}`;
    case "week-maken":
      return `Een weekmenu van ${dagNaam(o.van)} tot ${dagNaam(o.tot)}${o.goedkoop ? ", goedkoop" : ""}${o.snel ? ", snel" : ""}`;
    case "lijst-item":
      return `${o.producten.join(", ")} ${o.actie === "erbij" ? "op" : "van"} je lijst`;
    case "plan-recept":
      return `Een recept inplannen voor ${dagNaam(o.datum)}`;
    case "goedkoper-alternatief":
      return `Iets goedkopers dan ${o.zoek || "dit recept"}`;
    case "week-kost":
      return "Wat je week kost";
    case "past-gezin":
      return `Past ${o.zoek || "dit recept"} voor iedereen?`;
    case "voorkeur":
      return o.wijziging.soort === "dag-tijd"
        ? `Onthouden: op ${WEEKDAGEN[o.wijziging.weekdag]![0]} weinig tijd`
        : o.wijziging.soort === "vermijd"
          ? `Onthouden: liever geen ${o.wijziging.woorden.join(", ")}`
          : `Vergeten: ${o.wijziging.woorden.join(", ")}`;
    case "allergie-melding":
      return "Een allergie";
    case "feedback":
      return "Je reactie op een gerecht";
  }
}

/**
 * "Wat kan ik (vanavond snel) koken met kip?": een vraag naar gerechten met een ingrediënt.
 * Gaat voor op een tijdsvoorkeur (A-Z-test 21 dec 2026: de kip werd genegeerd).
 */
export function vraagMetIngredient(tekst: string): boolean {
  return /\b(?:wat|iets|idee|ideeen)\b.*\b(?:maken|koken|klaarmaken|eten)\b.*\bmet\s+(?!wat\b|mijn voorraad|de voorraad)[a-z]{3,}/.test(
    tekst,
  );
}
