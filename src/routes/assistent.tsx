/**
 * "Vraag Foodlo" (M3): één assistent voor Vandaag, Week, Lijst, recept en kookstand.
 *
 * Je vraagt iets in je eigen woorden ("maak mijn week goedkoper", "maak dit voor 6 zonder noten",
 * "we eten geen koriander" …). Foodlo herkent het met vaste regels (zonder AI), maakt een voorstel
 * met de verschillen en voert pas iets uit na "Doe maar" (één keer ongedaan maken). "Nee"
 * verandert niets. Redenen van gezinsleden die niet gedeeld zijn, staan nergens.
 * Het gesprek zelf zit in `VraagFoodlo` (components/assistent).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { VraagFoodlo } from "@/components/assistent/VraagFoodlo";

type Van = "vandaag" | "week" | "lijst" | "recept" | "kookstand";
type Zoek = { van?: Van; vraag?: string; verzameling?: string; recept?: string };

const VAN: readonly Van[] = ["vandaag", "week", "lijst", "recept", "kookstand"];

export const Route = createFileRoute("/assistent")({
  validateSearch: (s: Record<string, unknown>): Zoek => ({
    ...(typeof s["van"] === "string" && (VAN as readonly string[]).includes(s["van"])
      ? { van: s["van"] as Van }
      : {}),
    ...(typeof s["vraag"] === "string" && s["vraag"].trim()
      ? { vraag: s["vraag"].slice(0, 200) }
      : {}),
    ...(typeof s["verzameling"] === "string" && /^[0-9a-f-]{36}$/i.test(s["verzameling"])
      ? { verzameling: s["verzameling"] }
      : {}),
    ...(typeof s["recept"] === "string" && /^[0-9a-z-]{3,64}$/i.test(s["recept"])
      ? { recept: s["recept"] }
      : {}),
  }),
  head: () => ({
    meta: [
      { title: "Vraag Foodlo – Foodlo" },
      {
        name: "description",
        content:
          "Vraag Foodlo iets in je eigen woorden: je week plannen, een recept aanpassen, je lijst, wat je in huis hebt …",
      },
    ],
  }),
  component: AssistentPagina,
});

const TERUG: Record<
  "vandaag" | "week" | "lijst",
  { to: "/" | "/planner" | "/boodschappen"; tekst: string }
> = {
  vandaag: { to: "/", tekst: "Terug naar Vandaag" },
  week: { to: "/planner", tekst: "Terug naar Week" },
  lijst: { to: "/boodschappen", tekst: "Terug naar je lijst" },
};

const KLAS = "inline-flex min-h-12 items-center gap-2 text-base font-semibold text-primary";

function AssistentPagina() {
  const { van, vraag, verzameling, recept } = Route.useSearch();
  const scherm: Van = recept ? (van === "kookstand" ? "kookstand" : "recept") : (van ?? "week");
  return (
    <AppShell
      title="Vraag Foodlo"
      ondertitel={
        recept
          ? "Vraag iets over dit recept: porties, zonder iets, past het voor iedereen …"
          : "Vraag Foodlo iets over je week, je recepten of je lijst."
      }
    >
      <div className="mx-auto max-w-3xl space-y-6 pb-8">
        {verzameling ? (
          <Link to="/verzamelingen/$id" params={{ id: verzameling }} className={KLAS}>
            <ArrowLeft className="size-5" aria-hidden />
            Terug naar de verzameling
          </Link>
        ) : recept ? (
          <Link
            to="/recepten/$id"
            params={{ id: recept }}
            search={scherm === "kookstand" ? { koken: true } : {}}
            className={KLAS}
          >
            <ArrowLeft className="size-5" aria-hidden />
            {scherm === "kookstand" ? "Terug naar het koken" : "Terug naar het recept"}
          </Link>
        ) : (
          <Link to={TERUG[scherm as "vandaag" | "week" | "lijst"].to} className={KLAS}>
            <ArrowLeft className="size-5" aria-hidden />
            {TERUG[scherm as "vandaag" | "week" | "lijst"].tekst}
          </Link>
        )}
        <VraagFoodlo
          scherm={scherm}
          receptId={recept}
          beginVraag={vraag}
          verzameling={verzameling}
        />
      </div>
    </AppShell>
  );
}
