// M9 C-09 (BUG-095): de server dwingt de tweede stap (aal2) af voor beheerfuncties, achter de
// bestaande schakelaar. Standaard blijft alles zoals nu (uit); aanzetten kan alleen strenger.
// Geen netwerk: de databank is nagebootst.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => {
  const keten = {
    select: () => keten,
    eq: () => keten,
    gte: () => Promise.resolve({ count: 0, data: [], error: null }),
    insert: () => Promise.resolve({ error: null }),
  };
  return { supabaseAdmin: { from: () => keten } };
});
vi.mock("@/lib/admin-headers.server", () => ({ verzoekInfo: () => ({ ip: null, ua: null }) }));

import { bewaker, EIGENAAR_ID, MFA_MELDING } from "./admin.functions";
import { MFA_AFDWINGEN, mfaAfdwingen } from "./mfa-beleid";

function context(aal: string | undefined, mfa_required = true) {
  const rij = {
    user_id: EIGENAAR_ID,
    role: "super_admin",
    active: true,
    can_view_private_content: false,
    note: "",
    read_only: false,
    mfa_required,
  };
  const keten = {
    select: () => keten,
    eq: () => keten,
    maybeSingle: () => Promise.resolve({ data: rij, error: null }),
  };
  return { userId: EIGENAAR_ID, claims: aal ? { aal } : {}, supabase: { from: () => keten } };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("schakelaar mfaAfdwingen", () => {
  it("staat aan sinds het akkoord van de eigenaar (21 dec 2026); geen omgevingswaarde maakt hem losser", () => {
    expect(MFA_AFDWINGEN).toBe(true);
    expect(mfaAfdwingen({})).toBe(true);
    expect(mfaAfdwingen(undefined)).toBe(true);
    expect(mfaAfdwingen({ FOODLO_MFA_AFDWINGEN: "1" })).toBe(true);
    expect(mfaAfdwingen({ FOODLO_MFA_AFDWINGEN: "uit" })).toBe(true);
    expect(mfaAfdwingen({ FOODLO_MFA_AFDWINGEN: "" })).toBe(true);
    expect(mfaAfdwingen({ FOODLO_MFA_AFDWINGEN: "aan" })).toBe(true);
  });
});

describe("bewaker: tweede stap op de server", () => {
  it("standaard (aan): aal1 met mfa_required wordt geweigerd, ook zonder omgevingsvariabele", async () => {
    await expect(bewaker(context("aal1") as never, "dashboard.view")).rejects.toThrow(MFA_MELDING);
    await expect(bewaker(context(undefined) as never, "users.manage")).rejects.toThrow(MFA_MELDING);
  });

  it("een omgevingswaarde 'uit' zet het niet af", async () => {
    vi.stubEnv("FOODLO_MFA_AFDWINGEN", "uit");
    await expect(bewaker(context("aal1") as never, "dashboard.view")).rejects.toThrow(MFA_MELDING);
  });

  it("aan: weigert een sessie zonder tweede stap (aal1 of geen aal)", async () => {
    vi.stubEnv("FOODLO_MFA_AFDWINGEN", "aan");
    await expect(bewaker(context("aal1") as never, "dashboard.view")).rejects.toThrow(MFA_MELDING);
    await expect(bewaker(context(undefined) as never, "users.manage")).rejects.toThrow(MFA_MELDING);
  });

  it("aan: laat aal2 door, en wie geen 2FA-plicht heeft (eigenaar niet buitengesloten)", async () => {
    vi.stubEnv("FOODLO_MFA_AFDWINGEN", "aan");
    await expect(bewaker(context("aal2") as never, "dashboard.view")).resolves.toBeTruthy();
    await expect(bewaker(context("aal1", false) as never, "dashboard.view")).resolves.toBeTruthy();
  });

  it("niet-eigenaar krijgt nooit toegang, ook niet met aal2", async () => {
    const c = { ...context("aal2"), userId: "11111111-1111-4111-8111-111111111111" };
    await expect(bewaker(c as never, "dashboard.view")).rejects.toThrow(/Geen toegang/);
  });
});

describe("elke beheerfunctie loopt langs de bewaker", () => {
  // Alleen het eigen profiel lezen (voor het scherm "Tweede stap") mag zonder bewaker: het
  // controleert zelf de eigenaar en geeft enkel terug of 2FA in orde is.
  const UITZONDERING = new Set(["mijnAdminProfiel"]);
  const bestanden = [
    "admin.functions.ts",
    "bcc.functions.ts",
    "meldingen-admin.functions.ts",
    "moderatie.functions.ts",
  ];
  for (const bestand of bestanden) {
    it(bestand, () => {
      const tekst = readFileSync(join(import.meta.dirname, bestand), "utf8");
      const blokken = tekst.split(/export const (\w+) = createServerFn/).slice(1);
      expect(blokken.length).toBeGreaterThan(0);
      for (let i = 0; i < blokken.length; i += 2) {
        const naam = blokken[i]!;
        const inhoud = blokken[i + 1]!;
        if (UITZONDERING.has(naam)) continue;
        expect(/\bbewaker\(|\bpoort\(/.test(inhoud), `${bestand}: ${naam}`).toBe(true);
      }
    });
  }
});
