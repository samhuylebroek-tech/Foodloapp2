import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  beslisBewaren,
  gelijkeVoeding,
  leesKopie,
  opslagStand,
  opsomming,
  standTekst,
  vergelijkToestelAccount,
  voegVoedingSamen,
  zelfdeKopie,
} from "./voeding-sync";
import { LEGE_VOEDING, type Voeding } from "@/lib/persoonlijke-voeding";

const V = (x: Partial<Voeding>): Voeding => ({ ...LEGE_VOEDING, ...x });

describe("opslagStand (A-035)", () => {
  it("account wint; zonder tabel eerlijk 'wacht op activatie'", () => {
    expect(opslagStand({ beschikbaar: true, account: V({}), toestel: null })).toBe("account");
    expect(
      opslagStand({ beschikbaar: false, account: null, toestel: V({ allergieen: ["noten"] }) }),
    ).toBe("toestel-wacht");
    expect(
      opslagStand({ beschikbaar: true, account: null, toestel: V({ allergieen: ["noten"] }) }),
    ).toBe("toestel");
    expect(opslagStand({ beschikbaar: true, account: null, toestel: V({}) })).toBe("leeg");
    expect(opslagStand({ beschikbaar: false, account: null, toestel: null })).toBe("toestel-wacht");
    expect(standTekst("account")).toBe("Op al je toestellen");
    expect(standTekst("toestel-wacht")).toBe("Alleen op dit toestel (wacht op activatie)");
  });
});

describe("vergelijkToestelAccount: nooit stil overschrijven", () => {
  it("gelijk als het toestel niets extra heeft (intolerantie telt als allergeen)", () => {
    const acc = V({ allergieen: ["noten"], intoleranties: ["lactose"] });
    expect(vergelijkToestelAccount({ allergieen: ["noten", "melk"] }, acc)).toEqual({
      soort: "gelijk",
    });
    expect(vergelijkToestelAccount({ allergieen: [] }, acc)).toEqual({ soort: "gelijk" });
  });
  it("toestel heeft een allergie meer", () => {
    expect(
      vergelijkToestelAccount({ allergieen: ["sesam", "noten"] }, V({ allergieen: ["noten"] })),
    ).toEqual({
      soort: "toestel-heeft-meer",
      allergieen: ["sesam"],
      dieet: null,
    });
  });
  it("ander dieet ('alles' telt niet)", () => {
    expect(vergelijkToestelAccount({ allergieen: [], dieet: "vegetarisch" }, V({}))).toEqual({
      soort: "ander-dieet",
      dieet: "vegetarisch",
    });
    expect(vergelijkToestelAccount({ allergieen: [], dieet: "alles" }, V({}))).toEqual({
      soort: "gelijk",
    });
  });
  it("onbekende codes van het toestel tellen niet", () => {
    expect(vergelijkToestelAccount({ allergieen: ["kryptoniet"] }, V({}))).toEqual({
      soort: "gelijk",
    });
  });
});

describe("voegVoedingSamen: unie (veiligste keuze)", () => {
  it("niets gaat verloren, dieet van de voorrang, termen zonder dubbels", () => {
    const s = voegVoedingSamen(
      V({ allergieen: ["noten"], dieet: "vegetarisch", uitsluitingen: ["Bloemkool"] }),
      V({
        allergieen: ["sesam", "noten"],
        intoleranties: ["lactose"],
        dieet: "veganistisch",
        uitsluitingen: ["bloemkool", "lever"],
      }),
    );
    expect(s.allergieen.sort()).toEqual(["noten", "sesam"]);
    expect(s.intoleranties).toEqual(["lactose"]);
    expect(s.dieet).toBe("vegetarisch");
    expect(s.uitsluitingen).toEqual(["Bloemkool", "lever"]);
  });
  it("max. 20 termen", () => {
    const veel = Array.from({ length: 15 }, (_, i) => `a${i}`);
    const meer = Array.from({ length: 15 }, (_, i) => `b${i}`);
    expect(
      voegVoedingSamen(V({ uitsluitingen: veel }), V({ uitsluitingen: meer })).uitsluitingen,
    ).toHaveLength(20);
  });
});

