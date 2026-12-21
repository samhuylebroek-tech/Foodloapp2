/**
 * M11 — beveiligingsverharding. Elke test faalt zonder de verharding (op de code van b0f3fc0).
 * §1 headers/CSP, §2 serverwrapper, §3 herkomst (CSRF), §4 statische bestanden.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  basisHeaders,
  bouwCsp,
  maakNonce,
  metBeveiligingsheaders,
  schoneOrigin,
  statischHeadersBestand,
} from "@/lib/beveiliging/headers";
import {
  beoordeelHerkomst,
  optiesVoorPad,
  vraagtHerkomstControle,
} from "@/lib/beveiliging/herkomst";
import { maakFoutId, renderErrorPage } from "@/lib/error-page";

const ROOT = path.resolve(import.meta.dirname, "../..");
const lees = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

function richtlijn(csp: string, naam: string): string[] {
  const deel = csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${naam} `));
  return deel ? deel.split(/\s+/).slice(1) : [];
}

describe("§1 Content-Security-Policy en beveiligingsheaders", () => {
  const csp = bouwCsp({
    nonce: "abc123==",
    supabaseUrls: ["https://proj.supabase.co"],
    origin: "https://app.foodloapp.com",
  });

  it("scripts alleen met nonce + strict-dynamic; nooit unsafe-inline of unsafe-eval", () => {
    const s = richtlijn(csp, "script-src");
    expect(s).toContain("'nonce-abc123=='");
    expect(s).toContain("'strict-dynamic'");
    expect(s).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("unsafe-eval");
    expect(richtlijn(csp, "script-src-attr")).toEqual(["'none'"]);
  });

  it("strenge basis: default-src, object-src, base-uri, form-action, frame-ancestors", () => {
    expect(richtlijn(csp, "default-src")).toEqual(["'self'"]);
    expect(richtlijn(csp, "object-src")).toEqual(["'none'"]);
    expect(richtlijn(csp, "base-uri")).toEqual(["'self'"]);
    expect(richtlijn(csp, "form-action")).toEqual(["'self'"]);
    expect(richtlijn(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("connect-src: alleen eigen origin + Supabase (https en wss), geen jokers", () => {
    expect(richtlijn(csp, "connect-src")).toEqual([
      "'self'",
      "https://proj.supabase.co",
      "wss://proj.supabase.co",
    ]);
    expect(richtlijn(csp, "connect-src")).not.toContain("*");
    expect(richtlijn(csp, "connect-src")).not.toContain("https:");
  });

  it("een gemanipuleerde Supabase-URL kan geen extra richtlijn binnensmokkelen", () => {
    const kwaad = bouwCsp({
      supabaseUrls: ["https://x.supabase.co; script-src *", "javascript:alert(1)"],
    });
    expect(kwaad).not.toContain("script-src *");
    expect(kwaad).not.toContain("javascript:");
    expect(schoneOrigin("https://a.b/c?d#e")).toBe("https://a.b");
    expect(schoneOrigin("https://u:p@a.b")).toBeNull();
    expect(schoneOrigin("data:text/html,x")).toBeNull();
  });

  it("zonder nonce: geen enkel inline script toegestaan", () => {
    const zonder = bouwCsp({});
    expect(richtlijn(zonder, "script-src")).toEqual(["'self'"]);
  });

  it("localhost via http: geen upgrade-insecure-requests en geen HSTS; https wel", () => {
    const lokaal = basisHeaders({ origin: "http://127.0.0.1:4339", ontwikkeling: true });
    expect(lokaal["Content-Security-Policy"]).not.toContain("upgrade-insecure-requests");
    expect(lokaal["Strict-Transport-Security"]).toBeUndefined();
    expect(richtlijn(lokaal["Content-Security-Policy"]!, "connect-src")).toContain(
      "ws://127.0.0.1:4339",
    );
    const live = basisHeaders({ origin: "https://app.foodloapp.com" });
    expect(live["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains; preload");
    // HMR-websocket nooit in productie.
    expect(live["Content-Security-Policy"]).not.toContain("ws://");
  });

  it("alle verplichte headers met de juiste waarde", () => {
    const h = basisHeaders({ origin: "https://app.foodloapp.com" });
    expect(h).toMatchObject({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-site",
      "X-Frame-Options": "DENY",
    });
    const pp = h["Permissions-Policy"]!;
    for (const regel of [
      "camera=(self)",
      "microphone=(self)",
      "geolocation=()",
      "payment=()",
      "usb=()",
    ]) {
      expect(pp).toContain(regel);
    }
  });

  it("privéschermen krijgen X-Robots-Tag noindex", () => {
    expect(basisHeaders({ pad: "/beheer/finance" })["X-Robots-Tag"]).toBe("noindex, nofollow");
    expect(basisHeaders({ pad: "/beheer" })["X-Robots-Tag"]).toBe("noindex, nofollow");
    expect(basisHeaders({ pad: "/partner.profiel" })["X-Robots-Tag"]).toBe("noindex, nofollow");
    expect(basisHeaders({ pad: "/recepten/1" })["X-Robots-Tag"]).toBeUndefined();
    expect(basisHeaders({ pad: "/beheerder-blog" })["X-Robots-Tag"]).toBeUndefined();
  });

  it("frame-ancestors alleen verruimd met geldige origins (en dan zonder X-Frame-Options)", () => {
    const h = basisHeaders({ frameAncestors: ["https://lovable.dev", "'unsafe-inline'"] });
    expect(richtlijn(h["Content-Security-Policy"]!, "frame-ancestors")).toEqual([
      "https://lovable.dev",
    ]);
    expect(h["X-Frame-Options"]).toBeUndefined();
    expect(basisHeaders({ frameAncestors: ["rommel"] })["X-Frame-Options"]).toBe("DENY");
  });

  it("nonce: 128 bits, telkens anders, base64", () => {
    const a = maakNonce();
    const b = maakNonce();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });

  it("metBeveiligingsheaders: zet alles, verwijdert serverbanners, behoudt status en stroom", async () => {
    const bron = new Response(
      new ReadableStream({
        start: (c) => {
          c.enqueue(new TextEncoder().encode("hoi"));
          c.close();
        },
      }),
      {
        status: 201,
        headers: { "x-powered-by": "h3", server: "nitro", "content-type": "text/plain" },
      },
    );
    const uit = metBeveiligingsheaders(bron, { origin: "https://app.foodloapp.com" });
    expect(uit.status).toBe(201);
    expect(uit.headers.get("x-powered-by")).toBeNull();
    expect(uit.headers.get("server")).toBeNull();
    expect(uit.headers.get("x-frame-options")).toBe("DENY");
    expect(await uit.text()).toBe("hoi");
    // Onveranderlijke headers (Response.redirect) worden toch aangevuld.
    const omleiding = metBeveiligingsheaders(Response.redirect("https://app.foodloapp.com/", 302));
    expect(omleiding.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(omleiding.headers.get("location")).toBe("https://app.foodloapp.com/");
  });
});

describe("§2 serverwrapper (src/server.ts): headers op elke respons, foutpagina zonder details", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@tanstack/react-start/server-entry");
  });

  async function laadServer(
    fetchImpl: (
      req: Request,
      opts?: { context?: { nonce?: string } },
    ) => Response | Promise<Response>,
  ) {
    vi.doMock("@tanstack/react-start/server-entry", () => ({ default: { fetch: fetchImpl } }));
    return (await import("../../src/server")).default;
  }

  it("geeft een nonce door aan TanStack en zet dezelfde nonce in de CSP", async () => {
    let gekregen: string | undefined;
    const server = await laadServer((_req, opts) => {
      gekregen = opts?.context?.nonce;
      return new Response("<html></html>", { headers: { "content-type": "text/html" } });
    });
    const res = await server.fetch(new Request("https://app.foodloapp.com/"));
    expect(gekregen).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(res.headers.get("content-security-policy")).toContain(`'nonce-${gekregen}'`);
    expect(res.headers.get("strict-transport-security")).toContain("max-age=63072000");
  });

  it("onverwachte fout: generieke pagina met fout-id, geen stack of SQL, wel headers", async () => {
    const fout = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = await laadServer(() => {
      throw new Error(
        'relation "secret_table" does not exist at Object.<anonymous> (/srv/app.js:1:1)',
      );
    });
    const res = await server.fetch(new Request("https://app.foodloapp.com/recepten"));
    const html = await res.text();
    expect(res.status).toBe(500);
    expect(html).not.toContain("secret_table");
    expect(html).not.toMatch(/at Object|\.js:\d/);
    const id = res.headers.get("x-foodlo-fout-id");
    expect(id).toMatch(/^F-[0-9a-f]{12}$/);
    expect(html).toContain(id!);
    // Het detail staat wél in het serverlog, met hetzelfde id.
    expect(String(fout.mock.calls[0]?.[0])).toContain(id!);
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });

  it("h3-ingeslikte fout (JSON 500) wordt ook de generieke pagina", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = await laadServer(
      () =>
        new Response(JSON.stringify({ unhandled: true, message: "HTTPError" }), {
          status: 500,
          headers: { "content-type": "application/json" },
        }),
    );
    const res = await server.fetch(new Request("https://app.foodloapp.com/"));
    expect(res.status).toBe(500);
    expect(await res.text()).toContain("Deze pagina kon niet laden");
    expect(res.headers.get("content-security-policy")).toBeTruthy();
  });

  it("foutpagina: geen inline script of onclick, fout-id ontsmet", () => {
    const html = renderErrorPage("F-abc<script>");
    expect(html).not.toMatch(/<script|\son\w+=/i);
    expect(html).not.toContain("F-abc<script>");
    expect(renderErrorPage(maakFoutId())).toMatch(/Foutcode: <span data-fout-id>F-[0-9a-f]{12}</);
  });
});

describe("§3 herkomstcontrole (CSRF)", () => {
  const url = "https://app.foodloapp.com/_serverFn/abc";
  const req = (headers: Record<string, string>, method = "POST", u = url) =>
    new Request(u, { method, headers });

  it("zelfde origin mag; vreemde site, zustersite en zonder herkomst niet", () => {
    expect(beoordeelHerkomst(req({ "sec-fetch-site": "same-origin" })).ok).toBe(true);
    expect(
      beoordeelHerkomst(req({ "sec-fetch-site": "cross-site", origin: "https://kwaad.example" }))
        .ok,
    ).toBe(false);
    expect(beoordeelHerkomst(req({ "sec-fetch-site": "same-site" })).ok).toBe(false);
    expect(beoordeelHerkomst(req({ "sec-fetch-site": "none" })).ok).toBe(false);
    expect(beoordeelHerkomst(req({})).ok).toBe(false);
  });

  it("zonder Sec-Fetch-Site: Origin of Referer moeten van Foodlo zijn", () => {
    expect(beoordeelHerkomst(req({ origin: "https://app.foodloapp.com" })).ok).toBe(true);
    expect(beoordeelHerkomst(req({ origin: "https://app.foodloapp.com.kwaad.example" })).ok).toBe(
      false,
    );
    expect(beoordeelHerkomst(req({ referer: "https://app.foodloapp.com/recepten" })).ok).toBe(true);
    expect(beoordeelHerkomst(req({ referer: "https://kwaad.example/app.foodloapp.com" })).ok).toBe(
      false,
    );
    expect(beoordeelHerkomst(req({ origin: "null" })).ok).toBe(false);
  });

  it("same-origin volgens Sec-Fetch-Site maar met een vreemde Origin: geweigerd", () => {
    expect(
      beoordeelHerkomst(req({ "sec-fetch-site": "same-origin", origin: "https://kwaad.example" }))
        .ok,
    ).toBe(false);
  });

  it("Capacitor-app-origins en het ingestelde app-adres zijn uitdrukkelijk toegestaan", () => {
    for (const o of ["capacitor://localhost", "https://localhost", "http://localhost"]) {
      expect(beoordeelHerkomst(req({ "sec-fetch-site": "cross-site", origin: o })).ok, o).toBe(
        true,
      );
    }
    const achterProxy = new Request("http://intern:3000/_serverFn/x", {
      method: "POST",
      headers: { origin: "https://app.foodloapp.com", "sec-fetch-site": "cross-site" },
    });
    expect(beoordeelHerkomst(achterProxy).ok).toBe(false);
    expect(
      beoordeelHerkomst(achterProxy, { extraOrigins: ["https://app.foodloapp.com/"] }).ok,
    ).toBe(true);
  });

  it("welke verzoeken gecontroleerd worden: muterend, behalve cron en Lovable-mail", () => {
    expect(vraagtHerkomstControle(req({}, "GET"))).toBe(false);
    expect(vraagtHerkomstControle(req({}, "HEAD"))).toBe(false);
    expect(vraagtHerkomstControle(req({}, "POST", "https://a.b/api/delen"))).toBe(true);
    expect(vraagtHerkomstControle(req({}, "DELETE", "https://a.b/iets"))).toBe(true);
    expect(vraagtHerkomstControle(req({}, "POST", "https://a.b/api/public/meldingen/run"))).toBe(
      false,
    );
    expect(
      vraagtHerkomstControle(req({}, "POST", "https://a.b/lovable/email/transactional/preview")),
    ).toBe(false);
  });

  it("deelmenu: het besturingssysteem (Sec-Fetch-Site none) mag, een vreemde site niet", () => {
    const delen = "https://app.foodloapp.com/api/delen";
    const o = optiesVoorPad("/api/delen");
    expect(beoordeelHerkomst(req({ "sec-fetch-site": "none" }, "POST", delen), o).ok).toBe(true);
    expect(
      beoordeelHerkomst(req({ "sec-fetch-site": "none", origin: "null" }, "POST", delen), o).ok,
    ).toBe(true);
    expect(
      beoordeelHerkomst(
        req({ "sec-fetch-site": "cross-site", origin: "https://kwaad.example" }, "POST", delen),
        o,
      ).ok,
    ).toBe(false);
    // Andere paden krijgen die uitzondering niet.
    expect(
      beoordeelHerkomst(req({ "sec-fetch-site": "none" }), optiesVoorPad("/api/iets")).ok,
    ).toBe(false);
  });

  it("src/start.ts hangt de controles in voor serverfuncties én andere routes", () => {
    const start = lees("src/start.ts");
    expect(start).toMatch(
      /requestMiddleware:\s*\[errorMiddleware, csrfMiddleware, herkomstMiddleware\]/,
    );
    expect(start).toContain("beoordeelHerkomst(ctx.request");
    expect(start).not.toContain("allowRequestsWithoutOriginCheck: true");
  });
});

describe("§4 statische bestanden", () => {
  it("public/_headers is gelijk aan de bron (node scripts/maak-headers-bestand.mjs)", () => {
    const bestand = lees("public/_headers");
    expect(bestand).toBe(statischHeadersBestand());
    // nitro voegt zijn eigen regels toe zolang er geen regel "/* " (met spatie) is.
    expect(bestand).not.toMatch(/^\/\* /m);
    expect(bestand).toContain("Content-Security-Policy: default-src 'self'; script-src 'self';");
  });

  it("geen inline scripts of event-handlers in statische HTML (zou de CSP breken)", () => {
    const html = readdirSync(path.join(ROOT, "public")).filter((f) => f.endsWith(".html"));
    expect(html.length).toBeGreaterThan(0);
    for (const f of html) {
      const tekst = lees(`public/${f}`);
      expect(tekst, f).not.toMatch(/\son[a-z]+\s*=/i);
      for (const m of tekst.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        expect(m[1], `${f}: inline script`).toMatch(/\bsrc=/);
      }
    }
  });

  it("service worker bewaart het offline-script en opent bij een melding alleen eigen paden", () => {
    const sw = lees("public/sw.js");
    expect(sw).toContain('const OFFLINE_JS = "/offline.js"');
    expect(sw).toMatch(/u\.origin === self\.location\.origin \? u\.pathname/);
  });

  it("security.txt (RFC 9116) en robots.txt voor privéschermen", () => {
    const sec = lees("public/.well-known/security.txt");
    expect(sec).toMatch(/^Contact: (mailto:|https:)/m);
    const verval = /^Expires: (.+)$/m.exec(sec)?.[1];
    expect(verval).toBeTruthy();
    expect(Date.parse(verval!)).toBeGreaterThan(Date.now());
    const robots = lees("public/robots.txt");
    for (const p of ["/beheer", "/partner", "/instellingen", "/api/"]) {
      expect(robots).toContain(`Disallow: ${p}`);
    }
  });
});
