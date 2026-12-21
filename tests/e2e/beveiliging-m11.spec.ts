/**
 * M11 — Beveiligingsheaders, CSP met nonce en herkomstcontrole op echte responsen van de
 * (dev-)server, plus: de app werkt nog met de strikte CSP (aanmelden, recept, kookstand,
 * scanner met nepcamera, service worker, Supabase-verkeer naar de nep-databank).
 * CSP-schendingen laten élke E2E-test falen (auto-fixture `cspSchendingen` in helpers.ts).
 */
import { expect, meldAan, NEP_SUPABASE, nepDb, resetDemo, storing, test } from "./helpers";

const VERPLICHT = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-site",
  "x-frame-options": "DENY",
};

function controleerHeaders(h: Record<string, string>) {
  for (const [naam, waarde] of Object.entries(VERPLICHT)) expect(h[naam], naam).toBe(waarde);
  const csp = h["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("base-uri 'self'");
  expect(csp).toContain("form-action 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toMatch(/'unsafe-eval'/);
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(h["permissions-policy"]).toContain("camera=(self)");
  expect(h["permissions-policy"]).toContain("geolocation=()");
}

test("HTML-pagina: alle beveiligingsheaders en een nonce per verzoek op elk script", async ({
  request,
}) => {
  const a = await request.get("/aanmelden");
  const b = await request.get("/aanmelden");
  controleerHeaders(a.headers());
  const nonceA = /'nonce-([^']+)'/.exec(a.headers()["content-security-policy"] ?? "")?.[1];
  const nonceB = /'nonce-([^']+)'/.exec(b.headers()["content-security-policy"] ?? "")?.[1];
  expect(nonceA).toBeTruthy();
  expect(nonceA).not.toBe(nonceB);
  const html = await a.text();
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  expect(scripts.length).toBeGreaterThan(0);
  for (const s of scripts) expect(s).toContain(`nonce="${nonceA}"`);
  // Geen inline event-handlers in de servergerenderde HTML.
  expect(html).not.toMatch(/\son(click|load|error)=/i);
});

test("API-route, 404 en statisch serverantwoord dragen dezelfde headers", async ({ request }) => {
  const api = await request.get("/api/delen?title=Soep", { maxRedirects: 0 });
  expect(api.status()).toBe(303);
  controleerHeaders(api.headers());
  const nietGevonden = await request.get("/bestaat-echt-niet-m11");
  controleerHeaders(nietGevonden.headers());
  const txt = await request.get("/.well-known/security.txt");
  expect(txt.status()).toBe(200);
  expect(await txt.text()).toMatch(/^Contact: /m);
});

test("herkomst: een vreemde site kan geen serverfunctie of API-route aanroepen", async ({
  page,
  request,
}) => {
  await resetDemo();
  // Een echte serverfunctie-aanroep opnemen.
  let fn: { url: string; body: string; headers: Record<string, string> } | null = null;
  page.on("request", (r) => {
    if (!fn && r.url().includes("/_serverFn/") && r.method() === "POST") {
      fn = { url: r.url(), body: r.postData() ?? "", headers: r.headers() };
    }
  });
  await meldAan(page);
  await page.goto("/");
  await expect.poll(() => fn !== null, { timeout: 30_000 }).toBe(true);
  const opgenomen = fn as unknown as { url: string; body: string; headers: Record<string, string> };
  const kop = { ...opgenomen.headers };
  delete kop["origin"];
  delete kop["referer"];

  const vreemd = await request.post(opgenomen.url, {
    headers: { ...kop, origin: "https://kwaadaardig.example", "sec-fetch-site": "cross-site" },
    data: opgenomen.body,
  });
  expect(vreemd.status()).toBe(403);
  const zusterSite = await request.post(opgenomen.url, {
    headers: { ...kop, "sec-fetch-site": "same-site" },
    data: opgenomen.body,
  });
  expect(zusterSite.status()).toBe(403);
  const zonder = await request.post(opgenomen.url, { headers: kop, data: opgenomen.body });
  expect(zonder.status()).toBe(403);
  // Eigen origin (zoals de app zelf) gaat wél door de herkomstcontrole.
  const eigen = await request.post(opgenomen.url, {
    headers: { ...kop, "sec-fetch-site": "same-origin" },
    data: opgenomen.body,
  });
  expect(eigen.status()).not.toBe(403);
  // De Capacitor-app (capacitor://localhost) is uitdrukkelijk toegestaan.
  const app = await request.post(opgenomen.url, {
    headers: { ...kop, origin: "capacitor://localhost", "sec-fetch-site": "cross-site" },
    data: opgenomen.body,
  });
  expect(app.status()).not.toBe(403);

  // Deelmenu-route: vreemde site geweigerd, het besturingssysteem (Sec-Fetch-Site: none) niet.
  const delenVreemd = await request.post("/api/delen", {
    headers: { origin: "https://kwaadaardig.example", "sec-fetch-site": "cross-site" },
    multipart: { title: "Soep" },
    maxRedirects: 0,
  });
  expect(delenVreemd.status()).toBe(403);
  const delenOs = await request.post("/api/delen", {
    headers: { "sec-fetch-site": "none" },
    multipart: { title: "Soep" },
    maxRedirects: 0,
  });
  expect(delenOs.status()).toBe(303);
  // Cron blijft geheim-gebaseerd: zonder geheim geweigerd, ook van dezelfde origin.
  const cron = await request.post("/api/public/meldingen/run", {
    headers: { "sec-fetch-site": "same-origin" },
  });
  // 401 zonder geheim; 500 als er (zoals in de E2E-omgeving) geen geheim is ingesteld.
  expect([401, 500]).toContain(cron.status());
  expect(await cron.text()).not.toMatch(/stack|at \w+ \(/i);
});

test("de app werkt met de strikte CSP: aanmelden, recept, kookstand, service worker", async ({
  page,
  extern,
}) => {
  await resetDemo();
  await meldAan(page);
  await page.goto("/recepten/aaaaaaaa-0000-4000-8000-000000000001");
  await page.getByRole("button", { name: "Start koken" }).first().click();
  await expect(page.getByText("Alles klaarzetten")).toBeVisible();
  await page.getByRole("button", { name: "Begin met koken" }).click();
  await expect(page.getByText("Stap 1 van 6")).toBeVisible();
  // Service worker registreert onder de CSP (worker-src 'self').
  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
    )
    .toBeGreaterThan(0);
  void extern;
});

