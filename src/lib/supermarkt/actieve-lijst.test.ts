// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { kiesLijst, leesActieveLijst, zetActieveLijst } from "./actieve-lijst";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const G = "aaaaaaaa-0000-4000-8000-000000000002";
const lijsten = [{ id: A }, { id: G, group_id: "g" }];

describe("actieve lijst (D-08, BUG-243)", () => {
  beforeEach(() => window.localStorage.clear());
  it("mandje zonder ?lijst neemt de actieve lijst, niet de eerste", () => {
    expect(kiesLijst(lijsten, { actief: G })).toBe(G);
    expect(kiesLijst(lijsten, {})).toBe(A);
    expect(kiesLijst(lijsten, { gevraagd: A, actief: G })).toBe(A);
    expect(kiesLijst(lijsten, { actief: "bbbbbbbb-0000-4000-8000-000000000009" })).toBe(A);
    expect(kiesLijst(lijsten, { voorkeurGezin: true })).toBe(G);
    expect(kiesLijst([], {})).toBeNull();
  });
  it("per gebruiker onthouden; onzin wordt genegeerd", () => {
    zetActieveLijst("u1", G);
    expect(leesActieveLijst("u1")).toBe(G);
    expect(leesActieveLijst("u2")).toBeNull();
    window.localStorage.setItem("foodlo:actieve-lijst:u3", "<script>");
    expect(leesActieveLijst("u3")).toBeNull();
    zetActieveLijst("u1", null);
    expect(leesActieveLijst("u1")).toBeNull();
  });
});
