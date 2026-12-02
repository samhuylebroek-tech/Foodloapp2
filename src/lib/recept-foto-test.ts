/**
 * A-011 — Testmodus voor "Foto van recept" in de demo (geen AI-sleutel, geen credits).
 * Geeft altijd hetzelfde, duidelijk gelabelde voorbeeld terug, zodat de stroom (foto kiezen →
 * nakijken → bewaren) te zien en te testen is. De foto zelf wordt NIET gelezen; dat staat ook in
 * de omschrijving en in de melding. In productie loopt alles via de echte dienst (met credits).
 */
import type { ImportedRecipe } from "@/lib/ai.functions";

export const TESTMODUS_FOTO_MELDING =
  "Testmodus: dit is een vast voorbeeld. De foto werd niet echt gelezen (geen AI in de demo).";

export function testFotoRecept(soort: "foto" | "gerecht"): ImportedRecipe {
  return {
    title: soort === "foto" ? "Pompoensoep (testvoorbeeld)" : "Gerecht op de foto (testvoorbeeld)",
    description: TESTMODUS_FOTO_MELDING,
    servings: 4,
    prep_minutes: 15,
    cook_minutes: 25,
    category: "soep",
    difficulty: "makkelijk",
    tags: ["testmodus"],
    ingredients: [
      { name: "pompoen", quantity: 1, unit: "kg" },
      { name: "ui", quantity: 1, unit: "" },
      { name: "groentebouillon", quantity: 1, unit: "l" },
      { name: "room", quantity: 10, unit: "cl" },
    ],
    instructions: [
      "Snij de pompoen en de ui in stukken.",
      "Stoof ze 5 minuten in een beetje olie.",
      "Giet de bouillon erbij en laat 20 minuten koken.",
      "Mix fijn en roer de room erdoor.",
    ],
    image_url: null,
    bron: "testmodus",
    ...(soort === "gerecht" ? { is_suggestie: true } : {}),
  };
}
