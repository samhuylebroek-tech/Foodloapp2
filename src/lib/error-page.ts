/**
 * Foutpagina voor een onverwachte serverfout (500).
 *
 * M11: geen stacktrace, SQL of interne details naar de bezoeker; alleen een gewone boodschap
 * en een fout-id dat ook in het serverlog staat, zodat support het kan terugvinden.
 * Geen inline script of onclick (de CSP verbiedt die): "Opnieuw proberen" is een gewone link.
 */
export function renderErrorPage(foutId?: string): string {
  const id = foutId && /^[A-Za-z0-9-]{4,64}$/.test(foutId) ? foutId : "";
  return `<!doctype html>
<html lang="nl">
  <head>
    <meta charset="utf-8" />
    <title>Deze pagina kon niet laden</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <style>
      body { font: 18px/1.5 system-ui, -apple-system, sans-serif; background: #faf6ef; color: #1c1917; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 28rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font-size: 1.5rem; margin: 0 0 0.5rem; }
      p { color: #44403c; margin: 0 0 1.5rem; }
      .code { font-size: 0.9rem; color: #57534e; }
      .actions { display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap; }
      a { min-height: 44px; display: inline-flex; align-items: center; padding: 0.5rem 1.25rem; border-radius: 0.5rem; font: inherit; text-decoration: none; border: 2px solid transparent; }
      .primary { background: #2f6b4f; color: #fff; }
      .secondary { background: #fff; color: #1c1917; border-color: #a8a29e; }
      a:focus-visible { outline: 3px solid #1c1917; outline-offset: 2px; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>Deze pagina kon niet laden</h1>
      <p>Er ging bij ons iets mis. Probeer het opnieuw of ga terug naar Vandaag.</p>
      ${id ? `<p class="code">Foutcode: <span data-fout-id>${id}</span></p>` : ""}
      <div class="actions">
        <a class="primary" href="">Opnieuw proberen</a>
        <a class="secondary" href="/">Naar Vandaag</a>
      </div>
    </main>
  </body>
</html>`;
}

/** Korte, niet te raden fout-id voor het log en de foutpagina. */
export function maakFoutId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `F-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
