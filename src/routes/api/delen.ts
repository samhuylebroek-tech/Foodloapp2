import { createFileRoute } from "@tanstack/react-router";
import { doelVoorGedeeld, type GedeeldBestand } from "@/lib/capture/delen";

/**
 * M4 — Ontvanger van het deelmenu (Web Share Target, zie public/manifest.webmanifest).
 * Bewaart niets en vraagt geen aanmelding: stuurt alleen door naar /recepten/nieuw met alles
 * ingevuld. Bestanden worden hier gelezen (PDF/Word/tekst, zonder AI) en daarna vergeten.
 */
const MAX_BODY = 20_000_000;

function naar(pad: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: pad, "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/delen")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const u = new URL(request.url);
        return naar(
          await doelVoorGedeeld({
            title: u.searchParams.get("title"),
            text: u.searchParams.get("text"),
            url: u.searchParams.get("url"),
          }),
        );
      },
      POST: async ({ request }) => {
        const lengte = Number(request.headers.get("content-length") ?? 0);
        if (lengte > MAX_BODY) return naar("/recepten/nieuw?melding=te-groot");
        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return naar("/recepten/nieuw");
        }
        const tekstVan = (k: string) => {
          const v = form.get(k);
          return typeof v === "string" ? v : null;
        };
        const bestanden: GedeeldBestand[] = [];
        for (const v of form.getAll("bestanden").slice(0, 4)) {
          if (typeof v === "string") continue;
          if (v.size > MAX_BODY) continue;
          bestanden.push({
            naam: v.name || "bestand",
            type: v.type,
            bytes: new Uint8Array(await v.arrayBuffer()),
          });
        }
        return naar(
          await doelVoorGedeeld({
            title: tekstVan("title"),
            text: tekstVan("text"),
            url: tekstVan("url"),
            bestanden,
          }),
        );
      },
    },
  },
});
