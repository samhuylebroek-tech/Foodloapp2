/**
 * M9-D (D-05, BUG-087) — De afdelingsvolgorde van je voorkeurswinkel, ook op je andere toestellen
 * (en voor je gezin als de winkel gedeeld is, voorstel 0029).
 *
 * Nooit stil iets kwijt:
 * - dit toestel heeft de standaardvolgorde en je winkel een eigen volgorde → die van je winkel;
 * - je winkel heeft nog geen volgorde en dit toestel wel → eenmalig overgenomen naar je winkel;
 * - beide anders en verschillend → dit toestel blijft zoals het is (jij paste het hier aan);
 *   de volgende keer dat je de volgorde wijzigt, gaat ze naar je winkel.
 * Zonder voorkeurswinkel verandert er niets (volgorde per toestel, zoals vroeger).
 */
import { useEffect, useRef } from "react";
import type { CategorieId } from "@/lib/categorie";
import { bewaarVolgorde, isStandaard, leesVolgorde } from "@/lib/winkelvolgorde";
import { useMijnWinkels } from "./useMijnWinkels";

const zelfde = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

export function useGedeeldeVolgorde(zetLokaal: (v: CategorieId[]) => void) {
  const mijn = useMijnWinkels();
  const winkel = mijn.voorkeur;
  const gedaan = useRef<string | null>(null);
  useEffect(() => {
    if (mijn.laden || !winkel || gedaan.current === winkel.id) return;
    gedaan.current = winkel.id;
    const lokaal = leesVolgorde();
    if (winkel.categorieVolgorde.length) {
      if (isStandaard(lokaal) && !zelfde(lokaal, winkel.categorieVolgorde)) {
        bewaarVolgorde(winkel.categorieVolgorde);
        zetLokaal(winkel.categorieVolgorde);
      }
    } else if (!isStandaard(lokaal))
      void mijn.zetVolgorde(winkel.id, lokaal).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mijn.laden, winkel?.id]);
  return {
    winkel: winkel?.naam ?? null,
    /** Na een wijziging op dit toestel: ook bij je voorkeurswinkel bewaren. */
    deel: (v: CategorieId[]) => {
      if (winkel) void mijn.zetVolgorde(winkel.id, v).catch(() => undefined);
    },
  };
}
