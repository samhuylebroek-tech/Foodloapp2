/**
 * M11 — SSRF bij recept-import en foto ophalen, getest met een échte lokale HTTP-server.
 * De "publieke" hostnamen in deze tests worden via `fetchImpl` naar de lokale server geleid;
 * de DNS-opzoeking wordt nagebootst. Er gaat niets naar internet.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isInternIp } from "@/lib/beveiliging/ip";
import {
  controleerDns,
  isPaginaType,
  leesTekstBeperkt,
  OnveiligeUrlFout,
  standaardDns,
  TeGrootFout,
  veiligeUrl,
  veiligOphalen,
} from "@/lib/veilige-url";

let server: Server;
let basis = "";
const bezoeken: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    bezoeken.push(req.url ?? "");
    const pad = req.url ?? "/";
    if (pad === "/recept") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<html><h1>Stoofvlees</h1></html>");
    } else if (pad.startsWith("/naar?")) {
      res.writeHead(302, { location: decodeURIComponent(pad.slice(6)) });
      res.end();
    } else if (pad === "/lus") {
      res.writeHead(302, { location: "https://recepten.voorbeeld.be/lus" });
      res.end();
    } else if (pad === "/groot") {
      res.writeHead(200, { "content-type": "text/html" });
      const blok = "x".repeat(64 * 1024);
      let n = 0;
      const schrijf = () => {
        while (n < 200) {
          n += 1;
          if (!res.write(blok)) return void res.once("drain", schrijf);
        }
        res.end();
      };
      schrijf();
    } else if (pad === "/traag") {
      res.writeHead(200, { "content-type": "text/html" });
      res.write("<html>");
      // nooit afsluiten
    } else if (pad === "/video") {
      res.writeHead(200, { "content-type": "video/mp4" });
      res.end("....");
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  basis = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});

/** Leidt elke "publieke" host naar de lokale testserver (zoals een echte DNS dat zou doen). */
const naarLokaal: typeof fetch = (input, init) =>
  fetch(String(input).replace(/^https?:\/\/[^/]+/, basis), init);
const publiekeDns = async () => ["93.184.216.34"];

describe("isInternIp — IPv4, IPv6 en IPv4-in-IPv6", () => {
  it.each([
    "127.0.0.1",
    "127.255.255.254",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "0.1.2.3",
    "224.0.0.1",
    "255.255.255.255",
    "198.18.0.1",
    "192.0.2.10",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "::ffff:10.0.0.1",
    "::127.0.0.1",
    "::ffff:0:127.0.0.1",
    "64:ff9b::a9fe:a9fe",
    "64:ff9b:1::1",
    "2002:7f00:1::",
    "2002:c0a8:101::1",
    "2001:0:4136:e378:8000:63bf:80ff:fffe",
    "2001:db8::1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "fe80::1%eth0",
    "fec0::1",
    "ff02::1",
    "[::1]",
    "niet-een-ip",
    "1.2.3",
    "1.2.3.256",
    "01.2.3.4x",
  ])("%s is intern (of ongeldig → intern)", (ip) => {
    expect(isInternIp(ip)).toBe(true);
  });

  it.each([
    "93.184.216.34",
    "1.1.1.1",
    "8.8.8.8",
    "172.32.0.1",
    "100.128.0.1",
    "2606:4700::1111",
    "2a00:1450:4001::200e",
    "::ffff:93.184.216.34",
    "2002:5db8:d822::1",
  ])("%s is publiek", (ip) => {
    expect(isInternIp(ip)).toBe(false);
  });
});

