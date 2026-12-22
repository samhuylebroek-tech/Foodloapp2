/**
 * M3 — Vraag Foodlo: intentlaag (zonder AI). Gewone taal, Vlaams en typfouten → juiste opdracht en
 * entiteiten; vervolgvragen met het onderwerp; voorkeuren nooit als gezondheidsgegeven.
 */
import { describe, expect, it } from "vitest";
import {
  allergeenVanWoord,
  herkenVraag,
  isControle,
  personenIn,
  splitsProducten,
  volgendOnderwerp,
  zonderIn,
  type VraagContext,
} from "./intentie";
import type { Opdracht } from "./opdrachten";

// Maandag 16 november 2026.
const VANDAAG = "2026-11-16";
const DI = "2026-11-17";
const WO = "2026-11-18";
const VR = "2026-11-20";
const VOLGENDE_MA = "2026-11-23";
const VOLGENDE_ZO = "2026-11-29";
const ZO = "2026-11-22";

const EIGEN = [
  { id: "stoof", title: "Stoofvlees met frietjes" },
  { id: "bolo", title: "Spaghetti bolognese" },
  { id: "soep", title: "Romige pompoensoep" },
  { id: "witloof", title: "Witloof met hesp en kaassaus" },
];
const ALLE = [...EIGEN, { id: "start-pesto", title: "Pasta met pesto en geroosterde groenten" }];

const BASIS: VraagContext = {
  vandaag: VANDAAG,
  namen: ["Marie", "Jan", "Lotte", "Gust"],
  recepten: EIGEN,
  alleRecepten: ALLE,
};
const OP_RECEPT: VraagContext = {
  ...BASIS,
  recept: { id: "witloof", title: "Witloof met hesp en kaassaus" },
};

const opdracht = (zin: string, ctx: VraagContext = BASIS): Opdracht | null => {
  const h = herkenVraag(zin, ctx);
  return h.ok && !isControle(h) ? h.opdracht : null;
};