test("nep-databank volgt voorstel 0038: orakels alleen over jezelf, zoeken op volledig e-mailadres", async ({
  request,
}) => {
  await resetDemo();
  const db = await nepDb();
  const ik = "11111111-1111-4111-8111-111111111111";
  const ander = (db["profiles"] ?? []).find((p) => p["id"] !== ik)?.["id"] as string | undefined;
  expect(ander, "de demo heeft een tweede profiel").toBeTruthy();
  const token = (sub: string) =>
    `x.${Buffer.from(JSON.stringify({ sub, role: "authenticated" })).toString("base64url")}.y`;
  const rpc = (naam: string, body: unknown, sub?: string) =>
    request.post(`${NEP_SUPABASE}/rest/v1/rpc/${naam}`, {
      data: body,
      headers: sub ? { authorization: `Bearer ${token(sub)}` } : {},
    });
  const groep = (db["groups"] ?? [])[0]?.["id"] ?? "00000000-0000-4000-8000-000000000000";
  // Over iemand anders: altijd onwaar/NULL, wat de echte uitkomst ook is.
  for (const [naam, body] of [
    ["in_groep", { _user: ander, _group: groep }],
    ["samen_in_groep", { _a: ander, _b: "22222222-2222-4222-8222-222222222222" }],
    ["is_admin", { _user_id: ander }],
    ["campagne_partner", { _campagne: groep }],
  ] as const) {
    const r = await rpc(naam, body, ik);
    expect(r.status(), naam).toBe(200);
    expect(["", "null", "false"], naam).toContain((await r.text()).trim());
  }
  // Zonder aanmelding: geweigerd.
  expect((await rpc("in_groep", { _user: ander, _group: groep })).status()).toBe(401);
  // zoek_gebruiker: een volledig e-mailadres van jezelf geeft niets (nooit jezelf).
  const zelf = await rpc("zoek_gebruiker", { _term: "marie@example.com" }, ik);
  expect(await zelf.json()).toEqual([]);
  // Een onbestaand volledig adres: niets, en geen opsomming van "bijna"-treffers.
  const onbekend = await rpc("zoek_gebruiker", { _term: "niemand@voorbeeld.test" }, ik);
  expect(await onbekend.json()).toEqual([]);
});

test("een databankfout in een serverfunctie bereikt de browser alleen als algemene boodschap met foutcode", async ({
  page,
}) => {
  await resetDemo();
  await meldAan(page);
  const antwoorden: string[] = [];
  page.on("response", async (r) => {
    if (r.url().includes("/_serverFn/")) antwoorden.push(await r.text().catch(() => ""));
  });
  await page.goto("/meldingen");
  const schakelaar = page.getByRole("switch", { name: "Menu van vandaag" });
  await expect(schakelaar).toBeVisible();
  // De databank kent de tabel (nog) niet: PostgREST antwoordt met tabelnaam en "schema cache".
  await storing({
    pad: "/rest/v1/notification_preferences",
    soort: "ontbreekt",
    methode: "POST",
    keer: 5,
  });
  await schakelaar.click();
  await expect(page.getByText("Bewaren lukte niet")).toBeVisible();
  await expect.poll(() => antwoorden.some((a) => a.includes("foutcode"))).toBe(true);
  const tekst = antwoorden.join("\n");
  expect(tekst).toMatch(/foutcode F-[0-9a-f]{12}/);
  expect(tekst).not.toMatch(/schema cache|notification_preferences|PGRST|public\./);
  expect(tekst).not.toMatch(/\bat\s+\S+\s+\(|node_modules|\.ts:\d+/);
});
