// M9 C-03: ongebruikte code wordt NIET verwijderd (eigenaar beslist), maar mag ook geen kosten of
// gedrag veroorzaken. Deze test bewaakt dat:
// 1. `NieuweSuggesties` en `InstallatieTip` nergens geïmporteerd worden (onbereikbaar);
// 2. de betaalde AI-serverfuncties die `NieuweSuggesties` zou aanroepen (suggesties zoeken,
//    recept uit tekst, AI-foto) server-side achter de bestaande AI-rem `metCredits` zitten,
//    zodat ook per ongeluk hergebruik nooit ongemeten kost kan maken (BUG-014);
// 3. `haalWeer()` (rechtstreeks Open-Meteo) nergens buiten `weer.ts` gebruikt wordt.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

function bestanden(map: string): string[] {
  return readdirSync(map).flatMap((naam) => {
    const pad = join(map, naam);
    if (statSync(pad).isDirectory()) return bestanden(pad);
    return /\.(ts|tsx)$/.test(naam) && !/\.test\.tsx?$/.test(naam) ? [pad] : [];
  });
}

const alle = bestanden(SRC).map((pad) => ({ pad, tekst: readFileSync(pad, "utf8") }));

function gebruikers(patroon: RegExp, behalve: string) {
  return alle.filter((b) => !b.pad.endsWith(behalve) && patroon.test(b.tekst)).map((b) => b.pad);
}

describe("ongebruikte code blijft onbereikbaar en kostenvrij", () => {
  it("NieuweSuggesties wordt nergens geïmporteerd", () => {
    expect(gebruikers(/components\/NieuweSuggesties/, "NieuweSuggesties.tsx")).toEqual([]);
  });

  it("InstallatieTip wordt nergens geïmporteerd", () => {
    expect(gebruikers(/components\/InstallatieTip/, "InstallatieTip.tsx")).toEqual([]);
  });

  it("haalWeer() (rechtstreeks Open-Meteo) wordt buiten weer.ts niet geïmporteerd", () => {
    const aanroepers = alle.filter(
      (b) =>
        !b.pad.endsWith(join("lib", "weer.ts")) && /import[^;]*\bhaalWeer\b[^;]*from/.test(b.tekst),
    );
    expect(aanroepers.map((b) => b.pad)).toEqual([]);
  });

  it("de AI-functies die NieuweSuggesties zou gebruiken lopen langs de AI-rem (metCredits)", () => {
    const ai = readFileSync(join(SRC, "lib", "ai.functions.ts"), "utf8");
    for (const naam of ["ontdekSuggesties", "importRecipeFromText", "gerechtFoto"]) {
      const start = ai.indexOf(`export const ${naam} = createServerFn`);
      expect(start, naam).toBeGreaterThan(-1);
      const volgende = ai.indexOf("export const ", start + 10);
      const blok = ai.slice(start, volgende === -1 ? undefined : volgende);
      expect(blok, `${naam} vraagt aanmelding`).toContain("requireSupabaseAuth");
      expect(blok, `${naam} gebruikt de AI-rem`).toContain("metCredits(");
    }
  });
});
