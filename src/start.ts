import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { attachToestemmingen } from "@/lib/privacy/toestemming-attacher";
import {
  beoordeelHerkomst,
  geweigerdAntwoord,
  optiesVoorPad,
  vraagtHerkomstControle,
} from "@/lib/beveiliging/herkomst";

/** Extra toegestane origin: het eigen app-adres (bv. achter een proxy met een ander intern adres). */
const extraOrigins = () => [process.env["VITE_FOODLO_APP_URL"], process.env["FOODLO_APP_URL"]];

const errorMiddleware = createMiddleware().server(async ({ next, request }) => {
  // E-mailroutes authenticeren zichzelf en mogen nooit omgeleid of ingepakt worden.
  if (new URL(request.url).pathname.startsWith("/lovable/")) {
    return next();
  }
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
// M11: zelfde regel als TanStack (Sec-Fetch-Site same-origin, anders Origin/Referer, zonder
// herkomst weigeren), plus de Capacitor-app-origins uitdrukkelijk toegestaan.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
  secFetchSite: (_waarde, ctx) =>
    beoordeelHerkomst(ctx.request, { extraOrigins: extraOrigins() }).ok,
  origin: (_waarde, ctx) => beoordeelHerkomst(ctx.request, { extraOrigins: extraOrigins() }).ok,
  referer: (_waarde, ctx) => beoordeelHerkomst(ctx.request, { extraOrigins: extraOrigins() }).ok,
  failureResponse: () => geweigerdAntwoord(),
});

// M11: muterende verzoeken buiten serverfuncties (API-routes) ook op herkomst controleren.
// Cron (`/api/public/…`, geheim) en `/lovable/…` (handtekening) controleren zichzelf.
const herkomstMiddleware = createMiddleware().server(async ({ next, request, handlerType }) => {
  if (handlerType === "serverFn" || !vraagtHerkomstControle(request)) return next();
  const pad = new URL(request.url).pathname;
  const oordeel = beoordeelHerkomst(request, optiesVoorPad(pad, { extraOrigins: extraOrigins() }));
  if (!oordeel.ok) {
    console.warn(`herkomst geweigerd: ${request.method} ${pad} (${oordeel.reden})`);
    return geweigerdAntwoord();
  }
  return next();
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth, attachToestemmingen],
  requestMiddleware: [errorMiddleware, csrfMiddleware, herkomstMiddleware],
}));
