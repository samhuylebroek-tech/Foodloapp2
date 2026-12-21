// Nep-Supabase voor end-to-end-tests. Draait enkel lokaal (127.0.0.1).
// Bevat een testgebruiker, een kleine database in het geheugen en
// stuurknoppen (/__*) waarmee tests storingen kunnen nabootsen.
// Raakt nooit een echte (productie)database.
import http from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { maakDb, rest } from "./nep-db.mjs";
import { demoNu, demoSeed, PARTNER_USERS, zetDemoNu } from "./demo-data.mjs";

const FOTO_MAP = path.join(path.dirname(fileURLToPath(import.meta.url)), "demo-fotos");
const FIXTURE_MAP = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "import");

/** DEMO=1: rijke voorbeelddata + login met demo@foodlo.be / demo1234 (lokale preview). */
const DEMO = process.env.DEMO === "1";

const PORT = Number(process.env.FAKE_SUPABASE_PORT ?? 54399);

export const TEST_USER = {
  id: "11111111-1111-4111-8111-111111111111",
  aud: "authenticated",
  role: "authenticated",
  email: "marie@example.com",
  app_metadata: { provider: "email" },
  user_metadata: { display_name: "Marie Test", voornaam: "Marie", achternaam: "Test" },
  created_at: "2026-01-01T00:00:00Z",
};
// Geldige base64url-lengte (veelvoud van 4), anders weigert getClaims() het token op de server.
export const TEST_TOKEN_PREFIX = "nep-tokn";

function seed() {
  return {
    profiles: [
      {
        id: TEST_USER.id,
        display_name: "Marie Test",
        handle: "marie",
        taal: "nl",
        thema: "sage",
        onboarding_klaar: true,
        welkom_mail_verstuurd: true,
        created_at: "2026-01-01T00:00:00Z",
      },
    ],
    user_credits: [
      {
        user_id: TEST_USER.id,
        balance: 50,
        gratis_totaal: 50,
        gebruikt_totaal: 0,
        gekocht_totaal: 0,
      },
    ],
    notification_preferences: [
      { user_id: TEST_USER.id, onboarding_gezien: true, tijdzone: "Europe/Brussels" },
    ],
  };
}

// Eigenaar van het platform (zelfde vaste ID als src/lib/eigenaar.ts). Alleen in de demo
// (DEMO=1) krijgt dit account een eigenaarsrol in de NEP-databank, zodat de eigenaar het Business
// Control Center in testmodus kan uitproberen. Verandert niets aan productie of echte rechten.
const DEMO_EIGENAAR = "e11454f4-8b82-4b7a-81a4-4c161b3b222d";
/** Alleen in de demo voor de eigenaar (niet in E2E: die zetten hun eigen beheerrechten). */
const demoBeheer = () => ({
  admin_users: [
    {
      user_id: DEMO_EIGENAAR,
      role: "super_admin",
      active: true,
      can_view_private_content: false,
      note: "Demo-eigenaar (nep-databank)",
      read_only: false,
      mfa_required: false,
    },
  ],
  profiel: { id: DEMO_EIGENAAR, display_name: "Eigenaar (demo)", onboarding_klaar: true },
});

const metDemo = (aan) => {
  if (!aan) return seed();
  const { extraProfielen, ...demo } = demoSeed();
  const basis = seed();
  const beheer = DEMO ? demoBeheer() : null;
  return {
    ...basis,
    ...demo,
    ...(beheer ? { admin_users: beheer.admin_users } : {}),
    profiles: [...basis.profiles, ...extraProfielen, ...(beheer ? [beheer.profiel] : [])],
  };
};
const db = maakDb(metDemo(DEMO));
/** Fase 8: ook na /__reset?demo=1 (E2E) werkt de demo-aanmelding, zodat tests echt aanmelden. */
let demoAan = DEMO;
const log = [];
/** Storingen per pad: { pad: { soort: "fout"|"traag"|"netwerk", keer, ms, status } } */
const storingen = new Map();

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS,HEAD",
  "access-control-expose-headers": "*",
};

function stuur(res, status, body, extra = {}) {
  res.writeHead(status, { "content-type": "application/json", ...cors, ...extra });
  res.end(body === null || body === undefined ? "" : JSON.stringify(body));
}

function b64url(o) {
  return Buffer.from(JSON.stringify(o)).toString("base64url");
}
/** HS256-vormige JWT: supabase-js kan die niet lokaal verifiëren en vraagt /auth/v1/user. */
export function maakToken(sub = TEST_USER.id, opties = {}) {
  const kop = b64url({ alg: "HS256", typ: "JWT" });
  const nu = Math.floor(Date.now() / 1000);
  const inhoud = b64url({
    sub,
    aud: "authenticated",
    role: "authenticated",
    email: TEST_USER.email,
    // `vervalt` (seconden vanaf nu) en `aal` zijn instelbaar voor beveiligingstests.
    exp: nu + (opties.vervalt ?? 3600 * 24),
    iat: nu,
    aal: opties.aal ?? "aal1",
    // Fase 8: elke aanmelding krijgt een eigen sessie (afmelden op andere toestellen).
    session_id: opties.sessie ?? "nep-sessie",
  });
  return `${kop}.${inhoud}.${TEST_TOKEN_PREFIX}`;
}
const geldigToken = (auth) =>
  (auth ?? "").startsWith("Bearer ") && auth.endsWith(`.${TEST_TOKEN_PREFIX}`);
/**
 * M9-G scenario 8 — vereenvoudigde nabootsing van de leesregels (RLS) voor persoonlijke tabellen,
 * alleen actief na /__privacy?aan=1. Strenger dan productie: delen via has_share() wordt NIET
 * nagebootst; je ziet je eigen rijen, rijen van een gezin waarvan je lid bent en openbare,
 * goedgekeurde makerrecepten. De echte regels zijn getest met PGlite (tests/rls/acceptatie-08.mjs).
 * Zo bewijst de E2E dat de app voor gebruiker B niets van A toont, ook niet via servercode met
 * de (nep-)beheersleutel (die gaat hier niet door de filter, net als in het echt).
 */