describe("intentlaag: gewone taal, Vlaams en typfouten (≥ 60 zinnen)", () => {
  const gevallen: [string, VraagContext, Partial<Opdracht> & { soort: Opdracht["soort"] }][] = [
    // recept aanpassen (met recept op het scherm)
    [
      "maak dit voor 6 zonder noten",
      OP_RECEPT,
      { soort: "recept-aanpassen", receptId: "witloof", personen: 6, zonder: ["noten"] },
    ],
    ["Maak dit voor zes personen", OP_RECEPT, { soort: "recept-aanpassen", personen: 6 }],
    ["kan dit voor 8 mensen?", OP_RECEPT, { soort: "recept-aanpassen", personen: 8 }],
    ["zonder ui aub", OP_RECEPT, { soort: "recept-aanpassen", weglaten: ["ui"] }],
    ["maak het glutenvrij", OP_RECEPT, { soort: "recept-aanpassen", zonder: ["gluten"] }],
    [
      "maak dit vegetarisch voor 4",
      OP_RECEPT,
      { soort: "recept-aanpassen", vegetarisch: true, personen: 4 },
    ],
    [
      "zonder pinda's en zonder selder",
      OP_RECEPT,
      { soort: "recept-aanpassen", zonder: ["pindas", "selder"] },
    ],
    ["dit maar dan lactosevrij", OP_RECEPT, { soort: "recept-aanpassen", zonder: ["melk"] }],
    [
      "voor 2 personen zonder hesp",
      OP_RECEPT,
      { soort: "recept-aanpassen", personen: 2, weglaten: ["hesp"] },
    ],
    [
      "maak de bolognese voor 6 zonder selder",
      BASIS,
      { soort: "recept-aanpassen", receptId: "bolo", personen: 6, zonder: ["selder"] },
    ],
    [
      "maak de stoofvlees voor 10 personen",
      BASIS,
      { soort: "recept-aanpassen", receptId: "stoof", personen: 10 },
    ],
    // bestaande regel blijft: één wens zonder scherm → doorsturen naar "Pas aan"
    ["Maak de spaghetti bolognese vegetarisch", BASIS, { soort: "aanpassen", receptId: "bolo" }],
    // recepten zoeken
    ["zoek een recept met kip", BASIS, { soort: "zoek-recept", zoek: "kip" }],
    [
      "heb je een snel vegetarisch recept?",
      BASIS,
      { soort: "zoek-recept", snel: true, vega: true },
    ],
    ["Zoek iets goedkoops met linzen", BASIS, { soort: "zoek-recept", zoek: "goedkoops linzen" }],
    ["ken je een recept voor lasagne", BASIS, { soort: "zoek-recept", zoek: "lasagne" }],
    ["recepten met pompoen", BASIS, { soort: "zoek-recept", zoek: "pompoen" }],
    ["geef me ideeën met tofu", BASIS, { soort: "zoek-recept", zoek: "tofu" }],
    ["zijn er recepten van chef ahmed", BASIS, { soort: "zoek-recept", zoek: "chef ahmed" }],
    // ideeën voor een dag
    ["wat zullen we vanavond eten?", BASIS, { soort: "idee-dag", datum: VANDAAG }],
    ["wat kan ik morgen koken", BASIS, { soort: "idee-dag", datum: DI }],
    ["heb je een idee voor vrijdag", BASIS, { soort: "idee-dag", datum: VR }],
    ["wat zal ik woensdag maken", BASIS, { soort: "idee-dag", datum: WO }],
    // week maken
    [
      "plan volgende week goedkoop",
      BASIS,
      { soort: "week-maken", van: VOLGENDE_MA, tot: VOLGENDE_ZO, goedkoop: true, snel: false },
    ],
    ["Plan mijn week", BASIS, { soort: "week-maken", van: VANDAAG, tot: ZO, goedkoop: false }],
    ["stel een weekmenu samen met snelle gerechten", BASIS, { soort: "week-maken", snel: true }],
    [
      "maak een weekmenu voor volgende week, niet te duur",
      BASIS,
      { soort: "week-maken", van: VOLGENDE_MA, goedkoop: true },
    ],
    ["vul de komende week aan", BASIS, { soort: "week-maken", van: VANDAAG, tot: "2026-11-22" }],
    ["plan volgende weel zuinig", BASIS, { soort: "week-maken" }],
    // bestaande weekopdrachten blijven
    ["Maak mijn week goedkoper", BASIS, { soort: "goedkoper" }],
    ["vervang woensdag", BASIS, { soort: "vervang", datum: WO }],
    ["Gust eet zaterdag mee", BASIS, { soort: "eter", naam: "Gust", mee: true }],
    ["niemand thuis vrijdag", BASIS, { soort: "niet-thuis", datum: VR }],
    ["Wat eten we vandaag?", BASIS, { soort: "wat-eten", datum: VANDAAG }],
    ["ik heb morgen 15 minuten", BASIS, { soort: "weinig-tijd", datum: DI, minuten: 15 }],
    [
      "zet de ingrediënten van stoofvlees op de lijst",
      BASIS,
      { soort: "op-lijst", receptId: "stoof" },
    ],
    // lijst aanpassen
    ["zet melk op de lijst", BASIS, { soort: "lijst-item", actie: "erbij", producten: ["melk"] }],
    [
      "doe ook eieren en boter op mijn lijstje",
      BASIS,
      { soort: "lijst-item", actie: "erbij", producten: ["eieren", "boter"] },
    ],
    [
      "koffie op de boodschappenlijst aub",
      BASIS,
      { soort: "lijst-item", actie: "erbij", producten: ["koffie"] },
    ],
    ["haal kaas van de lijst", BASIS, { soort: "lijst-item", actie: "eraf", producten: ["kaas"] }],
    [
      "ik moet nog wc-papier kopen",
      BASIS,
      { soort: "lijst-item", actie: "erbij", producten: ["wc papier"] },
    ],
    ["de tomaten mogen van de lijst", BASIS, { soort: "lijst-item", actie: "eraf" }],
    [
      "schrap appels van mijn lijst",
      BASIS,
      { soort: "lijst-item", actie: "eraf", producten: ["appels"] },
    ],
    // voorraad / wat met
    [
      "wat kan ik maken met kip en paprika",
      BASIS,
      { soort: "wat-met", ingredient: "kip en paprika" },
    ],
    [
      "Wat kan ik maken met kip, paprika en rijst?",
      BASIS,
      { soort: "wat-met", ingredient: "kip en paprika en rijst" },
    ],
    ["wat kan ik koken met wat ik in huis heb", BASIS, { soort: "wat-met", voorraad: true }],
    ["iets maken met mijn voorraad?", BASIS, { soort: "wat-met", voorraad: true }],
    ["wat kan ik met mijn restjes", BASIS, { soort: "restjes" }],
    // goedkoper alternatief, past bij gezin
    ["iets goedkopers dan dit", OP_RECEPT, { soort: "goedkoper-alternatief", receptId: "witloof" }],
    [
      "is er een goedkoper alternatief voor stoofvlees",
      BASIS,
      { soort: "goedkoper-alternatief", receptId: "stoof" },
    ],
    ["past dit voor iedereen?", OP_RECEPT, { soort: "past-gezin", receptId: "witloof" }],
    ["kan heel het gezin de bolognese eten", BASIS, { soort: "past-gezin", receptId: "bolo" }],
    ["Past stoofvlees voor Gust?", BASIS, { soort: "past-voor", naam: "Gust" }],
    // kookvragen (vaste tips)
    ["Hoe lang moet een ei koken?", BASIS, { soort: "kookvraag" }],
    ["mijn saus is te dun", BASIS, { soort: "kookvraag" }],
    // voorkeuren onthouden
    [
      "we eten geen koriander",
      BASIS,
      { soort: "voorkeur", wijziging: { soort: "vermijd", woorden: ["koriander"] } },
    ],
    [
      "Ik lust geen spruitjes en geen witloof",
      BASIS,
      { soort: "voorkeur", wijziging: { soort: "vermijd", woorden: ["spruitjes", "witloof"] } },
    ],
    [
      "de kinderen houden niet van champignons",
      BASIS,
      { soort: "voorkeur", wijziging: { soort: "vermijd", woorden: ["champignons"] } },
    ],
    [
      "onthoud dat we geen olijven eten",
      BASIS,
      { soort: "voorkeur", wijziging: { soort: "vermijd", woorden: ["olijven"] } },
    ],
    [
      "op woensdag hebben we weinig tijd",
      BASIS,
      { soort: "voorkeur", wijziging: { soort: "dag-tijd", weekdag: 2, minuten: 30 } },
    ],
    [
      "elke vrijdag moet het snel gaan, 20 minuten",
      BASIS,
      { soort: "voorkeur", wijziging: { soort: "dag-tijd", weekdag: 4, minuten: 20 } },
    ],
    [
      "dinsdags is het altijd druk",
      BASIS,
      { soort: "voorkeur", wijziging: { soort: "dag-tijd", weekdag: 1, minuten: 30 } },
    ],
    [
      "vergeet koriander",
      BASIS,
      { soort: "voorkeur", wijziging: { soort: "vergeet", woorden: ["koriander"] } },
    ],
    [
      "we eten toch weer koriander",
      BASIS,
      { soort: "voorkeur", wijziging: { soort: "vergeet", woorden: ["koriander"] } },
    ],
    // gezondheid wordt nooit een vrije voorkeur
    ["ik ben allergisch voor noten", BASIS, { soort: "allergie-melding" }],
    ["Lotte heeft een notenallergie", BASIS, { soort: "allergie-melding" }],
    ["we eten geen vlees", BASIS, { soort: "allergie-melding" }],
    ["wij eten geen pindas", BASIS, { soort: "allergie-melding" }],
    // feedback
    ["dit was te pittig", OP_RECEPT, { soort: "feedback", gevoel: "pittig", receptId: "witloof" }],
    [
      "de stoofvlees was veel te pikant",
      BASIS,
      { soort: "feedback", gevoel: "pittig", receptId: "stoof" },
    ],
    ["het was te zout", OP_RECEPT, { soort: "feedback", gevoel: "zout" }],
    ["de kinderen vonden het heerlijk", OP_RECEPT, { soort: "feedback", gevoel: "lekker" }],
    ["dat smaakte niet lekker", OP_RECEPT, { soort: "feedback", gevoel: "niet-lekker" }],
  ];

  it("bevat minstens 60 zinnen", () => expect(gevallen.length).toBeGreaterThanOrEqual(60));

  for (const [zin, ctx, verwacht] of gevallen)
    it(`"${zin}" → ${verwacht.soort}`, () => {
      expect(opdracht(zin, ctx)).toMatchObject(verwacht);
    });
});

