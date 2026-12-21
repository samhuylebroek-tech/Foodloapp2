import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { gerechtFoto } from "@/lib/ai.functions";
import { controleerFoto, MIME, type BeeldType } from "@/lib/beveiliging/upload";

const BUCKET = "recipe-photos";

/** Snelle eerste controle op het opgegeven type (SVG nooit). De echte controle: controleerFoto. */
export function isAfbeelding(file: File) {
  return file.type.startsWith("image/") && !/svg|xml|html/i.test(file.type);
}

/**
 * Foto's van een telefoon zijn snel enkele megabytes. We verkleinen ze naar
 * maximaal 1600 pixels en bewaren als JPEG (PNG blijft PNG, voor doorzichtigheid).
 * M11: ook een kleine foto wordt altijd opnieuw getekend, zodat EXIF/GPS (waar de foto
 * genomen is) en andere metadata nooit mee opgeslagen worden. GIF blijft origineel.
 * Lukt tekenen niet (bv. HEIC in een browser die dat niet kent), dan het origineel.
 */
export async function verkleinFoto(file: File, maxZijde = 1600): Promise<File> {
  try {
    if (typeof document === "undefined" || file.type === "image/gif") return file;
    const bron = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
    const schaal = Math.min(1, maxZijde / Math.max(bron.width, bron.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bron.width * schaal);
    canvas.height = Math.round(bron.height * schaal);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bron, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(bron.src);
    const png = file.type === "image/png";
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, png ? "image/png" : "image/jpeg", 0.82),
    );
    if (!blob) return file;
    return new File([blob], png ? "foto.png" : "foto.jpg", {
      type: png ? "image/png" : "image/jpeg",
    });
  } catch {
    return file;
  }
}

const EXT: Record<BeeldType, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  gif: "gif",
  avif: "avif",
  heic: "heic",
};

/**
 * M11: maakt een foto klaar om te bewaren. Controleert de echte bytes (geen SVG/HTML/…
 * vermomd als foto), verkleint en wist metadata, en geeft het juiste type en de extensie.
 * Gooit "GEEN_AFBEELDING" of "TE_GROOT" (zelfde codes als voorheen).
 */
export async function maakFotoKlaar(
  file: File,
  maxZijde = 1600,
): Promise<{ bestand: File; type: string; ext: string }> {
  if (!isAfbeelding(file)) throw new Error("GEEN_AFBEELDING");
  try {
    await controleerFoto(file);
  } catch (e) {
    throw new Error((e as { code?: string }).code ?? "GEEN_AFBEELDING");
  }
  const klein = await verkleinFoto(file, maxZijde);
  // Wat we echt uploaden, nog eens op de bytes controleren.
  const type = await controleerFoto(klein).catch(() => null);
  if (!type) throw new Error("GEEN_AFBEELDING");
  return { bestand: klein, type: MIME[type], ext: EXT[type] };
}

export async function uploadRecipePhoto(file: File, userId: string) {
  const { bestand: klein, type, ext } = await maakFotoKlaar(file);
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, klein, {
    cacheControl: "3600",
    upsert: false,
    contentType: type,
  });
  if (error) throw error;
  return path;
}

export function useSignedUrl(path: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!path) {
      setUrl(null);
      return;
    }
    if (path.startsWith("http")) {
      setUrl(path);
      return;
    }
    supabase.storage
      .from(BUCKET)
      .createSignedUrl(path, 60 * 60)
      .then(({ data }) => {
        if (active) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      active = false;
    };
  }, [path]);

  return url;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function uploadDataUrl(dataUrl: string, userId: string) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const ext = blob.type.includes("png") ? "png" : "jpg";
  const file = new File([blob], `voorstel.${ext}`, { type: blob.type || "image/jpeg" });
  return uploadRecipePhoto(file, userId);
}

/** Maakt alleen bij een ontbrekende foto een passende gerechtfoto en bewaart ze privé. */
export async function zorgVoorReceptFoto(recipeId: string, titel: string, userId: string) {
  const { data: recept, error: leesFout } = await supabase
    .from("recipes")
    .select("image_url")
    .eq("id", recipeId)
    .maybeSingle();
  if (leesFout || !recept || recept.image_url) return recept?.image_url ?? null;

  const dataUrl = await gerechtFoto({ data: { titel } });
  if (!dataUrl) return null;
  const pad = await uploadDataUrl(dataUrl, userId);
  const wijzig = supabase.from("recipes").update({ image_url: pad }).eq("id", recipeId);
  const { data: bewaard, error } =
    recept.image_url === ""
      ? await wijzig.eq("image_url", "").select("image_url").maybeSingle()
      : await wijzig.is("image_url", null).select("image_url").maybeSingle();
  if (error || !bewaard?.image_url) {
    await supabase.storage.from(BUCKET).remove([pad]);
    return null;
  }
  return bewaard.image_url;
}
