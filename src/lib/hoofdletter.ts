/**
 * Alleen de eerste letter een hoofdletter (M7). CSS `capitalize` maakt van "donderdag 10 december"
 * "Donderdag 10 December": in het Nederlands krijgen maanden en dagen geen hoofdletter.
 */
export function hoofdletter(tekst: string): string {
  if (!tekst) return tekst;
  const eerste = tekst.codePointAt(0)!;
  const lengte = eerste > 0xffff ? 2 : 1;
  return tekst.slice(0, lengte).toLocaleUpperCase("nl-BE") + tekst.slice(lengte);
}
