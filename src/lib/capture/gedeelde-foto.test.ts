/**
 * A-056 (M6) — gedeelde foto ophalen uit de cache van het toestel, en meteen wissen.
 */
import { describe, expect, it } from "vitest";
import {
  GEDEELD_CACHE,
  GEDEELD_PAD,
  haalGedeeldeFotos,
  haalGedeeldeFotosEenmaal,
  isGedeeldId,
} from "./gedeelde-foto";

function nepCaches(inhoud: Record<string, Response>) {
  const kaart = new Map(Object.entries(inhoud));
  const geopend: string[] = [];
  const cache = {
    keys: async () => [...kaart.keys()].map((url) => ({ url: `https://foodlo.test${url}` })),
    match: async (r: { url: string } | string) =>
      kaart.get(new URL(typeof r === "string" ? r : r.url, "https://foodlo.test").pathname),
    delete: async (r: { url: string } | string) =>
      kaart.delete(new URL(typeof r === "string" ? r : r.url, "https://foodlo.test").pathname),
  };
  return {
    kaart,
    geopend,
    opslag: {
      open: async (naam: string) => {
        geopend.push(naam);
        return cache;
      },
    },
  };
}

const foto = (tekst: string, naam: string) =>
  new Response(new Blob([tekst], { type: "image/jpeg" }), {
    headers: { "content-type": "image/jpeg", "x-foodlo-naam": encodeURIComponent(naam) },
  });

describe("gedeelde foto (A-056)", () => {
  it("alleen korte ids van letters en cijfers", () => {
    expect(isGedeeldId("lq3x9abc12")).toBe(true);
    expect(isGedeeldId("../geheim")).toBe(false);
    expect(isGedeeldId("")).toBe(false);
    expect(isGedeeldId(42)).toBe(false);
  });

  it("haalt de foto's in volgorde op, met naam, en wist ze", async () => {
    const n = nepCaches({
      [`${GEDEELD_PAD}abcd1234/1`]: foto("twee", "bladzijde 2.jpg"),
      [`${GEDEELD_PAD}abcd1234/0`]: foto("een", "bladzijde 1.jpg"),
      [`${GEDEELD_PAD}anders99/0`]: foto("ander", "x.jpg"),
    });
    const fotos = await haalGedeeldeFotos("abcd1234", n.opslag);
    expect(n.geopend).toEqual([GEDEELD_CACHE]);
    expect(fotos.map((f) => f.name)).toEqual(["bladzijde 1.jpg", "bladzijde 2.jpg"]);
    expect(await fotos[0]!.text()).toBe("een");
    expect(fotos[0]!.type).toBe("image/jpeg");
    // Gewist; een andere deelactie blijft staan (die ruimt de service worker op).
    expect([...n.kaart.keys()]).toEqual([`${GEDEELD_PAD}anders99/0`]);
  });

  it("niets meer (al opgehaald of te oud) of geen cache: lege lijst", async () => {
    expect(await haalGedeeldeFotos("abcd1234", nepCaches({}).opslag)).toEqual([]);
    expect(await haalGedeeldeFotos("abcd1234", undefined)).toEqual([]);
    expect(await haalGedeeldeFotos("../x", nepCaches({}).opslag)).toEqual([]);
  });

  it("hoogstens 4 foto's", async () => {
    const inhoud: Record<string, Response> = {};
    for (let i = 0; i < 6; i++) inhoud[`${GEDEELD_PAD}veel0001/${i}`] = foto(String(i), `${i}.jpg`);
    const fotos = await haalGedeeldeFotos("veel0001", nepCaches(inhoud).opslag);
    expect(fotos).toHaveLength(4);
  });

  it("eenmaal per id: twee keer vragen geeft dezelfde belofte", () => {
    const a = haalGedeeldeFotosEenmaal("zelfde01");
    expect(haalGedeeldeFotosEenmaal("zelfde01")).toBe(a);
  });
});
