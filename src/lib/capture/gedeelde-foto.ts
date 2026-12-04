/**
 * A-056 (M6) — een foto die je via het deelmenu naar Foodlo stuurt.
 *
 * De service worker (`public/sw.js`) vangt de POST naar `/api/delen` op, bewaart de foto's even in
 * de cache van dit toestel (nooit op de server) en stuurt je naar `/recepten/nieuw?gedeeldefoto=…`.
 * Dit bestand haalt ze daar op en wist ze meteen. Zonder service worker (of als de foto's al weg
 * zijn) blijft de eerlijke uitleg: "kies dezelfde foto nog eens".
 *
 * Namen gelijk houden met `public/sw.js`.
 */
export const GEDEELD_CACHE = "foodlo-gedeeld-v1";
export const GEDEELD_PAD = "/__gedeeld/";
export const GEDEELD_MAX = 4;

/** Alleen een korte, veilige id (letters en cijfers), zoals de service worker die maakt. */
export function isGedeeldId(x: unknown): x is string {
  return typeof x === "string" && /^[a-z0-9]{4,40}$/.test(x);
}

type CacheLike = {
  keys: () => Promise<readonly { url: string }[]>;
  match: (r: { url: string } | string) => Promise<Response | undefined>;
  delete: (r: { url: string } | string) => Promise<boolean>;
};
type CachesLike = { open: (naam: string) => Promise<CacheLike> };

/**
 * Haalt de gedeelde foto's van `id` op (in volgorde) en wist ze uit de cache. Geeft een lege lijst
 * als er niets (meer) is of als dit toestel geen cache heeft.
 */
export async function haalGedeeldeFotos(
  id: string,
  opslag: CachesLike | undefined = typeof caches === "undefined"
    ? undefined
    : (caches as unknown as CachesLike),
): Promise<File[]> {
  if (!opslag || !isGedeeldId(id)) return [];
  let c: CacheLike;
  try {
    c = await opslag.open(GEDEELD_CACHE);
  } catch {
    return [];
  }
  const prefix = `${GEDEELD_PAD}${id}/`;
  const sleutels = (await c.keys())
    .filter((k) => new URL(k.url, "http://x").pathname.startsWith(prefix))
    .sort(
      (a, b) =>
        Number(new URL(a.url, "http://x").pathname.slice(prefix.length)) -
        Number(new URL(b.url, "http://x").pathname.slice(prefix.length)),
    )
    .slice(0, GEDEELD_MAX);
  const uit: File[] = [];
  for (const k of sleutels) {
    try {
      const res = await c.match(k);
      if (res) {
        const blob = await res.blob();
        const naam = decodeURIComponent(res.headers.get("x-foodlo-naam") ?? "") || "foto.jpg";
        uit.push(
          new File([blob], naam, {
            type: blob.type || res.headers.get("content-type") || "image/jpeg",
          }),
        );
      }
    } finally {
      // Altijd wissen: de foto blijft niet op het toestel liggen.
      await c.delete(k).catch(() => false);
    }
  }
  return uit;
}

const bezig = new Map<string, Promise<File[]>>();

/**
 * Zelfde als `haalGedeeldeFotos`, maar één keer per id (het scherm kan twee keer opstarten; de
 * tweede keer zouden de foto's al gewist zijn).
 */
export function haalGedeeldeFotosEenmaal(id: string): Promise<File[]> {
  let p = bezig.get(id);
  if (!p) {
    p = haalGedeeldeFotos(id).catch(() => [] as File[]);
    bezig.set(id, p);
  }
  return p;
}
