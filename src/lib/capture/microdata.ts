/**
 * M4 — Recept uit microdata (schema.org/Recipe met itemprop-attributen), zonder AI.
 * Veel oudere receptsites en blogthema's gebruiken dit in plaats van JSON-LD.
 * Puur (geen DOM nodig), zodat het op de server en in tests werkt.
 */
import { parseIngredientLine } from "@/lib/ingredienten";

export type MicrodataRecept = {
  title: string;
  description: string;
  servings: number;
  prep_minutes: number;
  cook_minutes: number;
  category: string;
  ingredients: { name: string; quantity: number | null; unit: string }[];
  instructions: string[];
  image_url: string | null;
};

const ENTITEITEN: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function zonderHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(li|p|div|h[1-6]|tr)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (heel, c: string) => {
      if (c[0] === "#") {
        const n = c[1]?.toLowerCase() === "x" ? parseInt(c.slice(2), 16) : Number(c.slice(1));
        return Number.isFinite(n) ? String.fromCodePoint(n) : heel;
      }
      return ENTITEITEN[c.toLowerCase()] ?? heel;
    })
    .replace(/[ \t\u00a0]+/g, " ")
    .trim();
}

function minuten(iso: string): number {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i.exec(iso);
  if (m && (m[1] || m[2] || m[3]))
    return Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  const n = Number(/\d+/.exec(iso)?.[0] ?? 0);
  return Number.isFinite(n) ? n : 0;
}

type Prop = { naam: string; waarde: string };

/**
 * Alle itemprop-waarden binnen het Recipe-blok. De waarde is `content`/`datetime`/`src`/`href`
 * als die er is, anders de tekst tot de bijhorende sluittag (zonder geneste itemscope-diepte).
 */
function eigenschappen(blok: string): Prop[] {
  const uit: Prop[] = [];
  const re = /<([a-z0-9]+)\b([^>]*\bitemprop\s*=\s*["']([^"']+)["'][^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(blok))) {
    const tag = (m[1] ?? "").toLowerCase();
    const attrs = m[2] ?? "";
    const attr = (naam: string) =>
      new RegExp(`\\b${naam}\\s*=\\s*["']([^"']*)["']`, "i").exec(attrs)?.[1];
    const direct =
      attr("content") ??
      attr("datetime") ??
      (tag === "img" ? attr("src") : undefined) ??
      (tag === "link" ? attr("href") : undefined);
    let waarde = direct;
    if (waarde === undefined) {
      const sluit = new RegExp(`</${tag}\\s*>`, "i");
      const rest = blok.slice(re.lastIndex);
      // Zelfde tag genest (bv. <div> in <div>): tel openen en sluiten.
      const open = new RegExp(`<${tag}\\b[^>]*>|</${tag}\\s*>`, "gi");
      let diepte = 1;
      let eind = -1;
      let t: RegExpExecArray | null;
      while ((t = open.exec(rest))) {
        diepte += t[0].startsWith("</") ? -1 : 1;
        if (diepte === 0) {
          eind = t.index;
          break;
        }
      }
      if (eind < 0) eind = rest.search(sluit);
      waarde = zonderHtml(rest.slice(0, eind < 0 ? 0 : eind));
    }
    for (const naam of (m[3] ?? "").split(/\s+/)) uit.push({ naam, waarde: waarde.trim() });
  }
  return uit;
}

/** Zoekt het eerste schema.org/Recipe-blok met microdata. */
export function leesMicrodata(html: string, paginaUrl: string): MicrodataRecept | null {
  const start =
    /<[a-z0-9]+\b[^>]*itemtype\s*=\s*["']https?:\/\/schema\.org\/Recipe["'][^>]*>/i.exec(html);
  if (!start) return null;
  const blok = html.slice(start.index);
  const props = eigenschappen(blok);
  const eerste = (...namen: string[]) =>
    props.find((p) => namen.includes(p.naam) && p.waarde)?.waarde ?? "";
  const ingredienten = props
    .filter((p) => p.naam === "recipeIngredient" || p.naam === "ingredients")
    .map((p) => p.waarde.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((r) => parseIngredientLine(r) ?? { name: r, quantity: null, unit: "" });
  const stappen = props
    .filter((p) => p.naam === "recipeInstructions" || p.naam === "text")
    .flatMap((p) => p.waarde.split(/\n+/))
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 2);
  const uniekeStappen = stappen.filter((s, i) => stappen.indexOf(s) === i);
  const title = eerste("name");
  if (!title || ingredienten.length < 2 || uniekeStappen.length < 1) return null;
  const personen = Number(/\d+/.exec(eerste("recipeYield"))?.[0] ?? 0);
  let image: string | null = eerste("image") || null;
  if (image) {
    try {
      image = new URL(image, paginaUrl).toString();
    } catch {
      image = null;
    }
  }
  return {
    title,
    description: eerste("description").slice(0, 600),
    servings: personen > 0 && personen < 50 ? personen : 4,
    prep_minutes: minuten(eerste("prepTime")),
    cook_minutes: minuten(eerste("cookTime")) || minuten(eerste("totalTime")),
    category: eerste("recipeCategory") || "hoofdgerecht",
    ingredients: ingredienten,
    instructions: uniekeStappen,
    image_url: image,
  };
}