describe("bevestigen en annuleren", () => {
  for (const zin of ["doe maar", "Ja graag!", "oké", "allez vooruit", "prima, dank je"])
    it(`"${zin}" = bevestigen`, () => {
      const h = herkenVraag(zin, BASIS);
      expect(isControle(h) && h.controle).toBe("bevestig");
    });
  for (const zin of ["nee", "laat maar", "toch niet"])
    it(`"${zin}" = annuleren`, () => {
      const h = herkenVraag(zin, BASIS);
      expect(isControle(h) && h.controle).toBe("annuleer");
    });
});

describe("vervolgvragen met het laatste onderwerp", () => {
  it('"en voor 6 personen?" bouwt verder op "zonder noten" (zelfde recept)', () => {
    const eerst = opdracht("maak dit zonder noten", OP_RECEPT)!;
    const o = volgendOnderwerp(undefined, eerst);
    const daarna = opdracht("en voor 6 personen?", { ...BASIS, onderwerp: o });
    expect(daarna).toMatchObject({
      soort: "recept-aanpassen",
      receptId: "witloof",
      personen: 6,
      zonder: ["noten"],
    });
  });

  it('"zonder ui" na "voor 6" houdt de 6 personen', () => {
    const eerst = opdracht("maak dit voor 6", OP_RECEPT)!;
    const daarna = opdracht("zonder ui", {
      ...BASIS,
      onderwerp: volgendOnderwerp(undefined, eerst),
    });
    expect(daarna).toMatchObject({ personen: 6, weglaten: ["ui"] });
  });

  it('"en morgen?" herhaalt "wat eten we vandaag" voor morgen', () => {
    const eerst = opdracht("wat eten we vandaag")!;
    const daarna = opdracht("en morgen?", {
      ...BASIS,
      onderwerp: volgendOnderwerp(undefined, eerst),
    });
    expect(daarna).toEqual({ soort: "wat-eten", datum: DI });
  });

  it('"en vrijdag dan?" na "vervang woensdag"', () => {
    const eerst = opdracht("vervang woensdag")!;
    const daarna = opdracht("en vrijdag dan?", {
      ...BASIS,
      onderwerp: volgendOnderwerp(undefined, eerst),
    });
    expect(daarna).toMatchObject({ soort: "vervang", datum: VR });
  });

  it('"en volgende week?" na "plan mijn week goedkoop" houdt goedkoop', () => {
    const eerst = opdracht("plan mijn week goedkoop")!;
    const daarna = opdracht("en volgende week?", {
      ...BASIS,
      onderwerp: volgendOnderwerp(undefined, eerst),
    });
    expect(daarna).toMatchObject({ soort: "week-maken", van: VOLGENDE_MA, goedkoop: true });
  });

  it('"plan de tweede morgen" kiest het tweede idee', () => {
    const o = volgendOnderwerp(undefined, { soort: "wat-met", ingredient: "kip" }, ["a", "b", "c"]);
    expect(opdracht("plan de tweede morgen", { ...BASIS, onderwerp: o })).toEqual({
      soort: "plan-recept",
      receptId: "b",
      datum: DI,
    });
  });

  it('"plan dat vrijdag" plant het recept op het scherm', () => {
    expect(opdracht("plan dat vrijdag", OP_RECEPT)).toEqual({
      soort: "plan-recept",
      receptId: "witloof",
      datum: VR,
    });
  });

  it('"plan stoofvlees woensdag" vindt het recept op naam', () => {
    expect(opdracht("plan stoofvlees woensdag")).toEqual({
      soort: "plan-recept",
      receptId: "stoof",
      datum: WO,
    });
  });

  it("zonder vorig onderwerp is 'en morgen?' niet genoeg", () => {
    expect(herkenVraag("en morgen?", BASIS).ok).toBe(false);
  });
});

