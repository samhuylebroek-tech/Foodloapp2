import { describe, expect, it } from "vitest";
import { groeiendeHoogte } from "./button";

describe("groeiendeHoogte (M7, tekst tot 200 %)", () => {
  it("maakt van een vaste hoogte een minimale hoogte", () => {
    expect(groeiendeHoogte("h-12 border-2 text-base")).toBe("min-h-12 border-2 text-base");
    expect(groeiendeHoogte("w-full h-14")).toBe("w-full min-h-14");
    expect(groeiendeHoogte("h-[3.25rem] px-4")).toBe("min-h-[3.25rem] px-4");
    expect(groeiendeHoogte("h-11.5")).toBe("min-h-11.5");
  });
  it("laat andere klassen en varianten ongemoeid", () => {
    expect(groeiendeHoogte("h-auto min-h-0 md:h-12 size-12 min-h-14")).toBe(
      "h-auto min-h-0 md:h-12 size-12 min-h-14",
    );
    expect(groeiendeHoogte(undefined)).toBeUndefined();
  });
});