let privacyStreng = false;
const PERSOONLIJK = new Set([
  "meal_plan",
  "shopping_items",
  "shopping_lists",
  "pantry_items",
  "restjes",
  "budget_weken",
  "prijs_waarnemingen",
  "favorites",
  "recipe_ratings",
  "loyalty_cards",
  "app_meldingen",
  "daily_user_stats",
  "abonnementen",
  "entitlements",
  "huishouden_leden",
  "group_members",
]);
function lidVanGroep(sub, groupId) {
  if (!groupId) return false;
  return (
    db.t("group_members").some((m) => m.group_id === groupId && m.user_id === sub) ||
    db.t("groups").some((g) => g.id === groupId && g.owner_id === sub)
  );
}
function receptZichtbaar(rij, sub) {
  if (rij.user_id === sub) return true;
  return db
    .t("recipe_publicaties")
    .some(
      (p) =>
        p.recipe_id === rij.id &&
        p.zichtbaarheid === "openbaar" &&
        p.moderatie === "goedgekeurd" &&
        p.status === "gepubliceerd",
    );
}
function zichtbaarVoor(tabel, rij, sub) {
  if (!rij || typeof rij !== "object") return true;
  if (tabel === "recipes") return receptZichtbaar(rij, sub);
  if (tabel === "recipe_ingredients") {
    const r = db.t("recipes").find((x) => x.id === rij.recipe_id);
    return !r || receptZichtbaar(r, sub);
  }
  if (tabel === "lid_voeding") {
    const lid = db.t("huishouden_leden").find((l) => l.id === rij.lid_id);
    return !lid || lid.user_id === sub || lidVanGroep(sub, lid.group_id);
  }
  if (tabel === "groups") return rij.owner_id === sub || lidVanGroep(sub, rij.id);
  if (!PERSOONLIJK.has(tabel)) return true;
  return rij.user_id === sub || lidVanGroep(sub, rij.group_id);
}

/** Inhoud van het token (zonder controle), of null. */
function claims(auth) {
  try {
    return JSON.parse(
      Buffer.from(String(auth).split(" ")[1].split(".")[1], "base64url").toString(),
    );
  } catch {
    return null;
  }
}

/** Verzonnen beheersleutel voor tests en demo (geen echt geheim). */
export const NEP_BEHEERSLEUTEL = "sb_secret_nep_alleen_lokaal";

const EXTRA_DEMO_LOGINS = {
  "partner@foodlo.be": PARTNER_USERS.els,
  "proef@foodlo.be": PARTNER_USERS.proef,
  "beheer@foodlo.be": DEMO_EIGENAAR,
};

const RPC_STANDAARD = {
  credits_saldo: { saldo: 50 },
  mijn_credits: { balance: 50 },
  is_admin: false,
  heeft_admin: false,
};

