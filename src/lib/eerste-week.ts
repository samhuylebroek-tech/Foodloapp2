/**
 * M1 — "Je eerste week": de korte start na het maken van een account (A-039/A-040).
 *
 * Vijf schermen, elk over te slaan: wie eet mee, allergieën en dieet per persoon (met
 * toestemming), voorkeuren (tijd, budget, kookniveau, toestellen), voorraad ja/nee, en dan
 * "Maak mijn eerste week". Pure functies: wat er bewaard wordt en hoe.
 *
 * Privacy: allergieën en dieet zijn gezondheidsgegevens (AVG art. 9). Die van jezelf blijven op
 * dit toestel (kennismaking). Die van een gezinslid worden alleen op het account bewaard
 * (huishouden, voorstel 0010) als jij uitdrukkelijk toestemming geeft. Bestaan de gezinsprofielen
 * nog niet (vóór migratie 0010), dan gelden de regels van iedereen samen voor alle maaltijden,
 * op dit toestel: veilig voor iedereen, en niets op het account.
 */
import type { Dieet, Gezinsgrootte, Kennismaking } from "@/lib/kennismaking";
import type { Kookervaring } from "@/lib/planner/profiel";

export type StartPersoon = {
  /** Vaste sleutel in het formulier (niet de databank-id). */
  sleutel: string;
  naam: string;
  rol: "volwassene" | "kind";
  ik: boolean;
  dieet: Dieet | null;
  allergieen: string[];
};

export type StartKeuzes = {
  personen: StartPersoon[];
  /** Toestemming om de voorkeuren van gezinsleden op het account te bewaren. */
  toestemming: boolean;
  kooktijd: 0 | 20 | 30 | 45;
  /** Euro per week; null = geen budget. */
  budget: number | null;
  kookervaring: Kookervaring;
  voorraadBijhouden: boolean | null;
};

export const STAPPEN = ["wie", "voeding", "voorkeuren", "voorraad", "klaar"] as const;
export type Stap = (typeof STAPPEN)[number];

export const BUDGETTEN: { w: number | null; label: string }[] = [
  { w: null, label: "Geen budget" },
  { w: 50, label: "€ 50" },
  { w: 75, label: "€ 75" },
  { w: 100, label: "€ 100" },
  { w: 150, label: "€ 150" },
];

export function startKeuzes(mijnNaam: string): StartKeuzes {
  return {
    personen: [
      {
        sleutel: "ik",
        naam: mijnNaam.trim().split(" ")[0] || "Ik",
        rol: "volwassene",
        ik: true,
        dieet: null,
        allergieen: [],
      },
    ],
    toestemming: false,
    kooktijd: 30,
    budget: null,
    kookervaring: "gemiddeld",
    voorraadBijhouden: null,
  };
}

/** Strengste dieet: veganistisch > vegetarisch > pescotarisch > weinig vlees > alles. */
const VOLGORDE: Dieet[] = ["alles", "weinig-vlees", "pescotarisch", "vegetarisch", "veganistisch"];
export function strengsteDieet(dieeten: readonly (Dieet | null | undefined)[]): Dieet | undefined {
  let beste = -1;
  for (const d of dieeten) if (d) beste = Math.max(beste, VOLGORDE.indexOf(d));
  return beste >= 0 ? VOLGORDE[beste] : undefined;
}

export function gezinsgrootte(n: number): Gezinsgrootte {
  if (n <= 1) return "1";
  if (n === 2) return "2";
  if (n <= 4) return "3-4";
  return "5+";
}

export function anderen(k: StartKeuzes): StartPersoon[] {
  return k.personen.filter((p) => !p.ik && p.naam.trim());
}

export function heeftRegels(p: Pick<StartPersoon, "dieet" | "allergieen">): boolean {
  return p.allergieen.length > 0 || (!!p.dieet && p.dieet !== "alles");
}

/**
 * Wat er op dit toestel (kennismaking) komt. Met `samenvoegen` (gezinsprofielen niet
 * beschikbaar): de allergieën van iedereen en het strengste dieet, zodat elk voorstel voor
 * iedereen veilig is.
 */
export function naarKennismaking(
  k: StartKeuzes,
  opties: { samenvoegen: boolean; bestaand?: Kennismaking },
): Kennismaking {
  const ik = k.personen.find((p) => p.ik);
  const wie = opties.samenvoegen ? k.personen.filter((p) => p.ik || p.naam.trim()) : ik ? [ik] : [];
  const allergieen = [...new Set(wie.flatMap((p) => p.allergieen))];
  const dieet = strengsteDieet(wie.map((p) => p.dieet));
  const ervaring: Kennismaking["ervaring"] =
    k.kookervaring === "beginner" ? "nieuw" : k.kookervaring === "ervaren" ? "graag" : "soms";
  return {
    ...(opties.bestaand ?? { allergieen: [] }),
    allergieen,
    ...(dieet ? { dieet } : {}),
    gezin: gezinsgrootte(k.personen.filter((p) => p.ik || p.naam.trim()).length),
    kooktijd: k.kooktijd,
    ervaring,
    planwijze: "week",
  };
}

/**
 * Welke gezinsleden krijgen een profiel en welke voorkeuren worden bewaard. Zonder toestemming
 * worden geen voorkeuren van anderen bewaard (wel hun naam, zodat ze kunnen meeëten).
 */
export function gezinsPlan(k: StartKeuzes): {
  leden: { naam: string; rol: StartPersoon["rol"]; voeding: StartPersoon | null }[];
  zonderToestemming: string[];
} {
  const leden = anderen(k).map((p) => ({
    naam: p.naam.trim().slice(0, 40),
    rol: p.rol,
    voeding: k.toestemming && heeftRegels(p) ? p : null,
  }));
  const zonderToestemming = k.toestemming
    ? []
    : anderen(k)
        .filter(heeftRegels)
        .map((p) => p.naam.trim());
  return { leden, zonderToestemming };
}

/** Kan de gebruiker verder op deze stap? Alleen "voeding" vraagt iets: toestemming bij regels. */
export function stapFout(stap: Stap, k: StartKeuzes): string | null {
  if (stap === "wie" && anderen(k).length !== k.personen.filter((p) => !p.ik).length)
    return "Geef iedereen een naam, of haal de lege rij weg.";
  if (stap === "voeding" && !k.toestemming && anderen(k).some(heeftRegels))
    return "Vink de toestemming aan, of haal de allergieën en het dieet van je gezinsleden weg.";
  return null;
}