describe("beslisBewaren: gelijktijdige wijziging op twee toestellen", () => {
  const T1 = "2026-12-02T10:00:00.000Z";
  const T2 = "2026-12-02T10:05:00.000Z";
  it("zelfde versie → jouw versie (ook een allergie weghalen kan)", () => {
    const b = beslisBewaren({
      verwacht: T1,
      huidig: { ...V({ allergieen: ["noten", "sesam"] }), bijgewerkt_op: T1 },
      mijn: V({ allergieen: ["noten"] }),
    });
    expect(b).toEqual({ soort: "door", voeding: V({ allergieen: ["noten"] }) });
  });
  it("eerste keer, nog niets op het account → door", () => {
    expect(
      beslisBewaren({ verwacht: null, huidig: null, mijn: V({ allergieen: ["vis"] }) }).soort,
    ).toBe("door");
  });
  it("andere versie → samengevoegd, met wat er van het andere toestel bij kwam", () => {
    const b = beslisBewaren({
      verwacht: T1,
      huidig: {
        ...V({ allergieen: ["noten", "sesam"], dieet: "veganistisch" }),
        bijgewerkt_op: T2,
      },
      mijn: V({ allergieen: ["noten", "vis"], dieet: "vegetarisch" }),
    });
    expect(b.soort).toBe("samengevoegd");
    if (b.soort !== "samengevoegd") return;
    expect(b.voeding.allergieen.sort()).toEqual(["noten", "sesam", "vis"]);
    expect(b.voeding.dieet).toBe("vegetarisch");
    expect(b.vanAnder).toEqual(["Sesam"]);
    expect(b.dieetVanAnder).toBe("veganistisch");
  });
  it("andere versie maar zelfde inhoud → gewoon door", () => {
    const b = beslisBewaren({
      verwacht: T1,
      huidig: { ...V({ allergieen: ["noten"] }), bijgewerkt_op: T2 },
      mijn: V({ allergieen: ["noten"] }),
    });
    expect(b.soort).toBe("door");
  });
  it("andere versie, ander alleen weggehaald → door (niets om toe te voegen)", () => {
    const b = beslisBewaren({
      verwacht: T1,
      huidig: { ...V({ allergieen: [] }), bijgewerkt_op: T2 },
      mijn: V({ allergieen: ["noten"] }),
    });
    expect(b).toEqual({ soort: "door", voeding: V({ allergieen: ["noten"] }) });
  });
  it("toestemming intussen ingetrokken → nooit stil opnieuw aanmaken", () => {
    expect(
      beslisBewaren({ verwacht: T1, huidig: null, mijn: V({ allergieen: ["noten"] }) }),
    ).toEqual({
      soort: "ingetrokken",
    });
  });
  it("intolerantie en liever-niet van het andere toestel worden genoemd", () => {
    const b = beslisBewaren({
      verwacht: T1,
      huidig: { ...V({ intoleranties: ["lactose"], uitsluitingen: ["lever"] }), bijgewerkt_op: T2 },
      mijn: V({}),
    });
    expect(b.soort === "samengevoegd" && b.vanAnder).toEqual([
      "Lactose (intolerantie)",
      "liever geen lever",
    ]);
  });
});