describe("hulpjes", () => {
  it("personen: cijfers, woorden en 'met z'n vieren'", () => {
    expect(personenIn("voor 6 personen")).toBe(6);
    expect(personenIn("voor zes")).toBe(6);
    expect(personenIn("8 mensen")).toBe(8);
    expect(personenIn("met z n vieren")).toBe(4);
    expect(personenIn("voor 15 minuten")).toBeNull();
    expect(personenIn("voor een feestje")).toBeNull();
  });
  it("zonder: allergenen apart van gewone ingrediënten", () => {
    expect(zonderIn("zonder noten en ui voor 6")).toEqual({
      zonder: ["noten"],
      weglaten: ["ui"],
      vlees: false,
    });
    expect(zonderIn("glutenvrij en zonder vlees")).toMatchObject({
      zonder: ["gluten"],
      vlees: true,
    });
  });
  it("allergeenwoorden", () => {
    expect(allergeenVanWoord("hazelnoten")).toBe("noten");
    expect(allergeenVanWoord("pindakaas")).toBe("pindas");
    expect(allergeenVanWoord("koriander")).toBeNull();
  });
  it("producten splitsen", () => {
    expect(splitsProducten("kip, paprika en de rijst")).toEqual(["kip", "paprika", "rijst"]);
  });
});

