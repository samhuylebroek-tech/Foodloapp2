import { describe, expect, it } from "vitest";
import { datumNl } from "./datum-nl";

describe("datumNl", () => {
  it("toont een geldige datum in nl-BE", () => {
    const d = "2026-12-21T10:30:00";
    const verwacht = new Date(d);
    expect(datumNl(d)).toBe(verwacht.toLocaleDateString("nl-BE"));
    expect(datumNl(d, true)).toBe(verwacht.toLocaleString("nl-BE"));
  });
  it.each([null, undefined, "", "geen datum", Number.NaN])(
    "geeft — bij %s (nooit 'Invalid Date')",
    (v) => {
      expect(datumNl(v as never)).toBe("—");
      expect(datumNl(v as never, true)).toBe("—");
    },
  );
});