describe("veiligOphalen tegen een echte lokale server", () => {
  it("een rechtstreekse link naar de lokale server wordt geweigerd vóór er iets verstuurd wordt", async () => {
    const voor = bezoeken.length;
    await expect(veiligOphalen(`${basis}/recept`)).rejects.toThrow(OnveiligeUrlFout);
    await expect(veiligOphalen("http://localhost/recept")).rejects.toThrow(OnveiligeUrlFout);
    expect(bezoeken.length).toBe(voor);
  });

  it("publieke naam met publiek IP: de pagina komt binnen", async () => {
    const { res } = await veiligOphalen(
      "https://recepten.voorbeeld.be/recept",
      {},
      { fetchImpl: naarLokaal, dnsOpzoeken: publiekeDns },
    );
    expect(await leesTekstBeperkt(res, 10_000)).toContain("Stoofvlees");
  });

  it.each([
    ["cloud-metadata", "http://169.254.169.254/latest/meta-data/"],
    ["IPv4-mapped metadata", "http://[::ffff:a9fe:a9fe]/"],
    ["decimaal loopback", "http://2130706433/"],
    ["octaal loopback", "http://0177.0.0.1/"],
    ["IPv6 loopback", "http://[::1]:80/"],
    ["NAT64 metadata", "http://[64:ff9b::a9fe:a9fe]/"],
    ["file", "file:///etc/passwd"],
    ["andere poort", "https://recepten.voorbeeld.be:8443/"],
  ])("omleiding naar %s wordt geweigerd", async (_naam, doel) => {
    await expect(
      veiligOphalen(
        `https://recepten.voorbeeld.be/naar?${encodeURIComponent(doel)}`,
        {},
        { fetchImpl: naarLokaal, dnsOpzoeken: publiekeDns },
      ),
    ).rejects.toThrow(OnveiligeUrlFout);
  });

  it("DNS-rebinding: publieke naam die naar een intern adres wijst → geweigerd, ook na omleiding", async () => {
    const voor = bezoeken.length;
    const kwaadDns = async (h: string) =>
      h === "intern.voorbeeld.be" ? ["10.0.0.7"] : ["93.184.216.34"];
    await expect(
      veiligOphalen(
        "https://intern.voorbeeld.be/recept",
        {},
        { fetchImpl: naarLokaal, dnsOpzoeken: kwaadDns },
      ),
    ).rejects.toThrow(OnveiligeUrlFout);
    expect(bezoeken.length).toBe(voor);
    await expect(
      veiligOphalen(
        `https://recepten.voorbeeld.be/naar?${encodeURIComponent("https://intern.voorbeeld.be/x")}`,
        {},
        { fetchImpl: naarLokaal, dnsOpzoeken: kwaadDns },
      ),
    ).rejects.toThrow(OnveiligeUrlFout);
    // Eén intern adres tussen publieke is genoeg om te weigeren.
    await expect(
      veiligOphalen(
        "https://gemengd.voorbeeld.be/",
        {},
        {
          fetchImpl: naarLokaal,
          dnsOpzoeken: async () => ["93.184.216.34", "::1"],
        },
      ),
    ).rejects.toThrow(OnveiligeUrlFout);
  });

  it("te veel omleidingen → geweigerd", async () => {
    await expect(
      veiligOphalen(
        "https://recepten.voorbeeld.be/lus",
        {},
        {
          fetchImpl: naarLokaal,
          dnsOpzoeken: publiekeDns,
          maxOmleidingen: 3,
        },
      ),
    ).rejects.toThrow("te vaak door");
  });

  it("te grote respons stopt bij de grens (stroom, niet alles in het geheugen)", async () => {
    const { res } = await veiligOphalen(
      "https://recepten.voorbeeld.be/groot",
      {},
      {
        fetchImpl: naarLokaal,
        dnsOpzoeken: publiekeDns,
      },
    );
    await expect(leesTekstBeperkt(res, 1_000_000)).rejects.toThrow(TeGrootFout);
  });

  it("trage server: tijdslimiet breekt af", async () => {
    const start = Date.now();
    await expect(
      (async () => {
        const { res } = await veiligOphalen(
          "https://recepten.voorbeeld.be/traag",
          {},
          {
            fetchImpl: naarLokaal,
            dnsOpzoeken: publiekeDns,
            timeoutMs: 300,
          },
        );
        await leesTekstBeperkt(res, 1_000_000);
      })(),
    ).rejects.toThrow();
    expect(Date.now() - start).toBeLessThan(5_000);
  });

  it("trage DNS: ook de opzoeking valt onder de tijdslimiet", async () => {
    await expect(
      veiligOphalen(
        "https://recepten.voorbeeld.be/recept",
        {},
        {
          fetchImpl: naarLokaal,
          dnsOpzoeken: () => new Promise(() => undefined),
          timeoutMs: 200,
        },
      ),
    ).rejects.toThrow(OnveiligeUrlFout);
  });

  it("inhoudstype: alleen webpagina's en tekst worden ingelezen", async () => {
    const { res } = await veiligOphalen(
      "https://recepten.voorbeeld.be/video",
      {},
      {
        fetchImpl: naarLokaal,
        dnsOpzoeken: publiekeDns,
      },
    );
    expect(isPaginaType(res.headers.get("content-type"))).toBe(false);
    for (const t of [
      "text/html; charset=utf-8",
      "application/xhtml+xml",
      "text/plain",
      "application/ld+json",
      null,
    ]) {
      expect(isPaginaType(t), String(t)).toBe(true);
    }
    for (const t of [
      "video/mp4",
      "application/zip",
      "application/octet-stream",
      "image/svg+xml",
      "text/htmlx",
    ]) {
      expect(isPaginaType(t), t).toBe(false);
    }
  });

  it("standaard-DNS (node:dns) herkent localhost als intern", async () => {
    await expect(controleerDns("http://localhost/", standaardDns)).rejects.toThrow(
      OnveiligeUrlFout,
    );
  });

  it("extra gereserveerde namen worden geweigerd", () => {
    for (const u of [
      "http://router.localdomain/",
      "http://1.0.0.127.in-addr.arpa/",
      "http://x.onion/",
      "http://site.invalid/",
      "http://a.example/",
    ]) {
      expect(() => veiligeUrl(u), u).toThrow(OnveiligeUrlFout);
    }
  });
});
