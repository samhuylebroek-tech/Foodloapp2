/**
 * M10-E (DEEL 11) — Negatieve veiligheidstests die nog ontbraken:
 * 1. sleutelscan: een geplant geheim in "build-uitvoer" wordt gevonden (en nooit volledig getoond);
 *    de publieke anon-sleutel niet als fout;
 * 2. elke serverfunctie vraagt aanmelding (requireSupabaseAuth), op een korte, verklaarde lijst na;
 * 3. elke beheerfunctie roept de beheerbewaker (rol + tweede stap) aan, op één verklaarde uitzondering na;
 * 4. serverroutes: cron alleen met geheim, deel-ontvanger bewaart niets;
 * 5. geen servergeheim met VITE_-voorvoegsel (dat zou in de browserbundel belanden);
 * 6. foutlog: tokens, sleutels en e-mailadressen worden weggehaald (ook in factuurfouten, BUG-279).
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { schoonFouttekst } from "@/lib/log-schoon";
// @ts-expect-error — .mjs zonder typen
import { scanMappen, scanTekst } from "../../scripts/sleutel-scan.mjs";

const REPO = path.resolve(import.meta.dirname, "../..");
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (rol: string) =>
  `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ iss: "supabase", role: rol, ref: "nepnepnepnepnepnepne" })}.${"x".repeat(43)}`;

function bronbestanden(map: string): string[] {
  const uit: string[] = [];
  for (const n of readdirSync(map)) {
    const p = path.join(map, n);
    if (statSync(p).isDirectory()) uit.push(...bronbestanden(p));
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n)) uit.push(p);
  }
  return uit;
}

describe("1. sleutelscan van de build-uitvoer", () => {
  it("vindt geplante geheimen, toont ze nooit volledig, en laat de anon-sleutel door", () => {
    const map = mkdtempSync(path.join(tmpdir(), "scan-"));
    mkdirSync(path.join(map, "assets"));
    const service = jwt("service_role");
    const anon = jwt("anon");
    const sbGeheim = `sb_secret_${"A1b2C3d4".repeat(4)}`;
    const ant = `sk-ant-api03-${"Zz9".repeat(12)}`;
    writeFileSync(path.join(map, "assets", "a.js"), `const k="${service}";const p="${anon}";`);
    writeFileSync(path.join(map, "assets", "b.js"), `x="${sbGeheim}";y="${ant}";`);
    writeFileSync(
      path.join(map, "assets", "c.js"),
      `const cfg={SUPABASE_SERVICE_ROLE_KEY:"waarde-van-een-geheim-123"};`,
    );
    writeFileSync(path.join(map, "assets", "d.js"), `const naam="LOVABLE_API_KEY";`); // alleen een naam
    const { vondsten, aantalBestanden } = scanMappen([map]);
    expect(aantalBestanden).toBe(4);
    const fouten = vondsten.filter((v: { ernst: string }) => v.ernst === "FOUT");
    const namen = fouten.map((v: { naam: string }) => v.naam).sort();
    expect(namen).toEqual(
      [
        'JWT met rol "service_role"',
        "Anthropic-sleutel",
        "SUPABASE_SERVICE_ROLE_KEY met een waarde in de browserbundel",
        "Supabase sb_secret-sleutel",
      ].sort(),
    );
    expect(vondsten.some((v: { naam: string }) => /anon-JWT/.test(v.naam))).toBe(true);
    const tekst = JSON.stringify(vondsten);
    for (const g of [service, sbGeheim, ant, "waarde-van-een-geheim-123"])
      expect(tekst).not.toContain(g);

    const r = spawnSync(process.execPath, [path.join(REPO, "scripts/sleutel-scan.mjs"), map], {
      encoding: "utf8",
    });
    expect(r.status).toBe(1);
    expect(r.stdout).not.toContain(service);
    const schoon = mkdtempSync(path.join(tmpdir(), "scan-schoon-"));
    writeFileSync(path.join(schoon, "a.js"), `const p="${anon}";console.log("hallo");`);
    expect(
      spawnSync(process.execPath, [path.join(REPO, "scripts/sleutel-scan.mjs"), schoon]).status,
    ).toBe(0);
    expect(
      spawnSync(process.execPath, [
        path.join(REPO, "scripts/sleutel-scan.mjs"),
        path.join(map, "nee"),
      ]).status,
    ).toBe(2);
  });

  it("een servernaam in een serverbundel (geen browser) is geen fout", () => {
    expect(
      scanTekst(`process.env.X;const o={SUPABASE_SERVICE_ROLE_KEY:"abcdefghijklmnop"}`, {
        browser: false,
      }),
    ).toEqual([]);
  });
});

describe("2. serverfuncties vragen aanmelding", () => {
  // Bewust publiek, met reden (elke nieuwe uitzondering moet hier bijkomen en uitgelegd worden).
  const PUBLIEK: Record<string, string> = {
    translateTexts:
      "Ook het aanmeldscherm wordt vertaald; rem per IP/uur, cache, lang = taalcode (BUG-278).",
    vapidSleutel: "Publieke VAPID-sleutel voor pushmeldingen; is publiek per definitie.",
  };
  const fns: { bestand: string; naam: string; middleware: string }[] = [];
  for (const f of bronbestanden(path.join(REPO, "src"))) {
    const s = readFileSync(f, "utf8");
    for (const m of s.matchAll(
      /export const (\w+)\s*=\s*createServerFn\([^)]*\)([\s\S]*?)\.handler\(/g,
    ))
      fns.push({
        bestand: path.relative(REPO, f),
        naam: m[1]!,
        middleware: /\.middleware\(\[([^\]]*)\]/.exec(m[2]!)?.[1] ?? "",
      });
  }

  it("alle createServerFn-aanroepen zijn gevonden (geen andere vorm)", () => {
    const totaal = execFileSync(
      "grep",
      [
        "-rho",
        "--include=*.ts",
        "--include=*.tsx",
        "--exclude=*.test.ts",
        "createServerFn(",
        "src",
      ],
      { cwd: REPO, encoding: "utf8" },
    )
      .trim()
      .split("\n").length;
    expect(fns.length).toBe(totaal);
    expect(fns.length).toBeGreaterThan(100);
  });

  it("elke serverfunctie heeft requireSupabaseAuth, behalve de verklaarde publieke", () => {
    const zonder = fns.filter((f) => !/requireSupabaseAuth/.test(f.middleware)).map((f) => f.naam);
    expect(zonder.sort()).toEqual(Object.keys(PUBLIEK).sort());
  });
});

describe("3. beheerfuncties roepen de beheerbewaker aan", () => {
  const BESTANDEN = [
    "admin",
    "bcc",
    "monitoring",
    "moderatie",
    "meldingen-admin",
    "finance",
    "user-intelligence",
  ];
  const UITZONDERING: Record<string, string> = {
    mijnAdminProfiel:
      "Geeft alleen je EIGEN beheerprofiel terug (null voor een gewone gebruiker); geen gegevens van anderen.",
  };
  it("elke handler begint met bewaker(…) of poort(…) (rol + tweede stap op de server)", () => {
    const zonder: string[] = [];
    let aantal = 0;
    for (const b of BESTANDEN) {
      const s = readFileSync(path.join(REPO, `src/lib/${b}.functions.ts`), "utf8");
      for (const m of s.matchAll(
        /export const (\w+)\s*=\s*createServerFn[\s\S]*?\.handler\(([\s\S]*?)(?=\nexport const |\n\/\*\*|$)/g,
      )) {
        aantal++;
        if (!/\b(bewaker|poort)\(/.test(m[2]!.slice(0, 600)) && !UITZONDERING[m[1]!])
          zonder.push(`${b}:${m[1]}`);
      }
    }
    expect(zonder).toEqual([]);
    expect(aantal).toBeGreaterThan(90);
  });
});

describe("4. serverroutes", () => {
  it("de cronroute controleert het geheim in elke methode", () => {
    const s = readFileSync(path.join(REPO, "src/routes/api/public/meldingen.run.ts"), "utf8");
    const methodes = [...s.matchAll(/\b(GET|POST|PUT|DELETE|PATCH): async/g)].length;
    expect(methodes).toBeGreaterThan(0);
    expect([...s.matchAll(/authenticateCronRequest\(request\)/g)].length).toBe(methodes);
  });
  it("de deel-ontvanger bewaart niets en spreekt de databank niet aan", () => {
    const s = readFileSync(path.join(REPO, "src/routes/api/delen.ts"), "utf8");
    expect(s).not.toMatch(/supabase|\.from\(|insert\(|localStorage/);
    expect(s).toMatch(/MAX_BODY/);
  });
});

describe("5. geen servergeheim in de browserbundel via VITE_", () => {
  it("geen VITE_-variabele met SECRET/SERVICE_ROLE/PRIVATE/API_KEY in de broncode of .env.example-namen", () => {
    const verdacht = /VITE_[A-Z_]*(SECRET|SERVICE_ROLE|PRIVATE|API_KEY|TOKEN)[A-Z_]*/g;
    const treffers: string[] = [];
    for (const f of bronbestanden(path.join(REPO, "src")))
      for (const m of readFileSync(f, "utf8").matchAll(verdacht))
        treffers.push(`${path.relative(REPO, f)}: ${m[0]}`);
    expect(treffers).toEqual([]);
  });
});

