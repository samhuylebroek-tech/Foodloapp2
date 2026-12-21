// Kleine offline-hulp: bewaart bezochte pagina's en bestanden,
// zodat je je klantenkaart ook zonder internet kan tonen.
const CACHE = "foodlo-offline-v6";
// Offline-scherm (ronde 3): vooraf bewaard, getoond als een pagina niet laadt en niet in de cache zit.
const OFFLINE = "/offline.html";
// M11: de knop "Opnieuw proberen" werkt via een eigen scriptbestand (de CSP verbiedt onclick).
const OFFLINE_JS = "/offline.js";
// A-056 (M6): een foto die via het deelmenu binnenkomt, blijft even op dit toestel (nooit op de
// server) tot "Nieuw recept" ze ophaalt en wist. Zelfde namen als src/lib/capture/gedeelde-foto.ts.
const GEDEELD = "foodlo-gedeeld-v1";
const GEDEELD_PAD = "/__gedeeld/";
const GEDEELD_MAX = 4;
const GEDEELD_MAX_BYTES = 15000000;
const GEDEELD_BEWAREN_MS = 10 * 60 * 1000;

// Meldingen tonen en naar de juiste pagina springen.
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { titel: "Foodlo", body: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(d.titel || "Foodlo", {
      body: d.body || "",
      icon: "/app-icon-512.png",
      badge: "/favicon.png",
      tag: d.tag || "foodlo",
      renotify: false,
      data: { url: d.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  // M11: alleen een pad op Foodlo zelf openen, nooit een andere site.
  let doel = (e.notification.data && e.notification.data.url) || "/";
  try {
    const u = new URL(doel, self.location.origin);
    doel = u.origin === self.location.origin ? u.pathname + u.search + u.hash : "/";
  } catch {
    doel = "/";
  }
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((lijst) => {
      for (const c of lijst) {
        if ("navigate" in c) return c.navigate(doel).then((w) => w && w.focus());
      }
      return self.clients.openWindow(doel);
    }),
  );
});

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        c.addAll([
          new Request(OFFLINE, { cache: "reload" }),
          new Request(OFFLINE_JS, { cache: "reload" }),
        ]),
      )
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((namen) =>
        Promise.all(namen.filter((n) => n !== CACHE && n !== GEDEELD).map((n) => caches.delete(n))),
      ),
  );
  self.clients.claim();
});

function isFoto(f) {
  return (
    f &&
    typeof f === "object" &&
    typeof f.size === "number" &&
    f.size > 0 &&
    f.size <= GEDEELD_MAX_BYTES &&
    (/^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(f.type || "") ||
      /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name || ""))
  );
}

/** Ruimt gedeelde foto's op die niemand ophaalde (ouder dan 10 minuten). */
async function ruimGedeeldOp(c) {
  const nu = Date.now();
  for (const req of await c.keys()) {
    const res = await c.match(req);
    const op = Number((res && res.headers.get("x-foodlo-op")) || 0);
    if (!op || nu - op > GEDEELD_BEWAREN_MS) await c.delete(req);
  }
}

/**
 * Deelmenu (Web Share Target): bevat het pakket foto's, dan bewaren we die even in de cache van
 * dit toestel en gaat de gebruiker naar "Nieuw recept" (foto), dat ze ophaalt en wist. Al het
 * andere (tekst, link, PDF, Word) gaat ongewijzigd naar de server zoals voorheen.
 */
async function deelFoto(req) {
  const kopie = req.clone();
  let form;
  try {
    form = await req.formData();
  } catch {
    return fetch(kopie);
  }
  const fotos = form.getAll("bestanden").filter(isFoto).slice(0, GEDEELD_MAX);
  if (!fotos.length) return fetch(kopie);
  try {
    const c = await caches.open(GEDEELD);
    await ruimGedeeldOp(c);
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const op = String(Date.now());
    await Promise.all(
      fotos.map((f, i) =>
        c.put(
          `${GEDEELD_PAD}${id}/${i}`,
          new Response(f, {
            headers: {
              "content-type": f.type || "image/jpeg",
              "x-foodlo-naam": encodeURIComponent(f.name || `foto-${i + 1}.jpg`),
              "x-foodlo-op": op,
            },
          }),
        ),
      ),
    );
    const p = new URLSearchParams({ gedeeldefoto: id });
    const titel = form.get("title");
    if (typeof titel === "string" && titel.trim()) p.set("title", titel.trim().slice(0, 200));
    return Response.redirect(`/recepten/nieuw?${p.toString()}`, 303);
  } catch {
    // Geen opslag op dit toestel: de server geeft de eerlijke uitleg ("kies de foto nog eens").
    return fetch(kopie);
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method === "POST" && new URL(req.url).pathname === "/api/delen") {
    e.respondWith(deelFoto(req));
    return;
  }
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Gegevens van de server nooit uit de cache serveren.
  if (url.pathname.startsWith("/_serverFn") || url.pathname.startsWith("/api")) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        // Enkel geslaagde, gewone én volledig ontvangen antwoorden bewaren.
        // Een halve pagina (afgebroken verbinding) mag nooit in de cache belanden.
        if (res && res.ok && res.type === "basic") {
          const kopie = res.clone();
          e.waitUntil(
            kopie
              .arrayBuffer()
              .then(async (body) => {
                const volledig = new Response(body, {
                  status: kopie.status,
                  statusText: kopie.statusText,
                  headers: kopie.headers,
                });
                const c = await caches.open(CACHE);
                await c.put(req, volledig);
              })
              .catch(() => undefined),
          );
        }
        return res;
      })
      .catch(async () => {
        const uit = await caches.match(req);
        if (uit) return uit;
        if (req.mode === "navigate") {
          // Een pagina die je nooit opende, is er offline niet: dan het offline-scherm, met uitleg en
          // een weg naar je lijst (die wél bewaard is als je hem eerder opende).
          const offline = await caches.match(OFFLINE);
          if (offline) return offline;
          const shell = (await caches.match("/kaarten")) || (await caches.match("/"));
          if (shell) return shell;
        }
        return new Response("Offline", { status: 503 });
      }),
  );
});
