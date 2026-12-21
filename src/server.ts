import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { maakFoutId, renderErrorPage } from "./lib/error-page";
import { maakNonce, metBeveiligingsheaders, type HeaderOpties } from "./lib/beveiliging/headers";

type ServerEntry = {
  fetch: (
    request: Request,
    opts?: { context?: { nonce?: string } },
  ) => Promise<Response> | Response;
};

/** M11: beveiligingsheaders (CSP met nonce per verzoek, HSTS, …) op élke respons. */
function headerOpties(request: Request, nonce: string): HeaderOpties {
  let origin: string | undefined;
  let pad: string | undefined;
  try {
    const u = new URL(request.url);
    origin = u.origin;
    pad = u.pathname;
  } catch {
    origin = undefined;
  }
  return {
    nonce,
    origin,
    pad,
    supabaseUrls: [
      process.env["SUPABASE_URL"],
      import.meta.env?.["VITE_SUPABASE_URL"] as string | undefined,
    ],
    ontwikkeling: process.env["NODE_ENV"] !== "production",
    frameAncestors: (process.env["FOODLO_FRAME_ANCESTORS"] ?? "").split(/[\s,]+/).filter(Boolean),
  };
}

function foutAntwoord(error: unknown): Response {
  const id = maakFoutId();
  // Het volledige detail alleen in het serverlog, met het fout-id; nooit naar de bezoeker.
  console.error(`[${id}]`, error);
  return new Response(renderErrorPage(id), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8", "x-foodlo-fout-id": id },
  });
}

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  return foutAntwoord(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request) {
    const nonce = maakNonce();
    const opties = headerOpties(request, nonce);
    try {
      const handler = await getServerEntry();
      // TanStack Start geeft context.nonce door aan de router (src/router.tsx → ssr.nonce).
      const response = await handler.fetch(request, { context: { nonce } });
      return metBeveiligingsheaders(await normalizeCatastrophicSsrResponse(response), opties);
    } catch (error) {
      return metBeveiligingsheaders(foutAntwoord(error), opties);
    }
  },
};
