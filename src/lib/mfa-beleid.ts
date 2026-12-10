/**
 * BUG-095: 2FA op de server. Staat UIT tot de eigenaar het herstelplan (2FA-HERSTELPLAN.md) heeft
 * goedgekeurd en twee factoren heeft ingesteld. Aanzetten = deze waarde op `true` en daarna
 * `mfa_required` voor de eigenaar aanzetten in Beheer → Team.
 *
 * Apart bestand zonder imports (fase 8), zodat ook de E2E-test (directe-api.spec.ts) deze
 * schakelaar kan lezen en de juiste verwachting toetst, zonder test.fail of test.skip.
 * Waarom niet zelf aanzetten: een autorisatiewijziging vraagt het uitdrukkelijke akkoord van de
 * eigenaar (CLAUDE.md), en zonder ingestelde factoren zou de eigenaar zich kunnen buitensluiten.
 */
export const MFA_AFDWINGEN = false;

/**
 * M9 C-09: de schakelaar zoals de server hem gebruikt. Standaard = `MFA_AFDWINGEN` (uit, zoals nu).
 * De omgevingsvariabele `FOODLO_MFA_AFDWINGEN=aan` kan het alleen STRENGER maken (aanzetten op
 * staging zonder codewijziging), nooit losser: staat de constante aan, dan blijft het aan.
 * Noodroute als de eigenaar zich buitensluit: variabele weghalen of `mfa_required` uitzetten in
 * de databank (zie 2FA-HERSTELPLAN.md); de constante blijft `false` tot de eigenaar akkoord geeft.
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
