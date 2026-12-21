/**
 * Datum (en eventueel uur) in het Belgisch-Nederlands, of "—" als er geen geldige datum is.
 * A-Z-test 21 dec 2026: beheerschermen toonden "Invalid Date" bij een ontbrekende datum.
 */
export function datumNl(waarde: string | number | Date | null | undefined, metUur = false): string {
  if (waarde === null || waarde === undefined || waarde === "") return "—";
  const d = waarde instanceof Date ? waarde : new Date(waarde);
  if (Number.isNaN(d.getTime())) return "—";
  return metUur ? d.toLocaleString("nl-BE") : d.toLocaleDateString("nl-BE");
}