const server = http.createServer((req, res) => {
  const stukken = [];
  let data = "";
  let ruw = Buffer.alloc(0);
  req.on("data", (c) => stukken.push(c));
  req.on("end", () => {
    // Binair veilig (foto-uploads); tekst voor alle andere aanvragen.
    ruw = Buffer.concat(stukken);
    data = ruw.toString();
    // Eén foute aanvraag mag de hele nep-server nooit laten crashen.
    verwerk().catch((e) => {
      console.error("[nep-supabase] fout:", e instanceof Error ? e.message : e);
      if (!res.headersSent) stuur(res, 500, { message: "nep-fout" });
    });
  });
  const verwerk = async () => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }

    // ---- Stuurknoppen voor tests ----
    if (url.pathname === "/__log") return stuur(res, 200, log);
    if (url.pathname === "/__reset") {
      log.length = 0;
      storingen.clear();
      privacyStreng = false;
      demoAan = DEMO || url.searchParams.get("demo") === "1";
      // BUG-272: optioneel een vaste datum (alleen de vorm JJJJ-MM-DDTuu:mm:ss), anders de echte klok.
      const nu = url.searchParams.get("nu");
      zetDemoNu(nu && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(nu) ? nu : null);
      db.reset(metDemo(demoAan));
      return stuur(res, 200, { ok: true });
    }
    if (url.pathname === "/__db") return stuur(res, 200, Object.fromEntries(db.tabellen));
    // M4: zelfgeschreven testpagina's voor link-import (de app opent ze via *.foodlo.test).
    if (url.pathname.startsWith("/__fixtures/")) {
      const rel = decodeURIComponent(url.pathname.slice("/__fixtures/".length));
      const bestand = path.join(FIXTURE_MAP, `${rel}.html`);
      if (!bestand.startsWith(FIXTURE_MAP + path.sep) || !existsSync(bestand)) {
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
        return res.end("<!doctype html><title>Niet gevonden</title><h1>404</h1>");
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(readFileSync(bestand));
    }
    if (url.pathname === "/__token") {
      // ?sub=<id>: sessie voor een andere (verzonnen) gebruiker, bv. de beheerder in de audit.
      const sub = url.searchParams.get("sub") || TEST_USER.id;
      const vervalt = url.searchParams.get("vervalt");
      const token = maakToken(sub, {
        vervalt: vervalt === null ? undefined : Number(vervalt),
        aal: url.searchParams.get("aal") ?? undefined,
      });
      return stuur(res, 200, { token, user: { ...TEST_USER, id: sub } });
    }
    // M9-G scenario 8: strikte leesregels aan (zie zichtbaarVoor). Standaard uit, zodat de
    // bestaande tests ongewijzigd blijven; /__reset zet het weer uit.
    if (url.pathname === "/__privacy") {
      privacyStreng = url.searchParams.get("aan") === "1";
      return stuur(res, 200, { ok: true, privacyStreng });
    }
    if (url.pathname === "/__storing" && req.method === "POST") {
      const s = JSON.parse(data || "{}");
      storingen.set(s.pad, { keer: 1, ...s });
      return stuur(res, 200, { ok: true });
    }
    if (url.pathname === "/__seed" && req.method === "POST") {
      const s = JSON.parse(data || "{}");
      for (const [tabel, rijen] of Object.entries(s)) db.t(tabel).push(...rijen);
      return stuur(res, 200, { ok: true });
    }

    let body = null;
    try {
      body = data ? JSON.parse(data) : null;
    } catch {
      body = data;
    }
    log.push({ method: req.method, path: url.pathname, query: url.search, body });

    // ---- Storing nabootsen (enkel voor de volgende N oproepen op dat pad/methode) ----
    for (const [pad, s] of storingen) {
      if (!url.pathname.startsWith(pad) || (s.methode && s.methode !== req.method) || s.keer <= 0)
        continue;
      // M10-D: kolom bestaat (nog) niet, zoals vóór voorstel 0034 (alleen oproepen die ze noemen).
      if (s.soort === "kolom-ontbreekt") {
        const noemt = decodeURIComponent(url.search).includes(s.kolom) || data.includes(s.kolom);
        if (!noemt) continue;
        s.keer -= 1;
        return req.method === "GET"
          ? stuur(res, 400, {
              code: "42703",
              message: `column ${pad.split("/").pop()}.${s.kolom} does not exist`,
            })
          : stuur(res, 400, {
              code: "PGRST204",
              message: `Could not find the '${s.kolom}' column of '${pad.split("/").pop()}' in the schema cache`,
            });
      }
      s.keer -= 1;
      if (s.soort === "traag") await new Promise((r) => setTimeout(r, s.ms ?? 1500));
      if (s.soort === "netwerk") return req.socket.destroy();
      if (s.soort === "fout")
        return stuur(res, s.status ?? 500, { code: "XX000", message: "nep-fout" });
      // M10-D: databankfunctie bestaat (nog) niet (PostgREST PGRST202).
      if (s.soort === "functie-ontbreekt")
        return stuur(res, 404, {
          code: "PGRST202",
          message: `Could not find the function public.${pad.split("/").pop()} in the schema cache`,
        });
      // Tabel bestaat (nog) niet, zoals in productie vóór een migratie (PostgREST PGRST205).
      if (s.soort === "ontbreekt")
        return stuur(res, 404, {
          code: "PGRST205",
          message: `Could not find the table 'public.${pad.split("/").pop()}' in the schema cache`,
        });
    }

    const auth = req.headers["authorization"];
    // Fase 8: verwijderde accounts en ingetrokken sessies (zoals echte Supabase Auth).
    const verwijderd = (id) => db.t("__verwijderd").some((v) => v.id === id);
    const sessieIngetrokken = (id) =>
      db.t("__sessies").some((x) => x.id === id && x.ingetrokken === true);
    const nieuweSessie = (sub) => {
      const id = randomUUID();
      db.t("__sessies").push({
        id,
        user_id: sub,
        created_at: new Date().toISOString(),
        refreshed_at: new Date().toISOString(),
        user_agent: String(req.headers["user-agent"] ?? "").slice(0, 200),
        aal: "aal1",
        ingetrokken: false,
      });
      return id;
    };

    // Verwijderen door de server (service-sleutel), zoals auth.admin.deleteUser.
    const adminWis = url.pathname.match(/^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/);
    if (adminWis && req.method === "DELETE") {
      if (!verwijderd(adminWis[1])) db.t("__verwijderd").push({ id: adminWis[1] });
      for (const x of db.t("__sessies")) if (x.user_id === adminWis[1]) x.ingetrokken = true;
      return stuur(res, 200, {});
    }

    // ---- Auth ----
    if (url.pathname === "/auth/v1/token") {
      const demoLogin =
        demoAan && body?.email === "demo@foodlo.be" && body?.password === "demo1234";
      // Extra demo-aanmeldingen (verzonnen): partneromgeving en een proefabonnement.
      const extraSub =
        demoAan && body?.password === "demo1234" ? EXTRA_DEMO_LOGINS[body?.email] : undefined;
      const [refreshSub, refreshSessie] = String(body?.refresh_token ?? "").startsWith(
        "nep-refresh:",
      )
        ? String(body.refresh_token).slice("nep-refresh:".length).split(":")
        : [undefined, undefined];
      // A-039: wie in de demo een account maakte, kan zich daarmee ook weer aanmelden.
      const eigenAccount = db
        .t("__accounts")
        .find(
          (a) =>
            a.email === String(body?.email ?? "").toLowerCase() && a.password === body?.password,
        );
      const aanmeldSub = demoLogin ? TEST_USER.id : (extraSub ?? eigenAccount?.id);
      if (aanmeldSub && verwijderd(aanmeldSub)) {
        return stuur(res, 400, {
          code: 400,
          error_code: "invalid_credentials",
          msg: "Invalid login credentials",
        });
      }
      if (refreshSub && (verwijderd(refreshSub) || sessieIngetrokken(refreshSessie))) {
        return stuur(res, 400, {
          code: 400,
          error_code: "refresh_token_not_found",
          msg: "Invalid Refresh Token: Refresh Token Not Found",
        });
      }
      if (aanmeldSub) {
        const sessie = nieuweSessie(aanmeldSub);
        return stuur(res, 200, {
          access_token: maakToken(aanmeldSub, { sessie }),
          refresh_token: `nep-refresh:${aanmeldSub}:${sessie}`,
          token_type: "bearer",
          expires_in: 86400,
          expires_at: Math.floor(Date.now() / 1000) + 86400,
          user: {
            ...TEST_USER,
            id: aanmeldSub,
            email: demoLogin ? TEST_USER.email : (body?.email ?? TEST_USER.email),
          },
        });
      }
      const anderSub = refreshSub;
      if (anderSub && /^[0-9a-f-]{36}$/.test(anderSub)) {
        return stuur(res, 200, {
          access_token: maakToken(anderSub, refreshSessie ? { sessie: refreshSessie } : {}),
          refresh_token: `nep-refresh:${anderSub}${refreshSessie ? `:${refreshSessie}` : ""}`,
          token_type: "bearer",
          expires_in: 86400,
          expires_at: Math.floor(Date.now() / 1000) + 86400,
          user: { ...TEST_USER, id: anderSub, email: body?.email ?? TEST_USER.email },
        });
      }
      if (url.searchParams.get("grant_type") === "refresh_token" || demoLogin) {
        return stuur(res, 200, {
          access_token: maakToken(),
          refresh_token: "nep-refresh",
          token_type: "bearer",
          expires_in: 86400,
          expires_at: Math.floor(Date.now() / 1000) + 86400,
          user: TEST_USER,
        });
      }
      if (body?.email === "traag@example.com") {
        return setTimeout(
          () =>
            stuur(res, 400, {
              code: 400,
              error_code: "invalid_credentials",
              msg: "Invalid login credentials",
            }),
          1500,
        );
      }
      if (body?.email === "druk@example.com") {
        return stuur(res, 429, {
          code: 429,
          error_code: "over_request_rate_limit",
          msg: "Request rate limit reached",
        });
      }
      return stuur(res, 400, {
        code: 400,
        error_code: "invalid_credentials",
        msg: "Invalid login credentials",
      });
    }
    if (url.pathname === "/auth/v1/signup") {
      if (body?.email === "bestaat@example.com") {
        return stuur(res, 422, {
          code: 422,
          error_code: "user_already_exists",
          msg: "User already registered",
        });
      }
      // A-039: een echte (verzonnen) registratie: een nieuwe, lege gebruiker met een sessie
      // (zoals Supabase zonder e-mailbevestiging). Alleen een te kort wachtwoord wordt geweigerd.
      const email = String(body?.email ?? "")
        .trim()
        .toLowerCase();
      if (String(body?.password ?? "").length < 6) {
        return stuur(res, 422, {
          code: 422,
          error_code: "weak_password",
          msg: "Password should be at least 6 characters.",
        });
      }
      if (email === TEST_USER.email || db.t("__accounts").some((a) => a.email === email)) {
        return stuur(res, 422, {
          code: 422,
          error_code: "user_already_exists",
          msg: "User already registered",
        });
      }
      const id = randomUUID();
      const meta = body?.data ?? {};
      db.t("__accounts").push({ id, email, password: body?.password });
      db.t("profiles").push({
        id,
        display_name: meta.display_name ?? email.split("@")[0],
        // Zoals in productie (M1): een nieuw account begint met de welkomstappen.
        onboarding_klaar: false,
        created_at: new Date().toISOString(),
      });
      const sessie = nieuweSessie(id);
      return stuur(res, 200, {
        access_token: maakToken(id, { sessie }),
        refresh_token: `nep-refresh:${id}:${sessie}`,
        token_type: "bearer",
        expires_in: 86400,
        expires_at: Math.floor(Date.now() / 1000) + 86400,
        user: { ...TEST_USER, id, email, user_metadata: meta },
      });
    }
    if (url.pathname === "/auth/v1/recover") return stuur(res, 200, {});
    if (url.pathname === "/auth/v1/user") {
      // Zoals echte Supabase: een verlopen token wordt geweigerd.
      let verlopen = false;
      try {
        const exp = JSON.parse(
          Buffer.from((auth ?? "").split(" ")[1].split(".")[1], "base64url").toString(),
        ).exp;
        verlopen = typeof exp === "number" && exp < Math.floor(Date.now() / 1000);
      } catch {
        /* geen leesbaar token: geldigToken beslist */
      }
      const c = claims(auth);
      if (c && (verwijderd(c.sub ?? TEST_USER.id) || sessieIngetrokken(c.session_id))) {
        return stuur(res, 403, {
          code: 403,
          error_code: "session_not_found",
          msg: "Session from session_id claim in JWT does not exist",
        });
      }
      if (geldigToken(auth) && !verlopen) {
        let sub = TEST_USER.id;
        try {
          sub =
            JSON.parse(Buffer.from(auth.split(" ")[1].split(".")[1], "base64url").toString()).sub ??
            sub;
        } catch {
          /* standaardgebruiker */
        }
        // MFA (nep): factoren staan als rijen in "__factoren" (via /__seed).
        const factors = db
          .t("__factoren")
          .filter((f) => f.user_id === sub)
          .map(({ user_id: _u, ...f }) => f);
        const account = db.t("__accounts").find((a) => a.id === sub);
        return stuur(res, 200, {
          ...TEST_USER,
          id: sub,
          ...(account ? { email: account.email, user_metadata: {} } : {}),
          factors,
        });
      }
      return stuur(res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
    }
    // MFA (nep): challenge en verify. Code 123456 is juist; verify geeft een aal2-sessie.
    const factor = url.pathname.match(/^\/auth\/v1\/factors\/([^/]+)\/(challenge|verify)$/);
    if (factor && req.method === "POST") {
      let sub = TEST_USER.id;
      try {
        sub = JSON.parse(Buffer.from(auth.split(" ")[1].split(".")[1], "base64url").toString()).sub;
      } catch {
        return stuur(res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
      }
      const bekend = db.t("__factoren").some((f) => f.id === factor[1] && f.user_id === sub);
      if (!bekend)
        return stuur(res, 404, {
          code: 404,
          error_code: "mfa_factor_not_found",
          msg: "Factor not found",
        });
      if (factor[2] === "challenge")
        return stuur(res, 200, {
          id: `uitdaging-${factor[1]}`,
          type: "totp",
          expires_at: Math.floor(Date.now() / 1000) + 300,
        });
      if (body?.code !== "123456")
        return stuur(res, 422, {
          code: 422,
          error_code: "mfa_verification_failed",
          msg: "Invalid TOTP code entered",
        });
      return stuur(res, 200, {
        access_token: maakToken(sub, { aal: "aal2" }),
        refresh_token: "nep-refresh",
        token_type: "bearer",
        expires_in: 86400,
        expires_at: Math.floor(Date.now() / 1000) + 86400,
        user: { ...TEST_USER, id: sub },
      });
    }
    if (url.pathname === "/auth/v1/logout") {
      // scope: global (standaard), local of others — zoals supabase.auth.signOut({ scope }).
      const c = claims(auth);
      const scope = url.searchParams.get("scope") ?? "global";
      if (c?.sub)
        for (const x of db.t("__sessies")) {
          if (x.user_id !== c.sub) continue;
          const eigen = x.id === c.session_id;
          if (scope === "global" || (scope === "local" && eigen) || (scope === "others" && !eigen))
            x.ingetrokken = true;
        }
      return stuur(res, 204, null);
    }
    if (url.pathname.startsWith("/auth/v1/")) return stuur(res, 200, {});

    // ---- Data ----
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const naam = url.pathname.slice("/rest/v1/rpc/".length);
      // M9-G scenario 5: gezin uitnodigen en aannemen. De definities staan in drizzle/migrations
      // (zoek_gebruiker 0012, nodig_gezinslid/accepteer_gezin 0024) en, strenger, in voorstel 0032
      // (M10-A, BUG-264); niet in supabase/migrations. Dit is een eenvoudige nabootsing van dat
      // contract (zelfde foutteksten en terugkeerwaarde), zodat schermen en servercode testbaar zijn.
      if (naam === "zoek_gebruiker") {
        const ruw = String(body?._term ?? "")
          .trim()
          .toLowerCase();
        const term = ruw.replace(/^@/, "");
        if (term.length < 2 || ruw.length > 100) return stuur(res, 200, []);
        const ik = claims(auth)?.sub ?? TEST_USER.id;
        // Exact e-mailadres (live contract én voorstel 0038): precies die ene persoon.
        if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ruw)) {
          const acc =
            ruw === TEST_USER.email
              ? { id: TEST_USER.id }
              : db.t("__accounts").find((a) => a.email === ruw);
          const pr = acc && acc.id !== ik ? db.t("profiles").find((x) => x.id === acc.id) : null;
          return stuur(
            res,
            200,
            pr ? [{ id: pr.id, display_name: pr.display_name, handle: pr.handle ?? null }] : [],
          );
        }
        return stuur(
          res,
          200,
          db
            .t("profiles")
            .filter(
              (pr) =>
                pr.id !== ik &&
                (String(pr.display_name ?? "")
                  .toLowerCase()
                  .includes(term) ||
                  String(pr.handle ?? "")
                    .toLowerCase()
                    .includes(term)),
            )
            .slice(0, 10)
            .map((pr) => ({ id: pr.id, display_name: pr.display_name, handle: pr.handle ?? null })),
        );
      }
      if (naam === "nodig_gezinslid") {
        const ik = claims(auth)?.sub ?? TEST_USER.id;
        const leden = db.t("group_members");
        const magUitnodigen = leden.some(
          (m) => m.group_id === body?._group && m.user_id === ik && m.status === "actief",
        );
        if (!magUitnodigen) return stuur(res, 403, { message: "geen lid van dit gezin" });
        // M11 (voorstel 0032, beslissing eigenaar): enkel de beheerder van het gezin nodigt uit.
        const isBeheerder =
          db.t("groups").some((g) => g.id === body?._group && g.owner_id === ik) ||
          leden.some(
            (m) =>
              m.group_id === body?._group &&
              m.user_id === ik &&
              m.status === "actief" &&
              (m.rol === "eigenaar" || m.rol === "beheerder"),
          );
        if (!isBeheerder)
          return stuur(res, 403, {
            code: "42501",
            message: "alleen de beheerder van het gezin kan uitnodigen",
          });
        if (leden.some((m) => m.group_id === body?._group && m.user_id === body?._user))
          return stuur(res, 400, { message: "al uitgenodigd of al lid" });
        const id = randomUUID();
        leden.push({
          id,
          group_id: body._group,
          user_id: body._user,
          rol: "lid",
          status: "uitgenodigd",
          created_at: new Date().toISOString(),
          recipes_view: true,
          recipes_edit: false,
          planner_view: true,
          planner_edit: true,
          shopping_view: true,
          shopping_edit: true,
        });
        return stuur(res, 200, body._group);
      }
      if (naam === "accepteer_gezin") {
        const ik = claims(auth)?.sub ?? TEST_USER.id;
        const rij = db
          .t("group_members")
          .find(
            (m) => m.group_id === body?._group && m.user_id === ik && m.status === "uitgenodigd",
          );
        if (!rij) return stuur(res, 400, { message: "uitnodiging niet gevonden" });
        rij.status = "actief";
        return stuur(res, 200, rij.group_id);
      }
      // Voorstel 0008: geaggregeerde makercijfers (zoals public.maker_statistiek), nooit wie.
      if (naam === "maker_statistiek") {
        const maker = db.t("creators").find((c) => c.id === body?.p_creator);
        if (!maker) return stuur(res, 200, null);
        const ids = new Set(
          db
            .t("recipe_publicaties")
            .filter((p) => p.creator_id === maker.id)
            .map((p) => p.recipe_id),
        );
        const anderen = (r) => ids.has(r.recipe_id) && r.user_id !== maker.user_id;
        const verzamelingVanAnderen = new Set(
          db
            .t("collections")
            .filter((c) => c.user_id !== maker.user_id)
            .map((c) => c.id),
        );
        // Voorstel 0031 (M9 E-01): ook weergaven en gekookt; elk aantal onder 5 als tekst.
        const klein = (n) => (n < 5 ? "minder dan 5" : n);
        return stuur(res, 200, {
          volgers: klein(db.t("follows").filter((f) => f.creator_id === maker.id).length),
          weergaven: klein(
            db
              .t("maker_weergaven")
              .filter((w) => w.creator_id === maker.id)
              .reduce((n, w) => n + Number(w.aantal ?? 0), 0),
          ),
          bewaard: klein(
            db.t("favorites").filter(anderen).length +
              db
                .t("collection_recipes")
                .filter((r) => ids.has(r.recipe_id) && verzamelingVanAnderen.has(r.collection_id))
                .length,
          ),
          gepland: klein(db.t("meal_plan").filter(anderen).length),
          gekookt: klein(db.t("kookmomenten").filter(anderen).length),
        });
      }
      // Voorstel 0031: één weergave tellen (dagtotaal per recept, nooit wie; niet de maker zelf;
      // alleen openbaar en goedgekeurd).
      // M10-B voorstel 0033: telling "vind ik leuk" — alleen een totaal (nooit wie), < 5 als tekst;
      // niets (null) voor een recept dat niet openbaar/goedgekeurd is of een open melding heeft.
      if (naam === "recept_likes_telling") {
        const id = body?.p_recipe;
        const pub = db
          .t("recipe_publicaties")
          .find(
            (p) =>
              p.recipe_id === id &&
              p.zichtbaarheid === "openbaar" &&
              p.status === "gepubliceerd" &&
              p.moderatie === "goedgekeurd",
          );
        const gemeld = db
          .t("content_meldingen")
          .some((m) => m.soort === "recept" && m.doel_id === id && (m.status ?? "open") === "open");
        if (!pub || gemeld) return stuur(res, 200, null);
        const n = db.t("recept_likes").filter((l) => l.recipe_id === id).length;
        return stuur(res, 200, n === 0 ? "0" : n < 5 ? "minder dan 5" : String(n));
      }
      // M10-D voorstel 0035: "Populair" — alleen openbare, goedgekeurde recepten zonder open
      // melding met minstens 5 likes; recept-id en totaal, nooit wie. Hoogstens 24 rijen.
      if (naam === "populaire_recepten") {
        if (!claims(auth)?.sub)
          return stuur(res, 401, { code: "42501", message: "niet aangemeld" });
        const limiet = Math.max(1, Math.min(Number(body?.p_limiet ?? 12) || 12, 24));
        const tel = new Map();
        for (const l of db.t("recept_likes")) tel.set(l.recipe_id, (tel.get(l.recipe_id) ?? 0) + 1);
        const rijen = [...tel]
          .filter(([id, n]) => {
            if (n < 5) return false;
            const pub = db
              .t("recipe_publicaties")
              .some(
                (p) =>
                  p.recipe_id === id &&
                  p.zichtbaarheid === "openbaar" &&
                  p.status === "gepubliceerd" &&
                  p.moderatie === "goedgekeurd",
              );
            const gemeld = db
              .t("content_meldingen")
              .some(
                (m) => m.soort === "recept" && m.doel_id === id && (m.status ?? "open") === "open",
              );
            return pub && !gemeld;
          })
          .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
          .slice(0, limiet)
          .map(([recipe_id, n]) => ({ recipe_id, telling: String(n) }));
        return stuur(res, 200, rijen);
      }
      if (naam === "tel_receptweergave") {
        const pub = db
          .t("recipe_publicaties")
          .find(
            (p) =>
              p.recipe_id === body?.p_recipe &&
              p.zichtbaarheid === "openbaar" &&
              p.status === "gepubliceerd" &&
              p.moderatie === "goedgekeurd",
          );
        const maker = pub && db.t("creators").find((c) => c.id === pub.creator_id);
        if (!maker || maker.user_id === (claims(auth)?.sub ?? TEST_USER.id))
          return stuur(res, 200, null);
        const dag = demoNu().toISOString().slice(0, 10);
        const t = db.t("maker_weergaven");
        const rij = t.find(
          (w) => w.creator_id === maker.id && w.recipe_id === pub.recipe_id && w.dag === dag,
        );
        if (rij) rij.aantal = Number(rij.aantal ?? 0) + 1;
        else
          t.push({
            id: randomUUID(),
            creator_id: maker.id,
            recipe_id: pub.recipe_id,
            dag,
            aantal: 1,
          });
        return stuur(res, 200, null);
      }
      // Voorstel 0011: public.gesponsord_tel — +1 op het dagtotaal van een lopende campagne
      // (goedgekeurd/actief, geverifieerde partner, binnen de looptijd). Nooit wie.
      if (naam === "gesponsord_tel") {
        if (!geldigToken(auth)) return stuur(res, 401, { message: "niet aangemeld" });
        const soort = body?._soort;
        if (soort !== "vertoning" && soort !== "klik")
          return stuur(res, 400, { message: "onbekende soort" });
        const item = db.t("gesponsorde_items").find((i) => i.id === body?._item);
        const c = item && db.t("campagnes").find((x) => x.id === item.campagne_id);
        const p = c && db.t("partners").find((x) => x.id === c.partner_id);
        const d = demoNu();
        const twee = (n) => String(n).padStart(2, "0");
        const vandaag = `${d.getFullYear()}-${twee(d.getMonth() + 1)}-${twee(d.getDate())}`;
        const loopt =
          c &&
          p?.verificatie_status === "geverifieerd" &&
          ["goedgekeurd", "actief"].includes(c.status) &&
          c.start &&
          c.einde &&
          c.start <= vandaag &&
          vandaag <= c.einde;
        if (!loopt) return stuur(res, 200, null);
        const stat = db.t("gesponsord_statistiek");
        let rij = stat.find((r) => r.campagne_id === c.id && r.dag === vandaag);
        if (!rij) {
          rij = { id: randomUUID(), campagne_id: c.id, dag: vandaag, vertoningen: 0, klikken: 0 };
          stat.push(rij);
        }
        if (soort === "vertoning") rij.vertoningen += 1;
        else rij.klikken += 1;
        return stuur(res, 200, null);
      }
      // Voorstel 0024: public.ai_gebruik_tel — +1 op je eigen dagtotaal en op het anonieme
      // totaal (alleen dag en soort, nooit wie of wat). Cache-antwoorden tellen apart.
      if (naam === "ai_gebruik_tel") {
        if (!geldigToken(auth)) return stuur(res, 401, { message: "niet aangemeld" });
        const soort = String(body?.p_soort ?? "");
        if (!/^[a-z.]{3,40}$/.test(soort)) return stuur(res, 400, { message: "onbekende soort" });
        let sub;
        try {
          sub = JSON.parse(
            Buffer.from(auth.split(" ")[1].split(".")[1], "base64url").toString(),
          ).sub;
        } catch {
          return stuur(res, 401, { message: "niet aangemeld" });
        }
        const d = demoNu();
        const twee = (n) => String(n).padStart(2, "0");
        const dag = `${d.getFullYear()}-${twee(d.getMonth() + 1)}-${twee(d.getDate())}`;
        const cache = body?.p_cache === true;
        const tel = (tabel, zoek, nieuw) => {
          const t = db.t(tabel);
          let rij = t.find(zoek);
          if (!rij) {
            rij = { id: randomUUID(), ...nieuw, aantal: 0, uit_cache: 0 };
            t.push(rij);
          }
          if (cache) rij.uit_cache += 1;
          else rij.aantal += 1;
        };
        tel("ai_gebruik_dag", (r) => r.user_id === sub && r.dag === dag && r.soort === soort, {
          user_id: sub,
          dag,
          soort,
        });
        tel("ai_gebruik_totaal", (r) => r.dag === dag && r.soort === soort, { dag, soort });
        return stuur(res, 200, null);
      }
      // Voorstel 0025: public.mijn_aanmeldingen / public.meld_aanmelding_af — je eigen sessies
      // (auth.sessions) zien en er één afmelden. Nooit die van een ander.
      // M11 — voorstel 0038 (BUG-266): de orakels antwoorden een app-gebruiker alleen over zichzelf.
      // De app roept ze nooit rechtstreeks aan; een rechtstreekse oproep krijgt "onwaar" (of NULL).
      const ORAKELS_0038 = {
        in_groep: ["_user"],
        samen_in_groep: ["_a", "_b"],
        groep_recht: ["_owner", "_viewer"],
        has_share: ["_owner", "_viewer"],
        is_actieve_gebruiker: ["_user"],
        is_admin: ["_user_id"],
        has_admin_role: ["_user_id"],
        is_gezinslijst: [],
        campagne_is_concept: [],
        campagne_loopt: [],
        campagne_partner: [],
      };
      if (Object.hasOwn(ORAKELS_0038, naam)) {
        if (!claims(auth)?.sub)
          return stuur(res, 401, { code: "42501", message: "permission denied" });
        const ik = claims(auth).sub;
        const overMij = ORAKELS_0038[naam].some((k) => body?.[k] === ik);
        if (!overMij) return stuur(res, 200, naam === "campagne_partner" ? null : false);
        if (naam === "is_admin" || naam === "has_admin_role") return stuur(res, 200, false);
        if (naam === "in_groep")
          return stuur(
            res,
            200,
            db
              .t("group_members")
              .some(
                (m) => m.group_id === body?._group && m.user_id === ik && m.status === "actief",
              ) || db.t("groups").some((g) => g.id === body?._group && g.owner_id === ik),
          );
        return stuur(res, 200, false);
      }
      // M11 — gedeelde rem (voorstel 0037_rem): alleen de service-rol, vast venster per sleutel.
      if (naam === "rem_neem") {
        if (req.headers["apikey"] !== NEP_BEHEERSLEUTEL)
          return stuur(res, 401, {
            code: "42501",
            message: "permission denied for function rem_neem",
          });
        const sleutel = String(body?.p_sleutel ?? "");
        const max = Number(body?.p_max ?? 0);
        const venster = Math.max(1, Number(body?.p_venster_sec ?? 60));
        if (!sleutel || sleutel.length > 200 || !(max > 0)) return stuur(res, 200, false);
        const start = Math.floor(Date.now() / 1000 / venster) * venster;
        const tellers = db.t("__rem");
        let rij = tellers.find((x) => x.sleutel === sleutel && x.venster_start === start);
        if (!rij) {
          rij = { sleutel, venster_start: start, aantal: 0 };
          tellers.push(rij);
        }
        rij.aantal += 1;
        return stuur(res, 200, rij.aantal <= max);
      }
      if (naam === "mijn_aanmeldingen" || naam === "meld_aanmelding_af") {
        const c = geldigToken(auth) ? claims(auth) : null;
        if (!c?.sub) return stuur(res, 401, { message: "niet aangemeld" });
        const eigen = db.t("__sessies").filter((x) => x.user_id === c.sub && !x.ingetrokken);
        if (naam === "meld_aanmelding_af") {
          const doel = eigen.find((x) => x.id === body?._id);
          if (!doel) return stuur(res, 400, { code: "P0001", message: "sessie niet gevonden" });
          doel.ingetrokken = true;
          return stuur(res, 200, true);
        }
        return stuur(
          res,
          200,
          eigen.map((x) => ({
            id: x.id,
            created_at: x.created_at,
            refreshed_at: x.refreshed_at,
            user_agent: x.user_agent,
            aal: x.aal,
            huidige: x.id === c.session_id,
          })),
        );
      }
      return stuur(res, 200, RPC_STANDAARD[naam] ?? null);
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      const tabel = url.pathname.slice("/rest/v1/".length);
      // Zonder geldige sessie geeft PostgREST (RLS) niets terug.
      // De servercode gebruikt een (nep-)beheersleutel; die mag alles lezen, zoals in het echt.
      const beheer = req.headers["apikey"] === NEP_BEHEERSLEUTEL;
      if (!geldigToken(auth) && !beheer && req.method === "GET") return stuur(res, 200, []);
      const params = [...url.searchParams.entries()];
      const p = Object.assign(params, { get: (k) => url.searchParams.get(k) });
      const r = rest(db, { method: req.method, tabel, params: p, body, headers: req.headers });
      if (privacyStreng && !beheer && req.method === "GET" && r.status === 200) {
        const sub = claims(auth)?.sub ?? TEST_USER.id;
        if (Array.isArray(r.body)) r.body = r.body.filter((rij) => zichtbaarVoor(tabel, rij, sub));
        else if (r.body && typeof r.body === "object" && !zichtbaarVoor(tabel, r.body, sub))
          return stuur(res, 406, {
            code: "PGRST116",
            message: "JSON object requested, multiple (or no) rows returned",
            details: "Results contain 0 rows",
          });
      }
      return stuur(res, r.status, r.body, r.kop);
    }
    // Opslag: alleen de demofoto's (pad "demo/<bestand>"). createSignedUrl -> getekende URL -> bestand.
    const teken = url.pathname.match(
      /^\/storage\/v1\/object\/sign\/recipe-photos\/(demo\/[a-z0-9-]+\.jpg)$/,
    );
    if (teken && req.method === "POST") {
      return stuur(res, 200, { signedURL: `/object/sign/recipe-photos/${teken[1]}?token=demo` });
    }
    if (teken && req.method === "GET") {
      const bestand = path.join(FOTO_MAP, path.basename(teken[1]));
      if (!existsSync(bestand)) return stuur(res, 404, { error: "geen demofoto" });
      res.writeHead(200, {
        "content-type": "image/jpeg",
        "cache-control": "max-age=3600",
        ...cors,
      });
      return res.end(readFileSync(bestand));
    }
    // Fase 4 — communityfoto's (nep): upload, getekende link en ophalen. Bestanden staan als
    // rijen { bucket_id, name, inhoud (base64), type } in "__opslag"; niets verlaat deze computer.
    // M9 E-01: maker-fotos (voorstel 0031) werkt precies zo.
    const cUp = url.pathname.match(/^\/storage\/v1\/object\/(community-fotos|maker-fotos)\/(.+)$/);
    if (cUp && req.method === "POST") {
      if (!geldigToken(auth)) return stuur(res, 401, { error: "niet aangemeld" });
      const bucket = cUp[1];
      const naam = decodeURIComponent(cUp[2]);
      const soort = String(req.headers["content-type"] ?? "");
      let bytes = ruw;
      let type = soort;
      const grens = soort.match(/boundary=(.+)$/)?.[1];
      if (grens) {
        // multipart/form-data van supabase-js: neem het deel met de afbeelding.
        const delen = ruw.toString("latin1").split(`--${grens}`);
        const deel = delen.find((d) => /content-type:\s*image\//i.test(d));
        if (deel) {
          const start = deel.indexOf("\r\n\r\n") + 4;
          const inhoud = deel.slice(start).replace(/\r\n$/, "");
          bytes = Buffer.from(inhoud, "latin1");
          type = deel.match(/content-type:\s*([^\r\n]+)/i)?.[1] ?? "image/jpeg";
        }
      }
      db.t("__opslag").push({
        bucket_id: bucket,
        name: naam,
        inhoud: bytes.toString("base64"),
        type: type || "image/jpeg",
      });
      return stuur(res, 200, { Key: `${bucket}/${naam}`, Id: naam });
    }
    const cTeken = url.pathname.match(
      /^\/storage\/v1\/object\/sign\/(community-fotos|maker-fotos)\/(.+)$/,
    );
    if (cTeken && req.method === "POST") {
      return stuur(res, 200, {
        signedURL: `/object/sign/${cTeken[1]}/${cTeken[2]}?token=nep`,
      });
    }
    if (cTeken && req.method === "GET") {
      const naam = decodeURIComponent(cTeken[2]);
      const f = db.t("__opslag").find((o) => o.bucket_id === cTeken[1] && o.name === naam);
      if (!f?.inhoud) return stuur(res, 404, { error: "geen foto" });
      res.writeHead(200, { "content-type": f.type, "cache-control": "max-age=3600", ...cors });
      return res.end(Buffer.from(f.inhoud, "base64"));
    }
    // Opslag (nep): bestanden staan als rijen { bucket_id, name } in de tabel "__opslag".
    // list = de bestanden direct in een map; remove = wissen (zoals de Storage-API).
    const lijst = url.pathname.match(/^\/storage\/v1\/object\/list\/([a-z-]+)$/);
    if (lijst && req.method === "POST") {
      const map = String(body?.prefix ?? "").replace(/\/$/, "");
      const alle = db.t("__opslag").filter((o) => o.bucket_id === lijst[1]);
      const hier = alle
        .filter((o) => o.name.startsWith(`${map}/`) && !o.name.slice(map.length + 1).includes("/"))
        .map((o) => ({ name: o.name.slice(map.length + 1), id: o.name, metadata: {} }));
      const van = Number(body?.offset ?? 0);
      return stuur(res, 200, hier.slice(van, van + Number(body?.limit ?? 100)));
    }
    const wis = url.pathname.match(/^\/storage\/v1\/object\/([a-z-]+)$/);
    if (wis && req.method === "DELETE") {
      const paden = new Set(body?.prefixes ?? []);
      const t = db.t("__opslag");
      const weg = t.filter((o) => o.bucket_id === wis[1] && paden.has(o.name));
      for (const o of weg) t.splice(t.indexOf(o), 1);
      return stuur(
        res,
        200,
        weg.map((o) => ({ name: o.name })),
      );
    }
    if (url.pathname.startsWith("/storage/v1/"))
      return stuur(res, 400, { error: "niet in nep-Supabase" });
    if (url.pathname.startsWith("/functions/v1/"))
      return stuur(res, 404, { error: "geen functies" });
    return stuur(res, 404, { error: "onbekend in nep-Supabase" });
  };
});

// Standaard alleen op deze computer. Alleen de demo met DEMO_LAN=1 zet dit op 0.0.0.0.
const HOST = process.env["FAKE_SUPABASE_HOST"] ?? "127.0.0.1";
server.listen(PORT, HOST, () => {
  console.log(`nep-supabase luistert op http://${HOST}:${PORT}`);
});
