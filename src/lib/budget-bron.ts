/**
 * M9-D (D-12) — Weekbudget: één bron, nooit stil overschrijven.
 *
 * Het weekbudget staat op je account (`planprofiel.weekbudget`, voorstel 0013) en als kopie op
 * dit toestel (voor offline en zolang de tabel niet bestaat). Vroeger won het account altijd:
 * een bedrag dat je offline op dit toestel wijzigde, verdween dan stil.
 *
 * Nu een driewegvergelijking met `basis` = het accountbedrag dat dit toestel het laatst zag:
 * - toestel = basis → het account veranderde elders → account wint (toestel bijwerken);
 * - account = basis → alleen dit toestel veranderde (bv. offline) → naar het account sturen;
 * - beide veranderd en verschillend → jij kiest (zoals bij allergieën in M2);
 * - account leeg en nooit gesynchroniseerd → eenmalig overzetten naar het account.
 */
export type BudgetActie = "geen" | "naarToestel" | "naarAccount" | "keuze";

export type BudgetBesluit = {
  /** Het bedrag dat de app nu toont en gebruikt. */
  budget: number | null;
  actie: BudgetActie;
  /** Alleen bij "keuze": de twee bedragen. */
  verschil?: { account: number | null; toestel: number | null };
};

const gelijk = (a: number | null, b: number | null) =>
  a === b || (a !== null && b !== null && Math.abs(a - b) < 0.005);

export function beslisWeekbudget(s: {
  opslag: "account" | "toestel";
  account: number | null;
  toestel: number | null;
  /** Het accountbedrag dat dit toestel het laatst zag; `undefined` = nog nooit. */
  basis: number | null | undefined;
}): BudgetBesluit {
  if (s.opslag === "toestel") return { budget: s.toestel, actie: "geen" };
  const { account, toestel, basis } = s;
  if (gelijk(account, toestel))
    return {
      budget: account,
      actie: gelijk(basis ?? null, account) && basis !== undefined ? "geen" : "naarToestel",
    };
  // Nog nooit gesynchroniseerd: een leeg account neemt het toestelbedrag over (niets gaat
  // verloren); een gevuld account met een leeg toestel: account wint.
  if (basis === undefined) {
    if (account === null) return { budget: toestel, actie: "naarAccount" };
    if (toestel === null) return { budget: account, actie: "naarToestel" };
    return { budget: account, actie: "keuze", verschil: { account, toestel } };
  }
  if (gelijk(toestel, basis)) return { budget: account, actie: "naarToestel" };
  if (gelijk(account, basis)) return { budget: toestel, actie: "naarAccount" };
  return { budget: account, actie: "keuze", verschil: { account, toestel } };
}

// ---------- basis per toestel ----------
const basisSleutel = (userId: string) => `foodlo:weekbudget-basis:${userId}`;

/** `undefined` = nog nooit gesynchroniseerd; `null` = account had geen budget. */
export function leesBudgetBasis(userId: string | null | undefined): number | null | undefined {
  if (!userId) return undefined;
  try {
    const w = window.localStorage.getItem(basisSleutel(userId));
    if (w === null) return undefined;
    if (w === "") return null;
    const n = Number(w);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return undefined;
  }
}

export function zetBudgetBasis(userId: string, bedrag: number | null) {
  try {
    window.localStorage.setItem(basisSleutel(userId), bedrag === null ? "" : String(bedrag));
  } catch {
    // opslag geblokkeerd
  }
}

/** Budget per dag, maaltijd en persoon (afgerond op cent). Null als het niet zinvol te delen valt. */
export function budgetVerdeling(
  weekbudget: number | null,
  opties: { maaltijden: number; personen: number },
): { perDag: number | null; perMaaltijd: number | null; perPersoon: number | null } {
  if (!weekbudget || weekbudget <= 0) return { perDag: null, perMaaltijd: null, perPersoon: null };
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    perDag: r(weekbudget / 7),
    perMaaltijd: opties.maaltijden > 0 ? r(weekbudget / opties.maaltijden) : null,
    perPersoon: opties.personen > 0 ? r(weekbudget / opties.personen) : null,
  };
}
