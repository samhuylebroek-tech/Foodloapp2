import { describe, expect, it } from "vitest";
import { MAX_UITGEPAKT, pakUit } from "./inpakken";

async function pakIn(bytes: Uint8Array, soort: "deflate" | "deflate-raw") {
  const s = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream(soort));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

describe("pakUit (S-14: geen zipbom op de server)", () => {
  it("pakt gewone inhoud uit", async () => {
    const tekst = new TextEncoder().encode("Stoofvlees met frietjes\n1 kg rundvlees");
    const uit = await pakUit(await pakIn(tekst, "deflate"), "deflate");
    expect(new TextDecoder().decode(uit)).toBe("Stoofvlees met frietjes\n1 kg rundvlees");
  });
  it("stopt zodra de uitgepakte stroom te groot wordt", async () => {
    const nullen = new Uint8Array(5_000_000); // pakt in tot een paar kB
    const bom = await pakIn(nullen, "deflate-raw");
    expect(bom.length).toBeLessThan(50_000);
    await expect(pakUit(bom, "deflate-raw", 1_000_000)).rejects.toThrow("uitgepakt-te-groot");
    expect((await pakUit(bom, "deflate-raw", 6_000_000)).length).toBe(5_000_000);
  });
  it("standaardgrens ligt ruim boven een recept en ver onder een geheugenprobleem", () => {
    expect(MAX_UITGEPAKT).toBeGreaterThanOrEqual(10_000_000);
    expect(MAX_UITGEPAKT).toBeLessThanOrEqual(50_000_000);
  });
});
