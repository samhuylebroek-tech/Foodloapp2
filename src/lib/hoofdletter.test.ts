import { describe, expect, it } from "vitest";
import { hoofdletter } from "./hoofdletter";

describe("hoofdletter", () => {
  it("maakt alleen de eerste letter groot: maand blijft klein", () => {
    expect(hoofdletter("donderdag 10 december")).toBe("Donderdag 10 december");
  });
  it("laat lege tekst en cijfers ongemoeid", () => {
    expect(hoofdletter("")).toBe("");
    expect(hoofdletter("10 december")).toBe("10 december");
  });
  it("laat de rest van de tekst ongemoeid", () => {
    expect(hoofdletter("ma 7 · avondeten")).toBe("Ma 7 · avondeten");
    expect(hoofdletter("Vandaag")).toBe("Vandaag");
  });
  it("werkt met een accent", () => {
    expect(hoofdletter("ééntje")).toBe("Ééntje");
  });
});
