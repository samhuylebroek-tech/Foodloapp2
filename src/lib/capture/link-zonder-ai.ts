/**
 * M4 — Links zonder AI: wat we uit een pagina halen als er geen JSON-LD is, of als de slimme
 * hulp niet beschikbaar is (demo, geen sleutel, AI uit, storing).
 *
 * Volgorde in `importRecipeFromUrl`: JSON-LD → microdata → (AI als die er is) → deze terugval:
 * - website: de paginatekst met regels door dezelfde parser als "Tekst plakken";
 * - sociale media: het bijschrift door die parser; staat er geen recept in (video zonder
 *   transcript), dan bewaren we de link en het bijschrift en vraagt het nakijkscherm "vul aan".
 *
 * Ook hier: `fixtureAdres` laat de E2E-tests lokale testpagina's openen via `*.foodlo.test`
 * (`.test` bestaat nooit op internet), en ALLEEN als de databank lokaal is (demo/E2E).
 */
import { leesReceptTekst } from "@/lib/recept-tekst";
import { zonderHtml } from "@/lib/capture/microdata";

export const FIXTURE_DOMEIN = ".foodlo.test";

/** Lokale testpagina voor een `*.foodlo.test`-link, of null (altijd null buiten demo/E2E). */
export function fixtureAdres(
  url: string,
  env: Record<string, string | undefined> = typeof process === "undefined" ? {} : process.env,
): string | null {
  const basis = (env["SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(basis)) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  if (!host.endsWith(FIXTURE_DOMEIN)) return null;
  const label = host.slice(0, -FIXTURE_DOMEIN.length);
  if (!/^[a-z0-9-]+$/.test(label)) return null;
  const pad = u.pathname.replace(/\.\.+/g, "").replace(/\/+$/, "") || "/index";
  return `${basis}/__fixtures/${label}${pad}`;
}

export type ZonderAiRecept = {
  title: string;
  description: string;
  servings: number;
  prep_minutes: number;
  cook_minutes: number;
  category: string;
  difficulty: string;
  tags: string[];
  ingredients: { name: string; quantity: number | null; unit: string }[];
  instructions: string[];
  /** "tekst-zonder-ai" (website), "bijschrift-zonder-ai" (sociale media) of "link-bijschrift" (vul aan). */
  bron: "tekst-zonder-ai" | "bijschrift-zonder-ai" | "link-bijschrift";
  vul_aan: boolean;
};

/** Metadata van het platform ("X op Instagram", "12 likes") is geen recept. */
const PLATFORM_RUIS =
  /\b(op|on) (Instagram|TikTok|Facebook|Pinterest|YouTube)\b|\b\d[\d.,]*\s*(likes|vind-ik-leuks|comments|reacties|views|weergaven)\b/i;

function hoofdtekst(html: string): string {
  const main =
    /<main\b[\s\S]*?<\/main>/i.exec(html)?.[0] ??
    /<article\b[\s\S]*?<\/article>/i.exec(html)?.[0] ??
    /<body\b[\s\S]*<\/body>/i.exec(html)?.[0] ??
    html;
  return zonderHtml(main.replace(/<(nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, " "))
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean)
    .join("\n");
}

function metaTitel(html: string): string {
  const og =
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i.exec(html)?.[1] ??
    /<title>([^<]*)<\/title>/i.exec(html)?.[1] ??
    "";
  return zonderHtml(og)
    .replace(
      /\s*[|–-]\s*[^|–-]*(testaccount|instagram|tiktok|youtube|facebook|pinterest)[^|–-]*$/i,
      "",
    )
    .replace(/\s*\(verzonnen testpagina\)/i, "")
    .trim();
}

/** Zonder AI een recept uit een pagina halen; null als het niets betrouwbaars oplevert. */
export function receptZonderAi(opts: {
  html: string;
  /** Tekst die de platformadapter al haalde (bijschrift/metadata) voor sociale media. */
  tekst: string;
  sociaal: boolean;
  platformNaam: string;
}): ZonderAiRecept | null {
  const bron = opts.sociaal
    ? opts.tekst
        .split("\n")
        .filter((r) => !PLATFORM_RUIS.test(r))
        .join("\n")
    : hoofdtekst(opts.html);
  const { recept } = leesReceptTekst(bron);
  const genoeg = recept.ingredients.length >= 2 && recept.instructions.length >= 1;
  if (genoeg) {
    return {
      ...recept,
      title: recept.title || metaTitel(opts.html),
      bron: opts.sociaal ? "bijschrift-zonder-ai" : "tekst-zonder-ai",
      vul_aan: false,
    };
  }
  if (!opts.sociaal) return null;
  // Video of bericht zonder recept in het bijschrift: link + bijschrift bewaren, zelf aanvullen.
  const titel = metaTitel(opts.html) || `Recept van ${opts.platformNaam}`;
  const bijschrift = opts.tekst
    .split("\n")
    .filter((r) => r.trim() && r.trim() !== titel)
    .join(" ")
    .slice(0, 600);
  return {
    title: titel.slice(0, 120),
    description: bijschrift,
    servings: 4,
    prep_minutes: 0,
    cook_minutes: 0,
    category: recept.category || "hoofdgerecht",
    difficulty: "makkelijk",
    tags: [],
    ingredients: recept.ingredients,
    instructions: [],
    bron: "link-bijschrift",
    vul_aan: true,
  };
}