describe("hulpjes", () => {
  it("gelijkeVoeding negeert volgorde en hoofdletters van termen", () => {
    expect(
      gelijkeVoeding(
        V({ allergieen: ["a", "b"], uitsluitingen: ["Lever"] }),
        V({ allergieen: ["b", "a"], uitsluitingen: ["lever"] }),
      ),
    ).toBe(true);
    expect(gelijkeVoeding(V({ dieet: "vegetarisch" }), V({}))).toBe(false);
  });
  it("opsomming in gewone taal", () => {
    expect(opsomming([])).toBe("");
    expect(opsomming(["Noten"])).toBe("Noten");
    expect(opsomming(["Noten", "Sesam", "Vis"])).toBe("Noten, Sesam en Vis");
  });
  it("leesKopie: alleen geldige codes, kapotte tekst = niets", () => {
    expect(
      leesKopie(
        JSON.stringify({ allergieen: ["noten", "xx"], dieet: "vegetarisch", bijgewerkt_op: "t" }),
      ),
    ).toEqual({
      allergieen: ["noten"],
      dieet: "vegetarisch",
      bijgewerkt_op: "t",
    });
    expect(leesKopie("{kapot")).toBeNull();
    expect(leesKopie(null)).toBeNull();
  });
  it("zelfdeKopie", () => {
    expect(zelfdeKopie(null, null)).toBe(true);
    expect(zelfdeKopie(null, { allergieen: [] })).toBe(false);
    expect(zelfdeKopie({ allergieen: ["a", "b"] }, { allergieen: ["b", "a"] })).toBe(true);
    expect(zelfdeKopie({ allergieen: ["a"], dieet: "vegetarisch" }, { allergieen: ["a"] })).toBe(
      false,
    );
  });
});

describe("kennismaking: offline kopie van je account (A-035)", () => {
  const opslag = new Map<string, string>();
  beforeEach(() => {
    opslag.clear();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => opslag.get(k) ?? null,
        setItem: (k: string, v: string) => void opslag.set(k, v),
        removeItem: (k: string) => void opslag.delete(k),
        key: (i: number) => [...opslag.keys()][i] ?? null,
        get length() {
          return opslag.size;
        },
      },
    });
    vi.resetModules();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("account-allergie geldt, blijft na herstart zonder internet, verdwijnt bij afmelden", async () => {
    const k = await import("@/lib/kennismaking");
    let meldingen = 0;
    k.abonneerVoeding(() => meldingen++);
    k.zetAccountVoeding("u1", { allergieen: ["noten"] }, { bijgewerkt_op: "t1" });
    expect(k.leesKennismaking("u1").allergieen).toEqual(["noten"]);
    expect(meldingen).toBe(1);
    // Zelfde inhoud opnieuw (refetch): geen nieuwe tekenronde.
    k.zetAccountVoeding("u1", { allergieen: ["noten"] });
    expect(meldingen).toBe(1);

    // "Herstart": nieuw geheugen, alleen de kopie op het toestel.
    vi.resetModules();
    const k2 = await import("@/lib/kennismaking");
    expect(k2.leesKennismaking("u1").allergieen).toEqual(["noten"]);
    expect(k2.heeftAccountKopie("u1")).toBe(true);
    // Toestel en account samen (unie).
    k2.bewaarKennismaking("u1", { allergieen: ["sesam"] });
    expect(k2.leesKennismaking("u1").allergieen.sort()).toEqual(["noten", "sesam"]);

    k2.wisAlleKennismakingen();
    expect(k2.leesKennismaking("u1").allergieen).toEqual([]);
    expect(opslag.size).toBe(0);
  });

  it("toestemming ingetrokken (geen rij meer) → kopie weg", async () => {
    const k = await import("@/lib/kennismaking");
    k.zetAccountVoeding("u1", { allergieen: ["vis"] });
    k.zetAccountVoeding("u1", null);
    expect(k.leesKennismaking("u1").allergieen).toEqual([]);
    expect(k.heeftAccountKopie("u1")).toBe(false);
  });

  it("melding 'van elders' alleen als er al iets bekend was en het niet van hier kwam", async () => {
    const k = await import("@/lib/kennismaking");
    k.zetAccountVoeding("u1", { allergieen: ["vis"] });
    expect(k.laatsteWijzigingEigen()).toBe(true); // eerste keer laden
    k.zetAccountVoeding("u1", { allergieen: ["vis", "noten"] });
    expect(k.laatsteWijzigingEigen()).toBe(false); // ander toestel
    // Account was leeg (bekend) en een ander toestel zet er iets op: wel melden.
    k.zetAccountVoeding("u2", null);
    k.zetAccountVoeding("u2", { allergieen: ["sesam"] });
    expect(k.laatsteWijzigingEigen()).toBe(false);
    k.markeerEigenWijziging();
    k.zetAccountVoeding("u1", { allergieen: ["vis"] });
    expect(k.laatsteWijzigingEigen()).toBe(true);
  });
});
