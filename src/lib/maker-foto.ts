/**
 * M9 E-01 — profielfoto en omslag van een maker. Verkleind op het toestel (JPEG) en bewaard in
 * `maker-fotos/<gebruiker>/…` (voorstel 0031: alleen schrijven in je eigen map, lezen voor wie is
 * aangemeld). Getoond via een getekende link die na een uur vervalt. Zolang 0031 niet is
 * uitgevoerd, verschijnt er geen uploadknop en wordt er niets geüpload.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { maakFotoKlaar } from "@/lib/photos";

export const MAKER_FOTO_BUCKET = "maker-fotos";
/** Tabel uit voorstel 0031: bestaat ze, dan bestaan ook de bucket en de kolom social_links. */
export const MAKER_PROFIEL_MODULE = "maker_weergaven";
const MAX_BYTES = 5 * 1024 * 1024;

/** Alleen een pad in een eigen map; nooit een externe link (zelfde regel als de databank). */
export function isMakerFotoPad(pad: unknown, userId?: string): pad is string {
  if (typeof pad !== "string") return false;
  const m = pad.match(/^([0-9a-f-]{36})\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/i);
  return !!m && (!userId || m[1] === userId);
}

export async function uploadMakerFoto(
  file: File,
  userId: string,
  soort: "foto" | "omslag",
): Promise<string> {
  // M11: echte foto (bytes), metadata gewist; alleen jpg/png/webp mogen in deze map.
  const { bestand: klein, type, ext } = await maakFotoKlaar(file, soort === "omslag" ? 1600 : 600);
  if (klein.size > MAX_BYTES) throw new Error("TE_GROOT");
  if (!["jpg", "png", "webp"].includes(ext)) throw new Error("GEEN_AFBEELDING");
  const pad = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(MAKER_FOTO_BUCKET).upload(pad, klein, {
    cacheControl: "3600",
    upsert: false,
    contentType: type,
  });
  if (error) throw error;
  return pad;
}

export async function verwijderMakerFoto(pad: string) {
  await supabase.storage.from(MAKER_FOTO_BUCKET).remove([pad]);
}

export function useMakerFotoUrl(pad: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let actief = true;
    if (!isMakerFotoPad(pad)) {
      setUrl(null);
      return;
    }
    void supabase.storage
      .from(MAKER_FOTO_BUCKET)
      .createSignedUrl(pad, 60 * 60)
      .then(({ data }) => {
        if (actief) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      actief = false;
    };
  }, [pad]);
  return url;
}
