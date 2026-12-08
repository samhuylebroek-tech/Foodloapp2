import { useEffect, useState } from "react";

/**
 * M7 (WCAG 2.4.11 Focus niet verborgen): de hoogte van een vaste balk (kop bovenaan, onderbalk)
 * als CSS-variabele op <html>, zodat `scroll-padding` er rekening mee houdt. Wie met Tab door een
 * scherm gaat, ziet het element met de focus dan nooit volledig onder de kop of de onderbalk
 * verdwijnen, ook niet bij grote tekst (de balken worden dan hoger).
 */
export function useVasteBalk(variabele: "--kop-hoogte" | "--onder-hoogte" | "--invoer-hoogte") {
  // Een ref-functie: de balk kan later verschijnen (bv. na het laden van de sessie).
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const html = document.documentElement;
    const zet = () => {
      // Verborgen (bv. de onderbalk op desktop) of niet vast (de invoerbalk op tablet) telt als 0.
      const vast = /^(fixed|sticky)$/.test(getComputedStyle(el).position);
      const h = vast && el.getClientRects().length ? el.getBoundingClientRect().height : 0;
      html.style.setProperty(variabele, `${Math.round(h)}px`);
    };
    zet();
    const waarnemer = new ResizeObserver(zet);
    waarnemer.observe(el);
    window.addEventListener("resize", zet);
    return () => {
      waarnemer.disconnect();
      window.removeEventListener("resize", zet);
      html.style.removeProperty(variabele);
    };
  }, [el, variabele]);
  return setEl;
}
