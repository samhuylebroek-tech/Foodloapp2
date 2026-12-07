/**
 * M7 — Eén keuze voor elk kernscherm: laden, offline (nog niets op dit toestel), fout of klaar.
 * React Query pauzeert een vraag zonder internet (fetchStatus "paused"); zonder deze keuze bleef
 * een scherm dan eindeloos laden of toonde het een lege week alsof er niets gepland was.
 */
export type LaadToestand = "laden" | "offline" | "fout" | "klaar";

export function laadToestand(q: {
  data?: unknown;
  isError: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
}): LaadToestand {
  // Wat er al is (ook de laatst bekende gegevens van dit toestel) tonen we altijd.
  if (q.data !== undefined) return "klaar";
  if (q.isError) return "fout";
  if (q.fetchStatus === "paused") return "offline";
  // Uitgeschakelde vraag (nog niet nodig): niet eindeloos laden, gewoon de lege weergave.
  return q.fetchStatus === "fetching" ? "laden" : "klaar";
}
