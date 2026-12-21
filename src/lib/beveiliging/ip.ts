/**
 * M11 — Is dit IP-adres publiek bereikbaar? Voor de SSRF-controle ná DNS-opzoeking: een publieke
 * naam kan naar een intern adres wijzen (bv. een eigen DNS-record → 169.254.169.254).
 *
 * Weigert: loopback, privé (RFC 1918), CGNAT, link-local (incl. cloud-metadata), multicast,
 * gereserveerd, documentatie, benchmark, 0.0.0.0/8, broadcast; IPv6 loopback/unspecified,
 * ULA (fc00::/7), link-local (fe80::/10), site-local, multicast, documentatie, en IPv6-vormen
 * die een IPv4-adres dragen (IPv4-mapped/-compatible, NAT64 64:ff9b::/96, 6to4 2002::/16,
 * Teredo 2001::/32) als dat IPv4-adres niet publiek is.
 * Puur en zonder afhankelijkheden.
 */

/** Ontleedt een IPv4-adres in de strikte vorm a.b.c.d (zoals DNS het teruggeeft). */
export function ontleedIpv4(ip: string): number[] | null {
  const delen = ip.split(".");
  if (delen.length !== 4) return null;
  const getallen = delen.map((d) => (/^\d{1,3}$/.test(d) ? Number(d) : NaN));
  if (getallen.some((g) => !Number.isInteger(g) || g < 0 || g > 255)) return null;
  return getallen;
}

function ipv4Intern([a, b, c]: number[]): boolean {
  if (a === undefined || b === undefined || c === undefined) return true;
  if (a === 0) return true; // 0.0.0.0/8 "dit netwerk"
  if (a === 10) return true; // privé
  if (a === 127) return true; // loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a === 169 && b === 254) return true; // link-local + cloud-metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // privé
  if (a === 192 && b === 0 && c === 0) return true; // IETF-protocoltoewijzingen
  if (a === 192 && b === 0 && c === 2) return true; // documentatie
  if (a === 192 && b === 88 && c === 99) return true; // 6to4-relay (verouderd)
  if (a === 192 && b === 168) return true; // privé
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a === 198 && b === 51 && c === 100) return true; // documentatie
  if (a === 203 && b === 0 && c === 113) return true; // documentatie
  if (a >= 224) return true; // multicast, gereserveerd, broadcast
  return false;
}

/** Ontleedt IPv6 (ook met :: en met een IPv4-staart) naar 8 groepen van 16 bits. */
export function ontleedIpv6(ruw: string): number[] | null {
  let ip = ruw
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  const zone = ip.indexOf("%");
  if (zone >= 0) ip = ip.slice(0, zone);
  if (!ip.includes(":")) return null;
  // IPv4-staart (::ffff:1.2.3.4) omzetten naar twee groepen.
  const staart = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (staart) {
    const v4 = ontleedIpv4(staart[1]!);
    if (!v4) return null;
    const hoog = ((v4[0]! << 8) | v4[1]!).toString(16);
    const laag = ((v4[2]! << 8) | v4[3]!).toString(16);
    ip = `${ip.slice(0, -staart[1]!.length)}${hoog}:${laag}`;
  }
  const dubbel = ip.split("::");
  if (dubbel.length > 2) return null;
  const links = dubbel[0] ? dubbel[0].split(":") : [];
  const rechts = dubbel.length === 2 && dubbel[1] ? dubbel[1].split(":") : [];
  const ontbreekt = 8 - links.length - rechts.length;
  if (dubbel.length === 1 && links.length !== 8) return null;
  if (dubbel.length === 2 && ontbreekt < 1) return null;
  const groepen = [
    ...links,
    ...Array<string>(dubbel.length === 2 ? ontbreekt : 0).fill("0"),
    ...rechts,
  ];
  if (groepen.length !== 8) return null;
  const uit: number[] = [];
  for (const g of groepen) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    uit.push(parseInt(g, 16));
  }
  return uit;
}

function ipv6Intern(g: number[]): boolean {
  const [g0, g1, g2, g3, g4, g5, g6, g7] = g as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const ingebedV4 = (hoog: number, laag: number) =>
    ipv4Intern([hoog >> 8, hoog & 255, laag >> 8, laag & 255]);
  const nullen = (...x: number[]) => x.every((v) => v === 0);
  // :: en ::1
  if (nullen(g0, g1, g2, g3, g4, g5, g6) && (g7 === 0 || g7 === 1)) return true;
  // IPv4-mapped ::ffff:a.b.c.d en IPv4-compatible ::a.b.c.d
  if (nullen(g0, g1, g2, g3, g4) && (g5 === 0xffff || g5 === 0)) return ingebedV4(g6, g7);
  // IPv4-translated ::ffff:0:a.b.c.d
  if (nullen(g0, g1, g2, g3) && g4 === 0xffff && g5 === 0) return ingebedV4(g6, g7);
  // NAT64 64:ff9b::/96 en 64:ff9b:1::/48
  if (g0 === 0x64 && g1 === 0xff9b) return g2 === 1 ? true : ingebedV4(g6, g7);
  // 6to4 2002:AABB:CCDD::/16
  if (g0 === 0x2002) return ingebedV4(g1, g2);
  // Teredo 2001:0000::/32 (client-IPv4 is geïnverteerd in de laatste 32 bits)
  if (g0 === 0x2001 && g1 === 0) return ingebedV4(g6 ^ 0xffff, g7 ^ 0xffff);
  // Documentatie 2001:db8::/32 en 3fff::/20
  if (g0 === 0x2001 && g1 === 0xdb8) return true;
  if ((g0 & 0xfff0) === 0x3ff0) return true;
  // Overige IETF-reeks 2001::/23 (behalve publieke diensten zoals 2001:4860 Google) → intern.
  if (g0 === 0x2001 && g1 < 0x200) return true;
  // Discard-only 100::/64
  if (g0 === 0x100 && nullen(g1, g2, g3)) return true;
  if ((g0 & 0xfe00) === 0xfc00) return true; // ULA fc00::/7
  if ((g0 & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((g0 & 0xffc0) === 0xfec0) return true; // site-local (verouderd)
  if ((g0 & 0xff00) === 0xff00) return true; // multicast
  // Alleen globale unicast 2000::/3 is publiek.
  return (g0 & 0xe000) !== 0x2000;
}

/** True als het adres niet publiek is (of geen geldig IP). Onbekend = intern (veilige kant). */
export function isInternIp(ip: string): boolean {
  const v4 = ontleedIpv4(ip.trim());
  if (v4) return ipv4Intern(v4);
  const v6 = ontleedIpv6(ip);
  if (v6) return ipv6Intern(v6);
  return true;
}