describe("6. foutlog zonder gevoelige gegevens", () => {
  it("haalt tokens, sleutels, geheime parameters en e-mailadressen weg", () => {
    const t = jwt("authenticated");
    const in_ = `Fout bij https://x.test/cb#access_token=${t}&refresh_token=abc123def&type=x voor jan.peeters@voorbeeld.be — Authorization: Bearer ${t} key=AIza${"B".repeat(35)} sk-ant-${"q".repeat(30)}`;
    const uit = schoonFouttekst(in_);
    expect(uit).not.toContain(t);
    expect(uit).not.toContain("abc123def");
    expect(uit).not.toContain("jan.peeters@voorbeeld.be");
    expect(uit).not.toMatch(/AIza|sk-ant/);
    expect(uit).toContain("[e-mail]");
    expect(uit).toContain("https://x.test/cb");
    expect(schoonFouttekst("Kon recept niet bewaren (netwerk)")).toBe(
      "Kon recept niet bewaren (netwerk)",
    );
    expect(schoonFouttekst(undefined)).toBe("");
  });

  it("meldFout gebruikt de schoonmaak voor bericht, detail en pad", () => {
    const s = readFileSync(path.join(REPO, "src/lib/meten.ts"), "utf8");
    const blok = s.slice(s.indexOf("export async function meldFout"));
    expect(blok).toMatch(/bericht: schoonFouttekst\(/);
    expect(blok).toMatch(/detail: schoonFouttekst\(/);
    expect(blok).toMatch(/path: schoonFouttekst\(/);
  });

  it("BUG-279: een mislukte factuur logt geen rij-inhoud", async () => {
    const { voegFactuurIn } = await import("@/lib/betalen/factuurnummer");
    const fout = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = {
      from: () => ({
        select: () => ({
          like: () => ({
            order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
          }),
          gte: () => ({
            lt: () => ({
              order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
            }),
          }),
          ilike: () => ({
            order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
          }),
        }),
        insert: () =>
          Promise.resolve({
            error: {
              code: "23514",
              message: "new row violates check constraint (klant@voorbeeld.be)",
              details: "Failing row contains (Jan Peeters, Kerkstraat 1, klant@voorbeeld.be, 499)",
            },
          }),
      }),
    };
    const nr = await voegFactuurIn(db as never, { omschrijving: "Premium" });
    expect(nr).toBeNull();
    const gelogd = JSON.stringify(fout.mock.calls);
    fout.mockRestore();
    expect(gelogd).toContain("23514");
    expect(gelogd).not.toContain("Kerkstraat");
    expect(gelogd).not.toContain("klant@voorbeeld.be");
  });
});
