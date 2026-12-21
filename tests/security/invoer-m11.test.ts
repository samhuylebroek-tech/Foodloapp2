/**
 * M11 — XSS via links, open redirects en uploads. Faalt op de code van b0f3fc0
 * (modules bestonden niet; hrefs gingen ongefilterd naar het scherm; uploads keken alleen
 * naar het opgegeven type, waardoor SVG en "HTML met .jpg" doorgingen; kleine foto's hielden
 * hun EXIF/GPS).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { veiligeExterneLink, veiligeHref, veiligInternPad } from "@/lib/beveiliging/veilige-link";
import {
  controleerFoto,
  herkenBeeldType,
  MAX_FOTO_BYTES,
  OngeldigeFotoFout,
  typeKlopt,
} from "@/lib/beveiliging/upload";

const ROOT = path.resolve(import.meta.dirname, "../..");
const lees = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

function alleBestanden(map: string, uit: string[] = []): string[] {
  for (const naam of readdirSync(map)) {
    const vol = path.join(map, naam);
    if (statSync(vol).isDirectory()) alleBestanden(vol, uit);
    else if (/\.tsx$/.test(naam) && !/\.test\./.test(naam)) uit.push(vol);
  }
  return uit;
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49]);
const WEBP = new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ");
const GIF = new TextEncoder().encode("GIF89a\u0001\u0000\u0001\u0000\u0000\u0000");
const HEIC = new Uint8Array([0, 0, 0, 0x18, ...new TextEncoder().encode("ftypheic"), 0, 0, 0, 0]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">');
const HTML = new TextEncoder().encode("<!doctype html><script>alert(1)</script>");
const PDF = new TextEncoder().encode("%PDF-1.7\n%âãÏÓ\n1 0 obj");

describe("veiligeHref / veiligeExterneLink — geen javascript:, data:, vbscript: …", () => {
  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\u0000script:alert(1)",
    "java\tscript:alert(1)",
    "\u200Bjavascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "blob:https://app.foodloapp.com/123",
    "file:///etc/passwd",
    "//kwaad.example/pad",
    "/\\kwaad.example",
    "https://gebruiker:wachtwoord@site.be/",
    "mailto:a@b.be",
    "",
    "geen link",
  ])("externe link %j → geen href", (ruw) => {
    expect(veiligeExterneLink(ruw)).toBeUndefined();
  });

  it("gewone links blijven werken", () => {
    expect(veiligeExterneLink("https://www.instagram.com/kok")).toBe(
      "https://www.instagram.com/kok",
    );
    expect(veiligeExterneLink("http://recepten.be/a?b=1#c")).toBe("http://recepten.be/a?b=1#c");
    expect(veiligeHref("/recepten/1")).toBe("/recepten/1");
    expect(veiligeHref("mailto:hallo@foodloapp.com", { contact: true })).toBe(
      "mailto:hallo@foodloapp.com",
    );
    expect(veiligeHref("tel:+3212345678", { contact: true })).toBe("tel:+3212345678");
    expect(veiligeExterneLink(null)).toBeUndefined();
    expect(veiligeExterneLink(42)).toBeUndefined();
  });

  it("elke dynamische href in de schermen loopt via veilige-link (of is een vaste eigen link)", () => {
    const toegestaan = new Set([
      // Eigen, vaste adressen (geen gebruikersinvoer):
      "src/lib/email-templates/nieuwe-gebruiker.tsx:href={profielUrl}",
      "src/routes/instellingen.tsx:href={marketingUrl(l.pad)}",
    ]);
    const vondsten: string[] = [];
    for (const f of alleBestanden(path.join(ROOT, "src"))) {
      const rel = path.relative(ROOT, f);
      for (const m of lees(rel).matchAll(/href=\{([^}]*)\}/g)) {
        const expr = m[1]!.trim();
        if (/^veilige(Href|ExterneLink)\(/.test(expr)) continue;
        if (/^[`"]\/|^`#/.test(expr)) continue;
        if (!toegestaan.has(`${rel}:${m[0]}`)) vondsten.push(`${rel}: ${m[0]}`);
      }
    }
    expect(vondsten).toEqual([]);
  });
});

describe("veiligInternPad — geen open redirects", () => {
  it.each([
    ["//kwaad.example", "/"],
    ["/\\kwaad.example", "/"],
    ["https://kwaad.example/", "/"],
    ["javascript:alert(1)", "/"],
    ["\u0000//kwaad.example", "/"],
    ["/%2F%2Fkwaad.example", "/%2F%2Fkwaad.example"],
    ["/recepten/1?x=2#y", "/recepten/1?x=2#y"],
    ["", "/"],
  ])("%j → %j", (ruw, verwacht) => {
    expect(veiligInternPad(ruw)).toBe(verwacht);
  });

  it("app-links en meldingen gebruiken het", () => {
    expect(lees("src/lib/native.ts")).toContain("navigeer(veiligInternPad(");
    expect(lees("src/components/samenwerking/MeldingenBel.tsx")).toContain(
      "navigate({ href: veiligInternPad(x.link) })",
    );
  });

  it("aanmelden en wachtwoordherstel sturen alleen naar het eigen app-adres", () => {
    const aanmelden = lees("src/routes/aanmelden.tsx");
    expect(aanmelden).toMatch(/emailRedirectTo: appOrigin\(\)/);
    expect(aanmelden).toMatch(/redirectTo: `\$\{appOrigin\(\)\}\/wachtwoord-herstellen`/);
    expect(aanmelden).not.toMatch(/searchParams\.get\("(redirect|next|returnTo|terug)"\)/);
  });
});

describe("uploads — type uit de bytes, geen SVG/HTML, grootte", () => {
  it("herkent echte foto's aan de eerste bytes", () => {
    expect(herkenBeeldType(JPEG)).toBe("jpeg");
    expect(herkenBeeldType(PNG)).toBe("png");
    expect(herkenBeeldType(WEBP)).toBe("webp");
    expect(herkenBeeldType(GIF)).toBe("gif");
    expect(herkenBeeldType(HEIC)).toBe("heic");
  });

  it.each([
    ["SVG", SVG],
    ["HTML", HTML],
    ["PDF", PDF],
    ["leeg", new Uint8Array()],
  ])("%s wordt geweigerd, ook als de naam en het type 'foto' zeggen", async (_n, bytes) => {
    const vermomd = new File([bytes], "vakantie.jpg", { type: "image/jpeg" });
    await expect(controleerFoto(vermomd)).rejects.toBeInstanceOf(OngeldigeFotoFout);
  });

  it("te groot → TE_GROOT, vóór er iets gelezen wordt", async () => {
    const groot = new Blob([new Uint8Array(MAX_FOTO_BYTES + 1)]);
    await expect(controleerFoto(groot)).rejects.toMatchObject({ code: "TE_GROOT" });
    await expect(controleerFoto(new Blob([PNG]))).resolves.toBe("png");
  });

  it("server-ophaling: opgegeven type moet kloppen met de bytes", () => {
    expect(typeKlopt("image/jpeg", JPEG)).toBe("jpeg");
    expect(typeKlopt("image/jpg", JPEG)).toBe("jpeg");
    expect(typeKlopt("image/png", JPEG)).toBeNull();
    expect(typeKlopt("image/jpeg", SVG)).toBeNull();
    expect(typeKlopt("image/svg+xml", SVG)).toBeNull();
  });

  it("alle uploadpaden gebruiken de controle; kleine foto's worden ook hertekend (EXIF/GPS weg)", () => {
    const photos = lees("src/lib/photos.ts");
    expect(photos).toContain("await controleerFoto(file)");
    expect(photos).not.toMatch(/schaal >= 1 && file\.size < 1_500_000/);
    expect(photos).not.toMatch(/blob\.size >= file\.size\) return file/);
    expect(photos).toMatch(/!\/svg\|xml\|html\/i\.test\(file\.type\)/);
    for (const f of ["src/lib/maker-foto.ts", "src/lib/community-foto.ts"]) {
      expect(lees(f), f).toContain("await maakFotoKlaar(file");
    }
    expect(lees("src/lib/photos.ts")).toMatch(
      /uploadRecipePhoto[\s\S]*await maakFotoKlaar\(file\)/,
    );
    const ai = lees("src/lib/ai.functions.ts");
    expect(ai).toContain("const echt = typeKlopt(type, buf);");
  });
});
