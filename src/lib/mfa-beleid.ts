/**
 * BUG-095: 2FA op de server. AAN sinds 21 december 2026: de eigenaar gaf uitdrukkelijk akkoord
 * ("tweestapsverificatie verplicht: direct", M11).
 *
 * De regel (mfaOntbreekt in admin.functions.ts): alleen een beheerder met `mfa_required = true`
 * moet een sessie met tweede stap (aal2) hebben. Wie die plicht (nog) niet heeft, werkt zoals
 * voordien. Zo wordt niemand buitengesloten vóór hij zijn factor heeft ingesteld: de eigenaar
 * stelt eerst de authenticator in (Beheer → Beveiliging) en zet daarna `mfa_required` aan in
 * Beheer → Team (stappen: 2FA-STAPPENPLAN-EIGENAAR.md). Gewone gebruikers: geen verplichting
 * (toegankelijkheid).
 *
 * Apart bestand zonder imports (fase 8), zodat ook de E2E-test (directe-api.spec.ts) deze
 * schakelaar kan lezen en de juiste verwachting toetst, zonder test.fail of test.skip.
 * Een autorisatiewijziging vraagt het uitdrukkelijke akkoord van de eigenaar (CLAUDE.md): gegeven
 * op 21 december 2026 (DECISIONS_LOG.md).
 */
export const MFA_AFDWINGEN = true;

/**
 * M9 C-09: de schakelaar zoals de server hem gebruikt. Standaard = `MFA_AFDWINGEN` (aan sinds M11).
 * De omgevingsvariabele `FOODLO_MFA_AFDWINGEN=aan` kan het alleen STRENGER maken (aanzetten op
 * staging zonder codewijziging), nooit losser: staat de constante aan, dan blijft het aan.
 * Noodroute als de eigenaar zich buitensluit: variabele weghalen of `mfa_required` uitzetten in
 * de databank (zie 2FA-HERSTELPLAN.md). Met de constante aan kan de variabele niets meer losser
 * maken; de noodroute is dan alleen `mfa_required = false` voor die ene beheerder.
 */
export function mfaAfdwingen(
  env: Record<string, string | undefined> | undefined = leesEnv(),
): boolean {
  return MFA_AFDWINGEN || env?.["FOODLO_MFA_AFDWINGEN"] === "aan";
}

function leesEnv(): Record<string, string | undefined> | undefined {
  try {
    return typeof process !== "undefined" ? process.env : undefined;
  } catch {
    return undefined;
  }
}
