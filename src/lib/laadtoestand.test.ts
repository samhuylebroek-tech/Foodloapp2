import { describe, expect, it } from "vitest";
import { laadToestand } from "./laadtoestand";

describe("laadToestand", () => {
  it("toont bestaande gegevens altijd, ook offline of na een fout", () => {
    expect(laadToestand({ data: [], isError: true, fetchStatus: "paused" })).toBe("klaar");
  });
  it("zonder gegevens: fout gaat voor offline", () => {
    expect(laadToestand({ isError: true, fetchStatus: "idle" })).toBe("fout");
  });
  it("gepauzeerd zonder gegevens is offline, niet eindeloos laden", () => {
    expect(laadToestand({ isError: false, fetchStatus: "paused" })).toBe("offline");
  });
  it("bezig met ophalen is laden", () => {
    expect(laadToestand({ isError: false, fetchStatus: "fetching" })).toBe("laden");
  });
  it("uitgeschakelde vraag zonder gegevens (niet nodig) blijft niet laden", () => {
    expect(laadToestand({ isError: false, fetchStatus: "idle" })).toBe("klaar");
  });
});
