/**
 * Zoekparameters van het User Intelligence-beheer (M7: los van de component, zodat validateSearch
 * in de routes alleen dit kleine bestand nodig heeft en niet het hele beheeronderdeel).
 */
import { z } from "zod";

export const zoekSchema = z.object({
  bereik: z.enum(["vandaag", "gisteren", "zeven", "dertig", "negentig", "eigen"]).catch("dertig"),
  van: z.string().optional(),
  tot: z.string().optional(),
  zoek: z.string().catch(""),
  user: z.string().optional(),
  groep: z.string().optional(),
  status: z
    .enum(["alles", "nieuw", "actief", "terugkerend", "weinig", "inactief", "nooit"])
    .catch("alles"),
  device: z.string().catch(""),
  platform: z.string().catch(""),
  browser: z.string().catch(""),
  versie: z.string().catch(""),
  feature: z.string().catch(""),
  event: z.string().catch(""),
  sessie: z.string().optional(),
  provider: z.string().catch(""),
  model: z.string().catch(""),
  resultaat: z.enum(["alles", "gelukt", "mislukt"]).catch("alles"),
  sorteer: z.string().catch(""),
  richting: z.enum(["op", "af"]).catch("af"),
  pagina: z.number().catch(1),
});

export type Zoek = z.infer<typeof zoekSchema>;

export function naarFilters(s: Partial<Zoek>) {
  const f: Record<string, unknown> = {
    bereik: s.bereik ?? "dertig",
    zoek: s.zoek ?? "",
    userIds: s.user ? [s.user] : [],
    status: s.status ?? "alles",
    device: s.device ?? "",
    platform: s.platform ?? "",
    browser: s.browser ?? "",
    appVersion: s.versie ?? "",
    feature: s.feature ?? "",
    event: s.event ?? "",
    provider: s.provider ?? "",
    model: s.model ?? "",
    resultaat: s.resultaat ?? "alles",
    sorteer: s.sorteer ?? "",
    richting: s.richting ?? "af",
    pagina: s.pagina ?? 1,
    perPagina: 50,
  };
  if (s.van) f["van"] = s.van;
  if (s.tot) f["tot"] = s.tot;
  if (s.groep) f["groupId"] = s.groep;
  if (s.sessie) f["sessionId"] = s.sessie;
  // Elke beheerfunctie heeft een eigen invoertype; de server valideert de filters zelf.
  return f as never;
}
