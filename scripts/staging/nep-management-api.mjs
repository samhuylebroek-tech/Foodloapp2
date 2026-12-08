/**
 * M7 — Nep-Management API voor de tests van staging-migratie.mjs (alleen lokaal, 127.0.0.1).
 * Bootst de twee gebruikte routes van https://api.supabase.com na en voert de SQL uit op PGlite:
 *   GET  /v1/projects/{ref}                 → { id, name, status }
 *   POST /v1/projects/{ref}/database/query  → rijen van de laatste instructie (JSON-array)
 * Vraagt een Bearer-token zoals de echte API; het logboek bewaart nooit de kop of het token.
 */
import { createServer } from "node:http";

/**
 * @param {{ db: { exec: (sql: string) => Promise<{ rows: unknown[] }[]> },
 *           projecten: Record<string, string>, token: string,
 *           naQuery?: (sql: string) => Promise<void>, voorbewerk?: (sql: string) => string }} opties
 *   naQuery: alleen voor tests (bv. een .down nabootsen die iets laat staan).
 *   voorbewerk: wat Supabase wel kent en PGlite niet (bv. CREATE EXTENSION pg_cron/pg_net) weglaten.
 */
export async function startNepApi({ db, projecten, token, naQuery, voorbewerk }) {
  /** @type {{ methode: string, pad: string, sqlBegin?: string }[]} */
  const logboek = [];
  const stuur = (res, status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    let tekst = "";
    for await (const deel of req) tekst += deel;
    const regel = { methode: req.method ?? "", pad: url.pathname };
    logboek.push(regel);
    if (req.headers["authorization"] !== `Bearer ${token}`)
      return stuur(res, 401, { message: "Unauthorized" });
    const m = /^\/v1\/projects\/([a-z]{20})(\/database\/query)?$/.exec(url.pathname);
    if (!m || !(m[1] in projecten)) return stuur(res, 404, { message: "Project not found" });
    if (!m[2] && req.method === "GET")
      return stuur(res, 200, { id: m[1], name: projecten[m[1]], status: "ACTIVE_HEALTHY" });
    if (m[2] && req.method === "POST") {
      let q = "";
      try {
        q = String(JSON.parse(tekst).query ?? "");
      } catch {
        return stuur(res, 400, { message: "Invalid JSON" });
      }
      regel.sqlBegin = q.trim().slice(0, 60);
      try {
        const uit = await db.exec(voorbewerk ? voorbewerk(q) : q);
        if (naQuery) await naQuery(q);
        const laatste = uit.at(-1);
        return stuur(res, 201, laatste?.rows ?? []);
      } catch (e) {
        // Zoals de echte API: 400 met de foutmelding van PostgreSQL.
        return stuur(res, 400, { message: String(e?.message ?? e) });
      }
    }
    return stuur(res, 405, { message: "Method not allowed" });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const adres = server.address();
  const poort = typeof adres === "object" && adres ? adres.port : 0;
  return {
    url: `http://127.0.0.1:${poort}`,
    logboek,
    stop: () => new Promise((ok) => server.close(() => ok(undefined))),
  };
}
