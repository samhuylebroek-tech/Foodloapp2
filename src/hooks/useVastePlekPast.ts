/**
 * BUG-205: een vaste knoppenbalk onderaan (sticky) past alleen als het scherm hoog genoeg is
 * in verhouding tot de tekstgrootte. Met tekst op 200 % op een telefoon (390 × 844) bleef er
 * tussen kop, vaste knop en onderbalk te weinig over: de vaste knop bedekte "Volgende week".
 *
 * Geeft `true` als het venster minstens `minRem` rem hoog is (rem = de echte lettergrootte van
 * de pagina, dus ook met grotere tekst). Zo niet, dan hoort de knop gewoon in de pagina.
 * Op de server en vóór de eerste meting: `true` (zoals vroeger).
 */
import { useEffect, useState } from "react";

export function vastePlekPast(hoogtePx: number, remPx: number, minRem = 40): boolean {
  if (!(hoogtePx > 0) || !(remPx > 0)) return true;
  return hoogtePx / remPx >= minRem;
}

export function useVastePlekPast(minRem = 40): boolean {
  const [past, setPast] = useState(true);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const meet = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      setPast(vastePlekPast(window.innerHeight, rem, minRem));
    };
    meet();
    window.addEventListener("resize", meet);
    // De tekstgrootte kan ook veranderen zonder resize (instelling, thema-klasse op <html>).
    const kijker = new MutationObserver(meet);
    kijker.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "class"],
    });
    return () => {
      window.removeEventListener("resize", meet);
      kijker.disconnect();
    };
  }, [minRem]);
  return past;
}