describe("M9 C-10: wat kost mijn week?", () => {
  const vraag = (zin: string) => {
    const h = herkenVraag(zin, BASIS);
    return h.ok && !isControle(h) ? h.opdracht.soort : null;
  };
  it("herkent vragen naar de kost van de week", () => {
    expect(vraag("Wat kost mijn week?")).toBe("week-kost");
    expect(vraag("hoeveel kost deze week")).toBe("week-kost");
    expect(vraag("Hoeveel geef ik deze week uit?")).toBe("week-kost");
    expect(vraag("wat kost ons weekmenu")).toBe("week-kost");
    expect(vraag("hoe duur is mijn week")).toBe("week-kost");
  });
  it("verwart het niet met goedkoper maken of plannen", () => {
    expect(vraag("Maak mijn week goedkoper")).not.toBe("week-kost");
    expect(vraag("Plan volgende week goedkoop")).toBe("week-maken");
    expect(vraag("Wat eten we vandaag?")).not.toBe("week-kost");
  });
});

describe("A-Z-test 21 dec 2026: ingrediënt gaat voor 'snel'; 'iets snels' wordt begrepen", () => {
  it.each([
    ["Wat kan ik vanavond snel koken met kip?", { soort: "wat-met", ingredient: "kip" }],
    ["Wat kan ik vandaag koken met pompoen?", { soort: "wat-met", ingredient: "pompoen" }],
    ["iets snels voor vanavond", { soort: "weinig-tijd", datum: VANDAAG, minuten: 30 }],
    ["ik heb morgen 15 minuten", { soort: "weinig-tijd", minuten: 15 }],
  ])("%s", (zin, verwacht) => {
    expect(opdracht(zin)).toMatchObject(verwacht);
  });
});
