import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { getGlobalStartContext } from "@tanstack/react-start";
import { routeTree } from "./routeTree.gen";
import { bewaarOfflineCache, herstelOfflineCache } from "@/lib/offline-cache";

export const getRouter = () => {
  const queryClient = new QueryClient();
  // P6: laatst bekende Week, Lijst en Vandaag ook na herladen zonder internet.
  herstelOfflineCache(queryClient);
  bewaarOfflineCache(queryClient);

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    // M11: elke <script> die TanStack schrijft krijgt de nonce van dit verzoek (CSP).
    ssr: cspNonce() ? { nonce: cspNonce() as string } : {},
  });

  return router;
};

/** Nonce van dit verzoek (server); in de browser niet nodig ('strict-dynamic'). */
function cspNonce(): string | undefined {
  if (typeof window !== "undefined") return undefined;
  try {
    const ctx = getGlobalStartContext() as { nonce?: unknown } | undefined;
    return typeof ctx?.nonce === "string" ? ctx.nonce : undefined;
  } catch {
    return undefined;
  }
}
