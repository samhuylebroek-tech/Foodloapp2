/**
 * M11 — gedeelde rem (src/lib/beveiliging/rem.ts): databank eerst, anders geheugen.
 */
import { describe, expect, it, vi } from "vitest";
import { GedeeldVenster, hashSleutel, type RemDatabank } from "@/lib/beveiliging/rem";

describe("hashSleutel", () => {
  it("geeft een vaste SHA-256 hex terug en lekt de invoer niet", async () => {
    const h = await hashSleutel("203.0.113.7");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(await hashSleutel("203.0.113.7"));
    expect(h).not.toBe(await hashSleutel("203.0.113.8"));
    expect(h).not.toContain("203");
  });

  it("met een geheim is het een HMAC: zonder het geheim niet na te rekenen", async () => {
    const zonder = await hashSleutel("203.0.113.7", "");
    const met = await hashSleutel("203.0.113.7", "geheim-a");
    expect(met).toMatch(/^[0-9a-f]{64}$/);
    expect(met).not.toBe(zonder);
    expect(met).not.toBe(await hashSleutel("203.0.113.7", "geheim-b"));
    expect(met).toBe(await hashSleutel("203.0.113.7", "geheim-a"));
  });
});

describe("GedeeldVenster", () => {
  it("valt terug op het geheugen als de databank niets weet", async () => {
    const db: RemDatabank = vi.fn(async () => null);
    const v = new GedeeldVenster("t", 2, 60_000, db, () => 1000);
    expect(await v.neemMetBron("a")).toEqual({ toegestaan: true, bron: "geheugen" });
    expect(await v.neem("a")).toBe(true);
    expect(await v.neem("a")).toBe(false);
    expect(await v.neem("b")).toBe(true);
  });

  it("volgt het oordeel van de databank en stuurt alleen een hash met soort", async () => {
    const oproepen: [string, number, number][] = [];
    const db: RemDatabank = async (s, m, sec) => {
      oproepen.push([s, m, sec]);
      return oproepen.length <= 1;
    };
    const v = new GedeeldVenster("vertaal-ip", 5, 3_600_000, db);
    expect(await v.neemMetBron("198.51.100.1")).toEqual({ toegestaan: true, bron: "databank" });
    expect(await v.neem("198.51.100.1")).toBe(false);
    expect(oproepen[0]![0]).toMatch(/^vertaal-ip:[0-9a-f]{64}$/);
    expect(oproepen[0]![0]).not.toContain("198.51");
    expect(oproepen[0]![1]).toBe(5);
    expect(oproepen[0]![2]).toBe(3600);
  });

  it("blijft remmen in het geheugen als de databank halverwege wegvalt", async () => {
    let beschikbaar = true;
    const db: RemDatabank = async () => (beschikbaar ? true : null);
    const v = new GedeeldVenster("t", 2, 60_000, db, () => 5000);
    expect(await v.neem("x")).toBe(true);
    expect(await v.neem("x")).toBe(true);
    beschikbaar = false;
    expect(await v.neemMetBron("x")).toEqual({ toegestaan: false, bron: "geheugen" });
  });

  it("een venster korter dan 1 s wordt minstens 1 s in de databank", async () => {
    let sec = 0;
    const v = new GedeeldVenster("t", 1, 10, async (_s, _m, s) => ((sec = s), true));
    await v.neem("k");
    expect(sec).toBe(1);
  });
});
