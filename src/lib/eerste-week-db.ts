/**
 * M1 — "Je eerste week": het gezin bewaren (groep, jezelf als mee-eter, gezinsleden zonder account
 * en, met toestemming, hun allergieën en dieet). Alleen als de gezinsprofielen bestaan
 * (huishouden_leden / lid_voeding, voorstel 0010); anders niets op het account (zie eerste-week.ts).
 */
import { supabase } from "@/integrations/supabase/client";
import { controleerTabel } from "@/lib/module-beschikbaar";
import { LEGE_VOEDING } from "@/lib/persoonlijke-voeding";
import { bewaarLidVoeding, haalHuishouden, voegLidToe } from "@/lib/voeding-db";
import type { gezinsPlan } from "./eerste-week";

/** Bestaan de gezinsprofielen al (migratie 0010)? Een netwerkfout telt als "nee" (veilig). */
export async function gezinsprofielenBeschikbaar(): Promise<boolean> {
  try {
    return (await controleerTabel("huishouden_leden")) && (await controleerTabel("lid_voeding"));
  } catch {
    return false;
  }
}

/** Je actieve gezin, of een nieuw "Ons gezin" met jou als eigenaar. */
async function zorgVoorGezin(userId: string): Promise<string> {
  const { data: lid } = await supabase
    .from("group_members")
    .select("group_id")
    .eq("user_id", userId)
    .eq("status", "actief")
    .limit(1)
    .maybeSingle();
  if (lid?.group_id) return lid.group_id as string;
  const { data: groep, error } = await supabase
    .from("groups")
    .insert({ naam: "Ons gezin", owner_id: userId })
    .select("id")
    .single();
  if (error || !groep) throw error ?? new Error("Gezin maken lukte niet");
  // In productie zet de databank de eigenaar zelf in group_members; zo niet, dan hier.
  const { data: al } = await supabase
    .from("group_members")
    .select("id")
    .eq("group_id", groep.id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!al)
    await supabase
      .from("group_members")
      .insert({ group_id: groep.id, user_id: userId, rol: "eigenaar", status: "actief" } as never);
  return groep.id as string;
}

/**
 * Bewaart het gezin. Geeft het aantal bewaarde leden (zonder jezelf). Bestaande leden met
 * dezelfde naam worden niet dubbel aangemaakt.
 */
export async function bewaarGezin(
  userId: string,
  mijnNaam: string,
  plan: ReturnType<typeof gezinsPlan>,
): Promise<{ groupId: string; leden: number }> {
  const groupId = await zorgVoorGezin(userId);
  const huidig = await haalHuishouden(groupId);
  const bestaand = huidig.data.leden;
  if (!bestaand.some((l) => l.user_id === userId))
    await voegLidToe({
      group_id: groupId,
      naam: mijnNaam.split(" ")[0] || "Ik",
      rol: "volwassene",
      user_id: userId,
      beheerder_id: userId,
    });
  const nu = new Date().toISOString();
  let n = 0;
  for (const l of plan.leden) {
    const al = bestaand.find((b) => !b.user_id && b.naam.toLowerCase() === l.naam.toLowerCase());
    const id =
      al?.id ??
      (await voegLidToe({
        group_id: groupId,
        naam: l.naam,
        rol: l.rol,
        user_id: null,
        beheerder_id: userId,
      }));
    if (l.voeding)
      await bewaarLidVoeding(
        id,
        {
          ...LEGE_VOEDING,
          allergieen: l.voeding.allergieen,
          dieet: l.voeding.dieet && l.voeding.dieet !== "alles" ? l.voeding.dieet : null,
        },
        // Jij beheert dit profiel en gaf toestemming; de reden blijft binnen het gezin privé.
        { door: userId, soort: "beheerder", delen: false, op: nu },
      );
    n++;
  }
  return { groupId, leden: n };
}
