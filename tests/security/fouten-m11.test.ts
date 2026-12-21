/**
 * M11 werkpunt 10 — geen interne details naar de browser (src/lib/beveiliging/fouten.ts) en de
 * afschermmiddleware staat als eerste rond elke serverfunctie (src/start.ts).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { beoordeelFout, maakFoutCode, veiligeFout } from "@/lib/beveiliging/fouten";

const geenLog = () => undefined;

describe("beoordeelFout: databank, netwerk en programmeerfouten zijn intern", () => {
  it.each([
    'new row violates row-level security policy for table "recipes"',
    'duplicate key value violates unique constraint "shares_owner_id_member_id_key"',
    'relation "public.rem_tellers" does not exist',
    "column recipes.geheim does not exist",
    "permission denied for function rem_neem",
    'insert or update on table "group_members" violates foreign key constraint "x_fkey"',
    'invalid input syntax for type uuid: "abc"',
    "value too long for type character varying(100)",
    'null value in column "user_id" of relation "recipes" violates not-null constraint',
    "Could not find the function public.zoek_gebruiker in the schema cache",
    "JSON object requested, multiple (or no) rows returned",
    "JWT expired",
    "PGRST116: geen rij",
    "Missing SUPABASE_SERVICE_ROLE_KEY",
    "connect ECONNREFUSED 127.0.0.1:5432",
    "fetch failed",
    "Cannot read properties of undefined (reading 'id')",
    "x.map is not a function",
    "Error: kapot\n    at handler (/app/src/lib/ai.functions.ts:120:5)",
    "fout in /home/app/node_modules/pkg/index.js",
    'syntax error at or near "SELECT"',
  ])("%j → intern", (boodschap) => {
    expect(beoordeelFout(new Error(boodschap)).intern).toBe(true);
  });

  it("PostgREST-foutobject (code/details/hint) is altijd intern, ook met onschuldige tekst", () => {
    expect(
      beoordeelFout({ code: "23505", message: "dubbel", details: null, hint: null }).intern,
    ).toBe(true);
    expect(beoordeelFout({ code: "PGRST202", message: "x" }).intern).toBe(true);
    expect(beoordeelFout({ message: "x", details: "Key (id)=(1) already exists." }).intern).toBe(
      true,
    );
  });

  it("programmeerfouten, Zod, lege en niet-object-fouten zijn intern", () => {
    expect(beoordeelFout(new TypeError("iets")).intern).toBe(true);
    expect(beoordeelFout(new RangeError("iets")).intern).toBe(true);
    const zod = Object.assign(new Error('[{"path":["titel"]}]'), { name: "ZodError" });
    expect(beoordeelFout(zod)).toEqual({ intern: true, reden: "invoer" });
    expect(beoordeelFout(new Error("")).intern).toBe(true);
    expect(beoordeelFout("tekst").intern).toBe(true);
    expect(beoordeelFout(null).intern).toBe(true);
    expect(beoordeelFout(new Error("a".repeat(401))).intern).toBe(true);
  });

  it.each([
    "Je hebt het voorbije uur al veel links ingelezen. Probeer het straks opnieuw.",
    "De slimme functies zijn tijdelijk niet beschikbaar. Probeer het later opnieuw.",
    "Deze link is geen webpagina.",
    "Je bent niet aangemeld.",
    "Alleen beheerders mogen dit.",
    "Dit recept bestaat niet meer.",
    "Je tegoed is op. Kies een abonnement of wacht tot volgende maand.",
  ])("eigen boodschap %j gaat ongewijzigd door", (boodschap) => {
    const f = new Error(boodschap);
    expect(beoordeelFout(f).intern).toBe(false);
    expect(veiligeFout(f, geenLog)).toBe(f);
  });
});

describe("veiligeFout", () => {
  it("vervangt een interne fout door een algemene boodschap met foutcode en logt dezelfde code", () => {
    const logs: string[] = [];
    const uit = veiligeFout(
      new Error('new row violates row-level security policy for table "recipes"'),
      (r) => logs.push(r),
    ) as Error;
    expect(uit).toBeInstanceOf(Error);
    expect(uit.message).toMatch(
      /^Er ging iets mis\. Probeer het opnieuw\. \(foutcode F-[0-9a-f]{12}\)$/,
    );
    expect(uit.message).not.toMatch(/recipes|policy|row-level/);
    expect(uit.stack).toBe("");
    const code = /F-[0-9a-f]{12}/.exec(uit.message)![0];
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain(code);
  });

  it("ongeldige invoer krijgt een begrijpelijke boodschap zonder schemadetails", () => {
    const zod = Object.assign(new Error('[{"code":"too_big","path":["geheimVeld"]}]'), {
      name: "ZodError",
    });
    const uit = veiligeFout(zod, geenLog) as Error;
    expect(uit.message).toMatch(/^Wat je invulde, klopt niet helemaal/);
    expect(uit.message).not.toContain("geheimVeld");
  });

  it("foutcodes zijn uniek en hebben de vorm F-<12 hex>", () => {
    const codes = new Set(Array.from({ length: 200 }, () => maakFoutCode()));
    expect(codes.size).toBe(200);
    for (const c of codes) expect(c).toMatch(/^F-[0-9a-f]{12}$/);
  });
});

describe("src/start.ts: afscherming staat als eerste rond elke serverfunctie", () => {
  const start = readFileSync(path.resolve(__dirname, "../../src/start.ts"), "utf8");
  it("foutAfschermMiddleware is de eerste functionMiddleware", () => {
    expect(start).toMatch(/functionMiddleware:\s*\[\s*foutAfschermMiddleware\s*,/);
  });
  it("doorverwijzingen, 'niet gevonden' en Responses worden niet aangeraakt", () => {
    expect(start).toMatch(
      /fout instanceof Response \|\| isRedirect\(fout\) \|\| isNotFound\(fout\)/,
    );
  });
});

describe("eigen foutteksten in serverfuncties worden niet per ongeluk afgeschermd", () => {
  // Elke letterlijke `throw new Error("…")` in serverfuncties moet als eigen boodschap doorgaan:
  // anders ziet de gebruiker een algemene fout waar een duidelijke uitleg bedoeld was.
  const wortel = path.resolve(__dirname, "../../src");
  const bestanden: string[] = [];
  const loop = (map: string) => {
    for (const n of readdirSync(map)) {
      const p = path.join(map, n);
      if (statSync(p).isDirectory()) loop(p);
      else if (/\.(functions|server)\.ts$/.test(n)) bestanden.push(p);
    }
  };
  loop(wortel);
  const teksten = bestanden.flatMap((b) =>
    [...readFileSync(b, "utf8").matchAll(/throw new Error\(\s*"([^"\\]{3,})"\s*\)/g)].map((m) => [
      path.relative(wortel, b),
      m[1]!,
    ]),
  );
  it("er zijn zulke teksten (de scan werkt)", () => {
    expect(teksten.length).toBeGreaterThan(20);
  });
  it("geen enkele eigen tekst wordt als intern gezien", () => {
    const fout = teksten.filter(([, t]) => beoordeelFout(new Error(t)).intern);
    expect(fout).toEqual([]);
  });
});
