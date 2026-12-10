import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BASISLIJN,
  BEWUSTE_RESTEN,
  BUNDEL_STAGING_GO,
  basisControles,
  bundelBestanden,
  controleerBevestiging,
  controleerGeenProductieNaam,
  controleerGeenProductieUrl,
  controleerApi,
  controleerLeeg,
  controleerNietProductie,
  controleerProjectnaam,
  controleerRapportPad,
  controleerRef,
  opbouwBestanden,
  productieRefs,
  schemaVerschil,
  tabelNamen,
  verberg,
} from "../../scripts/staging/veiligheid.mjs";

describe("staging-veiligheid", () => {
  it("vraagt altijd een geldige projectref", () => {
    expect(controleerRef(undefined)).toMatch(/verplicht/);
    expect(controleerRef("ABC")).toMatch(/Ongeldige/);
    expect(controleerRef("abcdefghijklmnopqrst")).toBeNull();
  });

  it("leest productierefs uit de configuratie en weigert ze", () => {
    const repo = mkdtempSync(path.join(tmpdir(), "repo-"));
    mkdirSync(path.join(repo, "supabase"));
    writeFileSync(path.join(repo, "supabase/config.toml"), 'project_id = "prodprodprodprodprod"\n');
    writeFileSync(
      path.join(repo, ".env.example"),
      'VITE_SUPABASE_URL="https://anderprodanderprodan.supabase.co"\n',
    );
    const refs = productieRefs(repo);
    expect([...refs].sort()).toEqual(["anderprodanderprodan", "prodprodprodprodprod"]);
    expect(controleerNietProductie("prodprodprodprodprod", refs)).toMatch(/productieproject/);
    expect(controleerNietProductie("stagingstagingstagin", refs)).toBeNull();
  });

  it("alleen projecten met 'staging' in de naam", () => {
    expect(controleerProjectnaam("foodlo")).toMatch(/staging/);
    expect(controleerProjectnaam(undefined)).toMatch(/staging/);
    expect(controleerProjectnaam("Foodlo Staging")).toBeNull();
  });

  it("alleen de echte API of een lokale nep-API", () => {
    expect(controleerApi("https://api.supabase.com")).toBeNull();
    expect(controleerApi("http://127.0.0.1:5000")).toBeNull();
    expect(controleerApi("https://api.supabase.com.evil.test")).toMatch(/Geweigerd/);
    expect(controleerApi("http://10.0.0.1:80")).toMatch(/Geweigerd/);
  });

  it("het rapport komt nooit in de repository", () => {
    const repo = mkdtempSync(path.join(tmpdir(), "repo-"));
    mkdirSync(path.join(repo, "docs"));
    expect(controleerRapportPad(path.join(repo, "docs/r.md"), repo)).toMatch(/buiten/);
    expect(controleerRapportPad(path.join(repo, "r.md"), repo)).toMatch(/buiten/);
    expect(controleerRapportPad(path.join(tmpdir(), "r.md"), repo)).toBeNull();
  });

  it("verbergt het token overal", () => {
    expect(verberg("fout met sbp_geheim123 erin; sbp_geheim123", "sbp_geheim123")).toBe(
      "fout met *** erin; ***",
    );
    expect(verberg("niets", "")).toBe("niets");
  });

  it("schemaverschil en vaste volgorde 0009 → 0010 → 0027", () => {
    expect(schemaVerschil(["a", "b"], ["b", "c"])).toEqual({ weg: ["a"], erbij: ["c"] });
    expect(BUNDEL_STAGING_GO.map((b: string) => b.slice(0, 4))).toEqual(["0009", "0010", "0027"]);
  });

  it("M8: opbouwvolgorde voor een leeg project", () => {
    const repo = path.resolve(__dirname, "../..");
    const b = opbouwBestanden(repo);
    const i = (re: RegExp) => b.findIndex((x: string) => re.test(x));
    expect(b[0]).toBe("scripts/staging/basis/00-supabase-aanvulling.sql");
    expect(i(/^supabase\/migrations\//)).toBe(1);
    expect(i(/10-inspiratie-tabellen/)).toBeGreaterThan(i(/^supabase\/migrations\//));
    expect(i(/^drizzle\/migrations\//)).toBeGreaterThan(i(/10-inspiratie-tabellen/));
    expect(b.at(-2)).toBe(BASISLIJN);
    expect(b.at(-1)).toBe("scripts/staging/basis/90-opslag-buckets.sql");
    // Gesorteerd binnen elke map; geen voorstellen buiten 0002a (die komen in de bundel).
    const dri = b.filter((x: string) => x.startsWith("drizzle/"));
    expect(dri).toEqual([...dri].sort());
    expect(b.filter((x: string) => x.includes("migratie-voorstel"))).toEqual([BASISLIJN]);
  });

  it("M8: tabelnamen uit CREATE TABLE (alleen public)", () => {
    const sql = `-- create table public.niet_dit (x int);
      CREATE TABLE public.a (id int); create table if not exists "b" (id int);
      CREATE TABLE auth.c (id int); create table storage.d (id int);`;
    expect([...tabelNamen(sql)].sort()).toEqual(["a", "b"]);
  });

  it("M8: alleen een leeg project mag opgebouwd worden", () => {
    expect(controleerLeeg({ tabellen: 0, functies: 0, bucket: 0 })).toBeNull();
    expect(controleerLeeg({ tabellen: 3, functies: 0, bucket: 0 })).toMatch(/niet leeg/);
    expect(controleerLeeg({ tabellen: 0, functies: 1, bucket: 0 })).toMatch(/niet leeg/);
    expect(controleerLeeg({ tabellen: 0, functies: 0, bucket: 1 })).toMatch(/niet leeg/);
    expect(controleerLeeg(undefined)).toMatch(/Geweigerd/);
  });

  it("M8: basiscontroles noemen de verwachte tabellen", () => {
    const c = basisControles(new Set(["recipes", "groups"]));
    expect(c).toHaveLength(6);
    expect(c[0].sql).toContain("'groups','recipes'");
    expect(c[0].ok([])).toBe(true);
    expect(c[0].ok([{ ontbreekt: "groups" }])).toBe(false);
  });

  it("M10-E: volledige reeks = elk voorstel op nummer, zonder 0002a, elk met een .down", () => {
    const repo = path.resolve(import.meta.dirname, "../..");
    const reeks = bundelBestanden("volledige-reeks", repo);
    const nrs = reeks.map((n: string) => n.slice(0, n.indexOf("_")));
    expect(nrs[0]).toBe("0001");
    expect(nrs).toContain("0003b");
    expect(nrs.indexOf("0003b")).toBe(nrs.indexOf("0003") + 1);
    expect(nrs).not.toContain("0002a");
    expect(nrs.indexOf("0036")).toBeGreaterThan(nrs.indexOf("0029"));
    expect([...nrs].sort()).toEqual(nrs);
    expect(bundelBestanden("staging-go", repo)).toEqual(BUNDEL_STAGING_GO);
    expect(() => bundelBestanden("alles-snel", repo)).toThrow(/Onbekende bundel/);
  });

  it("M10-E: bevestiging, productienaam en productie-adres uit de omgeving", () => {
    expect(controleerBevestiging("abcdefghijklmnopqrst", undefined)).toMatch(/--bevestig/);
    expect(controleerBevestiging("abcdefghijklmnopqrst", "abcdefghijklmnopqrsx")).toMatch(
      /Geweigerd/,
    );
    expect(controleerBevestiging("abcdefghijklmnopqrst", "abcdefghijklmnopqrst")).toBeNull();
    expect(controleerGeenProductieNaam("foodlo-staging")).toBeNull();
    expect(controleerGeenProductieNaam("foodlo-staging-prod")).toMatch(/productie/);
    expect(controleerGeenProductieNaam("Foodlo LIVE staging")).toMatch(/productie/);
    const ref = "abcdefghijklmnopqrst";
    expect(controleerGeenProductieUrl(ref, {})).toBeNull();
    expect(
      controleerGeenProductieUrl(ref, {
        SUPABASE_URL: "https://andersandersandersand.supabase.co",
      }),
    ).toBeNull();
    const fout = controleerGeenProductieUrl(ref, {
      DATABASE_URL: `postgresql://postgres:geheim@db.${ref}.supabase.co:5432/postgres`,
    });
    expect(fout).toMatch(/DATABASE_URL/);
    expect(fout).not.toMatch(/geheim|supabase\.co/);
    expect(BEWUSTE_RESTEN["staging-go"]).toEqual([]);
  });
});
