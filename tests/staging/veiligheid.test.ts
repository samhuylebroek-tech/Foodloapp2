import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUNDEL_STAGING_GO,
  controleerApi,
  controleerNietProductie,
  controleerProjectnaam,
  controleerRapportPad,
  controleerRef,
  productieRefs,
  schemaVerschil,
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
});
