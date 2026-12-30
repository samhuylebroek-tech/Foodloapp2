/**
 * Audit 30 dec 2026 — de instellingen van de gsm-app (Android/Capacitor en PWA) die zonder echt
 * toestel stil stuk kunnen gaan. Leest de bestanden zelf; geen toestel nodig.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const lees = (p: string) => fs.readFileSync(path.resolve(__dirname, "../..", p), "utf8");

describe("Android-app", () => {
  const manifest = lees("android/app/src/main/AndroidManifest.xml");

  it("mag de camera vragen (kaartscanner, foto), maar vereist geen camera om te installeren", () => {
    expect(manifest).toContain('android:name="android.permission.CAMERA"');
    expect(manifest).toMatch(/android\.hardware\.camera"\s+android:required="false"/);
  });

  it("opent links naar app.foodloapp.com in de app (alleen https)", () => {
    expect(manifest).toMatch(/android:autoVerify="true"/);
    expect(manifest).toContain('android:scheme="https" android:host="app.foodloapp.com"');
    expect(manifest).not.toMatch(/android:scheme="http"/);
  });

  it("vraagt geen rechten die de app niet gebruikt", () => {
    for (const recht of ["ACCESS_FINE_LOCATION", "READ_CONTACTS", "RECORD_AUDIO", "READ_SMS"])
      expect(manifest).not.toContain(recht);
  });
});

describe("Capacitor", () => {
  const cfg = lees("capacitor.config.ts");
  it("laadt alleen de eigen site over https, met offline-scherm", () => {
    expect(cfg).toContain('url: "https://app.foodloapp.com"');
    expect(cfg).toContain("cleartext: false");
    expect(cfg).toContain('errorPath: "offline.html"');
    expect(fs.existsSync(path.resolve(__dirname, "../../public/offline.html"))).toBe(true);
  });
});

describe("Installeerbare web-app (PWA)", () => {
  const m = JSON.parse(lees("public/manifest.webmanifest")) as {
    start_url: string;
    display: string;
    icons: { src: string; sizes: string; purpose: string }[];
  };
  it("heeft een start, standalone weergave en iconen die bestaan", () => {
    expect(m.start_url).toBe("/");
    expect(m.display).toBe("standalone");
    for (const maat of ["192x192", "512x512"]) {
      expect(m.icons.some((i) => i.sizes === maat && i.purpose === "any")).toBe(true);
      expect(m.icons.some((i) => i.sizes === maat && i.purpose === "maskable")).toBe(true);
    }
    for (const i of m.icons)
      expect(fs.existsSync(path.resolve(__dirname, "../../public", `.${i.src}`))).toBe(true);
  });
});
