import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  hoogsteFactuurnummer,
  isUniekeBotsing,
  volgendFactuurnummer,
  voegFactuurIn,
} from "./factuurnummer";

/** Mini-databank: UNIQUE op nummer; `vertraag` laat twee aanvragen hetzelfde hoogste nummer lezen. */
function nepDb(start: string[], vertraag = false) {
  const nummers = [...start];
  let wacht: Promise<void> = Promise.resolve();
  let laat: () => void = () => undefined;
  if (vertraag) wacht = new Promise((r) => (laat = r));
  let lezers = 0;
  const db = {
    from: () => ({
      select: () => ({
        like: () => ({
          order: () => ({
            limit: async () => {
              const momentopname = nummers.map((nummer) => ({ nummer }));
              if (vertraag && ++lezers === 2) laat();
              if (vertraag && lezers <= 2) await wacht;
              return { data: momentopname, error: null };
            },
          }),
        }),
      }),
      insert: async (rij: { nummer: string }) => {
        if (nummers.includes(rij.nummer))
          return { error: { code: "23505", message: "duplicate key value" } };
        nummers.push(rij.nummer);
        return { error: null };
      },
    }),
  };
  return { db: db as unknown as SupabaseClient<any>, nummers };
}

describe("testfactuurnummers (S-09)", () => {
  it("begint elk jaar bij 0001", () => {
    expect(volgendFactuurnummer(null, 2026)).toBe("TEST-2026-0001");
    expect(volgendFactuurnummer("TEST-2025-0042", 2026)).toBe("TEST-2026-0001");
  });
  it("telt verder vanaf het hoogste nummer, niet vanaf het aantal (gewiste facturen)", () => {
    expect(volgendFactuurnummer("TEST-2026-0007", 2026)).toBe("TEST-2026-0008");
  });
  it("een botsing schuift één nummer op", () => {
    expect(volgendFactuurnummer("TEST-2026-0007", 2026, 1)).toBe("TEST-2026-0009");
  });
  it("vergelijkt numeriek, ook boven 9999", () => {
    expect(
      hoogsteFactuurnummer(["TEST-2026-9999", "TEST-2026-10000", "TEST-2025-20000"], 2026),
    ).toBe("TEST-2026-10000");
    expect(volgendFactuurnummer("TEST-2026-10000", 2026)).toBe("TEST-2026-10001");
    expect(hoogsteFactuurnummer(["rommel", null], 2026)).toBeNull();
  });
  it("herkent een UNIQUE-botsing", () => {
    expect(isUniekeBotsing({ code: "23505" })).toBe(true);
    expect(isUniekeBotsing({ message: "duplicate key value violates unique constraint" })).toBe(
      true,
    );
    expect(isUniekeBotsing({ code: "42501" })).toBe(false);
    expect(isUniekeBotsing(null)).toBe(false);
  });
  it("twee gelijktijdige aanvragen krijgen elk een eigen nummer", async () => {
    const jaar = new Date().getFullYear();
    const { db, nummers } = nepDb([`TEST-${jaar}-0003`], true);
    const [a, b] = await Promise.all([voegFactuurIn(db, {}), voegFactuurIn(db, {})]);
    expect(new Set([a, b]).size).toBe(2);
    expect([a, b].sort()).toEqual([`TEST-${jaar}-0004`, `TEST-${jaar}-0005`]);
    expect(nummers).toHaveLength(3);
  });
});
