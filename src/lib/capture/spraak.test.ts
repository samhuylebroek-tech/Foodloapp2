import { describe, expect, it } from "vitest";
import {
  dicteerNaarTekst,
  herkenKookCommando,
  herkennerKlasse,
  spraakBeschikbaar,
  voegDictaatToe,
} from "@/lib/capture/spraak";
import { leesReceptTekst } from "@/lib/recept-tekst";

describe("spraak beschikbaar", () => {
  it("SpeechRecognition of webkitSpeechRecognition, anders niet", () => {
    class Nep {}
    expect(spraakBeschikbaar({ SpeechRecognition: Nep })).toBe(true);
    expect(spraakBeschikbaar({ webkitSpeechRecognition: Nep })).toBe(true);
    expect(spraakBeschikbaar({})).toBe(false);
    expect(herkennerKlasse(undefined)).toBeNull();
  });
});

describe("dicteren", () => {
  it("'nieuwe regel' wordt een regel, 'punt' en 'komma' leestekens", () => {
    expect(dicteerNaarTekst("tomatensoep nieuwe regel drie tomaten nieuwe regel twee uien")).toBe(
      "Tomatensoep\n3 tomaten\n2 uien",
    );
    expect(dicteerNaarTekst("snij de ui komma bak ze glazig punt")).toBe(
      "Snij de ui, bak ze glazig.",
    );
  });

  it("'een' vooraan blijft tekst (lidwoord), getallen midden in een zin blijven staan", () => {
    expect(dicteerNaarTekst("een snuifje zout")).toBe("Een snuifje zout");
    expect(dicteerNaarTekst("bak het drie minuten")).toBe("Bak het drie minuten");
  });

  it("voegt toe achter bestaande tekst op een nieuwe regel", () => {
    expect(voegDictaatToe("Pannenkoeken\n", "twee eieren")).toBe("Pannenkoeken\n2 eieren");
    expect(voegDictaatToe("", "  ")).toBe("");
  });

  it("gedicteerde tekst gaat door dezelfde parser als plakken", () => {
    const tekst = dicteerNaarTekst(
      "pannenkoeken nieuwe regel ingrediënten nieuwe regel 250 g bloem nieuwe regel twee eieren nieuwe regel 500 ml melk nieuwe regel bereiding nieuwe regel meng alles tot een glad beslag punt nieuwe regel bak de pannenkoeken in boter punt",
    );
    const { recept } = leesReceptTekst(tekst);
    expect(recept.title).toBe("Pannenkoeken");
    expect(recept.ingredients).toHaveLength(3);
    expect(recept.instructions).toHaveLength(2);
  });
});

describe("kookstand-commando's", () => {
  it.each([
    ["volgende", "volgende"],
    ["Volgende stap.", "volgende"],
    ["oké foodlo verder", "volgende"],
    ["vorige", "vorige"],
    ["ga terug", "vorige"],
    ["herhaal", "herhaal"],
    ["lees voor", "herhaal"],
    ["stop met luisteren", "stop"],
  ])("'%s' → %s", (zin, soort) => {
    expect(herkenKookCommando(zin)?.soort).toBe(soort);
  });

  it.each([
    ["timer 10 minuten", 600],
    ["zet een timer van vijf minuten", 300],
    ["timer op 30 seconden", 30],
    ["een kwartier", 900],
    ["timer half uur", 1800],
    ["tien minuten timer", 600],
    ["timer 1 uur", 3600],
  ])("'%s' → timer %i s", (zin, seconden) => {
    expect(herkenKookCommando(zin)).toEqual({ soort: "timer", seconden });
  });

  it("gewone gesprekken en vreemde tijden doen niets", () => {
    expect(herkenKookCommando("de volgende keer maken we meer saus voor iedereen")).toBeNull();
    expect(herkenKookCommando("timer 0 minuten")).toBeNull();
    expect(herkenKookCommando("timer 9 uur")).toBeNull();
    expect(herkenKookCommando("")).toBeNull();
  });
});
