import { useEffect, useRef, useState } from "react";
import { behoudSysteemTags, zonderSysteemTags } from "@/lib/sponsor-herkomst";
import { ReceptVoorbeeld } from "@/components/ReceptVoorbeeld";
import { lijstUitleg, planVervang, receptGewijzigd, wijzigMenu } from "@/lib/kringloop-db";
import { useNavigate, Link as RouterLink } from "@tanstack/react-router";
import {
  BookOpen,
  Camera,
  Link2,
  Loader2,
  Sparkles,
  ChevronDown,
  Pencil,
  Search,
  X,
  ImagePlus as ImageIcon,
  FileText,
  Video,
  FileUp,
  ArrowUp,
  ArrowDown,
  Trash2,
  Smartphone,
} from "lucide-react";
import { DicteerKnop } from "@/components/capture/Spraak";
import { bronVermelding, leesBestand } from "@/lib/capture/bestand";
import { voegDictaatToe } from "@/lib/capture/spraak";
import {
  blobNaarDataUrl,
  leesFotosOpToestel,
  MAX_FOTOS,
  OCR_NIET_BESCHIKBAAR,
  textDetectorKlasse,
  fotoLeesKost,
  verkleinVoorAi,
  verschuif,
} from "@/lib/capture/foto";
import { DEEL_MELDINGEN, isDeelMelding } from "@/lib/capture/delen";
import { haalGedeeldeFotosEenmaal } from "@/lib/capture/gedeelde-foto";
import { markeerNetBewaard } from "@/lib/capture/na-bewaren";
import { toast } from "sonner";
import { isDemoOmgeving } from "@/lib/assistent/adapter";
import { TESTMODUS_FOTO_MELDING, testFotoRecept } from "@/lib/recept-foto-test";
import { supabase } from "@/integrations/supabase/client";
import { eigenId } from "@/lib/zichtbare-eigenaren";
import { useAuth } from "@/hooks/useAuth";
import { uploadRecipePhoto, uploadDataUrl, fileToDataUrl, isAfbeelding, zorgVoorReceptFoto } from "@/lib/photos";
import { FotoKiezer } from "@/components/FotoKiezer";
import {
  importRecipeFromUrl,
  importRecipeFromText,
  importRecipeFromScreenshot,
  recognizeIngredients,
  recipeFromPhoto,
  gerechtFoto,
  gerechtVoorstellen,
  receptVanNaam,
  zoekReceptenOpWeb,
  haalAfbeelding,
  verbeterStappen,
  type GerechtVoorstel,
  type WebResultaat,
  type ImportedRecipe,
} from "@/lib/ai.functions";
import { CATEGORIES, DIFFICULTIES, type Ingredient, type Recipe } from "@/lib/types";
import {
  bewaardeEetstijl,
  EETSTIJLEN,
  eetstijlUitTags,
  soortLabel,
  tagsMetEetstijl,
  type Eetstijl,
} from "@/lib/recept-keuzes";
import { bepaalDieet } from "@/lib/dieet";
import { useVoorkeuren } from "@/lib/voorkeuren";
import { schatPersonen } from "@/lib/porties";
import { parseIngredientText, ingredientToLine } from "@/lib/ingredienten";
import { kiesSoort, raadSoort } from "@/lib/soort";
import { Voedingswaarden } from "@/components/Voedingswaarden";
import { koppelStappen, normaliseer, type StapKoppeling } from "@/lib/stap-ingredienten";
import { netteStap } from "@/lib/tekst-opkuis";
import {
  BronRegel,
  DubbelMelding,
  dubbelVoor,
  ImportFout,
  NakijkLabel,
  NakijkVeiligheid,
  OnzekerLijst,
  useEigenReceptenVoorDubbel,
  type Alternatief,
  type ImportFoutInfo,
  type NakijkBron,
} from "@/components/recept/NakijkHulp";
import { leesReceptTekst, type Onzeker } from "@/lib/recept-tekst";
import { onzekerVelden } from "@/lib/nakijken";
import { eersteLink, herkenVideoLink } from "@/lib/video-link";
import { NieuwReceptControle } from "@/components/veiligheid/EtersOordeel";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { creditOverzicht } from "@/lib/credits.functions";

import { RecipePhoto } from "@/components/RecipePhoto";
import {
  StappenControle,
  StappenKeuze,
  StappenKop,
  StappenNavigatie,
} from "@/components/recept/StappenInvoer";
import { VolgordeLijst } from "@/components/recept/VolgordeLijst";
import { telbareRegels, verplaatsRegel, wisselSleutels } from "@/lib/volgorde";
import {
  bewaarStappenKeuze,
  leesStappenKeuze,
  toonInStap,
  volgendeStap,
  vorigeStap,
  type ReceptStap,
} from "@/lib/recept-stappen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ReceptApparatuur } from "@/components/recept/ReceptApparatuur";
import { bewaarVereisten, leesVereisten } from "@/lib/planner/vereisten-db";
import type { Apparaat } from "@/lib/planner/apparatuur";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Manier = "zoek" | "link" | "tekst" | "foto" | "bestand" | "video" | "zelf";

/** M4: waar de tekst in het plakveld vandaan komt (voor de bronvermelding). */
type TekstBron = { soort: "bestand"; naam: string } | { soort: "dictee" } | null;

/** M4: een gekozen foto van een receptbladzijde (meerdere = samen één recept). */
type GekozenFoto = { id: string; bestand: File; voorbeeld: string };

const PLATFORM_NAAM: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  facebook: "Facebook",
  pinterest: "Pinterest",
  website: "de website",
};

/** Foto onleesbaar of AI niet beschikbaar: uitleg en alternatieven, nooit een leeg scherm. */
const FOUT_FOTO: ImportFoutInfo = {
  titel: "We konden de foto niet lezen",
  uitleg:
    "Neem de foto recht van boven, met goed licht en de hele bladzijde in beeld. Of plak de tekst, of typ het recept zelf over.",
  alternatieven: ["tekst", "zelf"],
};

export function RecipeForm({
  recipe,
  ingredients,
  gedeeld,
  koppelMaaltijd,
  startNaam,
}: {
  recipe?: Recipe;
  ingredients?: Ingredient[];
  gedeeld?: {
    title?: string | undefined;
    text?: string | undefined;
    url?: string | undefined;
    /** M4: naam van een gedeeld bestand waar de tekst uit komt. */
    bestand?: string | undefined;
    /** M4: melding van het deelmenu (foto, scan, oud Word …). */
    melding?: string | undefined;
    /** A-056 (M6): id van gedeelde foto's die de service worker even op dit toestel bewaarde. */
    gedeeldefoto?: string | undefined;
  };
  /** Geplande maaltijd (zonder recept) die na bewaren aan dit recept gekoppeld wordt. */
  koppelMaaltijd?: string | undefined;
  /** Naam die al bekend is (bv. vanuit het weekmenu): meteen zelf invoeren. */
  startNaam?: string | undefined;
}) {
  const { user } = useAuth();
  const { taal } = useVoorkeuren();
  const navigate = useNavigate();

  const gedeeldeTekst = [gedeeld?.title, gedeeld?.text].filter(Boolean).join("\n\n");
  const gedeeldeLink = gedeeld?.url ?? eersteLink([gedeeld?.text, gedeeld?.title].join(" ")) ?? "";
  // Fase 2 (delen naar de app): een video-link gaat naar "Video-link", alleen tekst naar
  // "Tekst plakken", een gewone link naar "Link plakken". Er wordt niets vanzelf bewaard.
  const gedeeldeVideo = herkenVideoLink(gedeeldeLink);
  const gedeeldeTekstZonderLink = gedeeldeLink
    ? gedeeldeTekst.replace(gedeeldeLink, "").trim()
    : gedeeldeTekst;
  const deelMelding = isDeelMelding(gedeeld?.melding) ? gedeeld.melding : null;
  const gedeeldeFotoId = gedeeld?.gedeeldefoto ?? null;
  const startManier: Manier = startNaam
    ? "zelf"
    : gedeeldeFotoId || deelMelding === "foto" || deelMelding === "scan"
      ? "foto"
      : deelMelding
        ? "bestand"
        : gedeeldeVideo
          ? "video"
          : !gedeeldeLink && gedeeldeTekst.trim()
            ? "tekst"
            : "link";

  const [manier, setManierRuw] = useState<Manier>(startManier);
  // Vriendelijke foutmelding met alternatieven (link onbereikbaar, geen recept, foto onleesbaar).
  const [importFout, setImportFout] = useState<ImportFoutInfo | null>(
    deelMelding
      ? {
          ...DEEL_MELDINGEN[deelMelding],
          alternatieven: deelMelding === "foto" || deelMelding === "scan" ? [] : ["tekst", "zelf"],
        }
      : null,
  );
  // M4: bron van de tekst (gedeeld bestand of ingesproken), foto's als één recept, bestand lezen.
  const [tekstBron, setTekstBron] = useState<TekstBron>(
    gedeeld?.bestand && !deelMelding && gedeeld.text
      ? { soort: "bestand", naam: gedeeld.bestand }
      : null,
  );
  const [fotos, setFotos] = useState<GekozenFoto[]>([]);
  const [fotosBezig, setFotosBezig] = useState<"" | "toestel" | "ai">("");
  const [bestandBezig, setBestandBezig] = useState(false);
  const [ocrKan, setOcrKan] = useState(false);
  useEffect(() => setOcrKan(textDetectorKlasse() !== null), []);
  useEffect(
    () => () => fotos.forEach((f) => URL.revokeObjectURL(f.voorbeeld)),
    // Alleen bij het verlaten van het scherm opruimen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // P2-fix: "Bewaren" bovenaan en de vaste "Klaar"-balk pas na een gekozen bron (anders dekken
  // ze de keuzes af en staan er twee hoofdknoppen).
  const [bronGekozen, setBronGekozen] = useState(
    Boolean(recipe) ||
      Boolean(startNaam) ||
      Boolean(gedeeldeTekst.trim() || gedeeldeLink) ||
      Boolean(deelMelding) ||
      Boolean(gedeeldeFotoId),
  );
  function setManier(m: Manier) {
    setManierRuw(m);
    setImportFout(null);
    setBronGekozen(true);
  }
  // Video-link (fase 2): alleen de link en de bronvermelding, nooit de video zelf.
  const [videoUrl, setVideoUrl] = useState(gedeeldeVideo ? gedeeldeLink : "");
  const [videoTekst, setVideoTekst] = useState(gedeeldeVideo ? gedeeldeTekstZonderLink : "");
  const [videoMaker, setVideoMaker] = useState(gedeeldeVideo?.maker ?? "");
  const [videoFout, setVideoFout] = useState<string | null>(null);
  const [ingevuld, setIngevuld] = useState(Boolean(recipe) || Boolean(startNaam));

  const [title, setTitle] = useState(recipe?.title ?? startNaam ?? "");
  const [description, setDescription] = useState(recipe?.description ?? "");
  // Vragen naar het aantal personen doen we niet hier, maar pas bij het eerste
  // inplannen of koken. Voor de voedingswaarden schatten we het aantal zelf.
  const [servings, setServings] = useState(String(recipe?.servings ?? ""));
  const [prep, setPrep] = useState(String(recipe?.prep_minutes ?? 15));
  const [cook, setCook] = useState(String(recipe?.cook_minutes ?? 20));
  const [category, setCategory] = useState(recipe?.category ?? "hoofdgerecht");
  // Zodra jij zelf een soort kiest, laten we de automatische gok los.
  const [soortHandmatig, setSoortHandmatig] = useState(Boolean(recipe));
  const [difficulty, setDifficulty] = useState(recipe?.difficulty ?? "makkelijk");
  // M10 D-01: systeemlabels (bv. "gesponsord" op een kopie) zijn niet bewerkbaar en gaan altijd mee.
  const [tags, setTags] = useState(zonderSysteemTags(recipe?.tags).join(", "));
  const [eetstijl, setEetstijl] = useState<Eetstijl>(eetstijlUitTags(recipe?.tags ?? []));
  // Eetstijl raden we mee (zoals de soort) tot jij zelf kiest. Vroeger stond een
  // nieuw recept altijd op "vegetarisch", ook stoofvlees (BUG-028).
  const [eetstijlHandmatig, setEetstijlHandmatig] = useState(
    bewaardeEetstijl(recipe?.tags ?? []) !== null,
  );
  const [photoPath, setPhotoPath] = useState<string | null>(recipe?.image_url ?? null);
  const [voorbeeldTonen, setVoorbeeldTonen] = useState(false);
  const [sourceUrl, setSourceUrl] = useState(recipe?.source_url ?? gedeeldeLink);
  const [ingredientTekst, setIngredientTekst] = useState(
    (ingredients ?? []).map(ingredientToLine).join("\n"),
  );
  const [stappenTekst, setStappenTekst] = useState((recipe?.instructions ?? []).join("\n"));
  const [stapKeuze, setStapKeuze] = useState<StapKoppeling>(recipe?.step_ingredients ?? {});
  // P1: apparatuur die het recept vraagt (null = wat Foodlo herkent uit de tekst).
  const [apparatuurZelf, setApparatuurZelf] = useState<Apparaat[] | null>(null);
  const [apparatuurAangepast, setApparatuurAangepast] = useState(false);
  useEffect(() => {
    if (!recipe?.id) return;
    let weg = false;
    void leesVereisten([recipe.id]).then((v) => {
      if (!weg && v[recipe.id]) setApparatuurZelf(v[recipe.id]!);
    });
    return () => {
      weg = true;
    };
  }, [recipe?.id]);
  const [meerDetails, setMeerDetails] = useState(false);
  // Stap voor stap (beginners, alleen bij een nieuw recept): velden blijven bestaan, alleen verborgen.
  const [stapsgewijs, setStapsgewijs] = useState(false);
  const [stap, setStap] = useState<ReceptStap>(1);
  useEffect(() => {
    if (!recipe) setStapsgewijs(leesStappenKeuze());
  }, [recipe]);
  // A-015: eerst de keuze; ingrediënten, bereiding, foto en details pas na een keuze, na een
  // naam of bij een bestaand recept. De naam staat er altijd (snel zelf beginnen).
  const toon = (blok: ReceptStap) =>
    toonInStap(stapsgewijs, stap, blok) && (blok === 1 || formulierZichtbaar());
  // Spelling en grammatica van de stappen laten nakijken
  const [taalBezig, setTaalBezig] = useState(false);
  const [taalVoorstel, setTaalVoorstel] = useState<string[] | null>(null);
  const verbeterStappenFn = useServerFn(verbeterStappen);

  // Stappen en ingrediënten zoals ze nu in het formulier staan
  const stappen = stappenTekst
    .split("\n")
    .map((s) => s.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean);
  const formIngredienten = parseIngredientText(ingredientTekst);
  const stapKoppeling = koppelStappen(stappen, formIngredienten, stapKeuze);
  // Ruwe schatting van het aantal personen op basis van de hoeveelheden.
  const schatting = schatPersonen(formIngredienten);

  /** Zet een ingrediënt aan of uit bij een stap; vanaf dan telt de eigen keuze. */
  function wisselStapIngredient(stapIndex: number, naam: string) {
    setStapKeuze((vorig) => {
      const huidig =
        vorig[String(stapIndex)] ??
        (stapKoppeling[stapIndex] ?? []).map((tr) => formIngredienten[tr.idx]!.name);
      const staatAan = huidig.some((n) => normaliseer(n) === normaliseer(naam));
      const nieuw = staatAan
        ? huidig.filter((n) => normaliseer(n) !== normaliseer(naam))
        : [...huidig, naam];
      return { ...vorig, [String(stapIndex)]: nieuw };
    });
  }

  /** Laat Foodlo de spelling en grammatica van de stappen nakijken. */
  async function kuisTekstOp() {
    if (!stappen.length) return;
    setTaalBezig(true);
    try {
      const verbeterd = await verbeterStappenFn({ data: { stappen } });
      setTaalVoorstel(verbeterd.map((s) => netteStap(s)));
    } catch {
      toast.error("Opschonen lukte niet");
    } finally {
      setTaalBezig(false);
    }
  }

  const [importUrl, setImportUrl] = useState(gedeeldeVideo ? "" : gedeeldeLink);
  const [vrijeTekst, setVrijeTekst] = useState(
    gedeeldeVideo ? "" : gedeeldeLink ? gedeeldeTekstZonderLink : gedeeldeTekst,
  );

  const [importInfo, setImportInfo] = useState<
    { platform: string; gratis: boolean; ontbrekend: string[] } | null
  >(null);

  const [importing, setImporting] = useState(false);
  const [lezenTekst, setLezenTekst] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [suggereren, setSuggereren] = useState(false);
  const [screenshotBezig, setScreenshotBezig] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  // Automatisch bewaren als concept, zodat je nooit werk verliest.
  const [conceptId, setConceptId] = useState<string | null>(null);
  const [autoStatus, setAutoStatus] = useState<"" | "bezig" | "ok">("");
  const conceptBezig = useRef(false);
  // BUG-055: een autosave die mislukt of tijdens een vorige valt, opnieuw proberen.
  const [conceptTik, setConceptTik] = useState(0);
  const conceptOpnieuw = useRef(false);
  const conceptPogingen = useRef(0);
  // BUG-031: een concept dat nog onderweg is mag bij Bewaren geen tweede recept opleveren.
  const conceptIdRef = useRef<string | null>(null);
  const conceptBelofte = useRef<Promise<void> | null>(null);
  const bewarenBezig = useRef(false);
  // Zodra het echte bewaren begon, schrijft het concept niets meer (anders kunnen
  // ingrediënten dubbel in de databank komen).
  const definitiefBewaard = useRef(false);
  const [voorstelFoto, setVoorstelFoto] = useState<string | null>(null);
  const [fotoBezig, setFotoBezig] = useState(false);
  const [fotoGeweigerd, setFotoGeweigerd] = useState(false);
  const laatsteFotoTitel = useRef("");

  // Een gerecht zoeken op naam
  const [zoekTerm, setZoekTerm] = useState("");
  const [zoekBezig, setZoekBezig] = useState(false);
  const [voorstellen, setVoorstellen] = useState<GerechtVoorstel[] | null>(null);
  const [webResultaten, setWebResultaten] = useState<WebResultaat[] | null>(null);
  const [webBezig, setWebBezig] = useState(false);
  const [webOphalen, setWebOphalen] = useState<string | null>(null);
  const [uitschrijven, setUitschrijven] = useState<string | null>(null);
  // Voorbeeld van een gevonden recept: eerst bekijken/aanpassen, dan pas overnemen.
  const [voorbeeld, setVoorbeeld] = useState<ImportedRecipe | null>(null);
  const [vbTitel, setVbTitel] = useState("");
  const [vbIngredienten, setVbIngredienten] = useState("");
  const [vbStappen, setVbStappen] = useState("");
  const [vbSoort, setVbSoort] = useState<string>("hoofdgerecht");
  const [vensterOpen, setVensterOpen] = useState(false);
  const [vbBezig, setVbBezig] = useState(false);
  const [vbFout, setVbFout] = useState<string | null>(null);
  // Foto van het gevonden recept: je kan ze weigeren met het kruisje.
  const [vbFotoWeg, setVbFotoWeg] = useState(false);
  const [controleOpen, setControleOpen] = useState(false);
  // Nakijkscherm (fase 2): waar het recept vandaan komt en wat zeker nagekeken moet worden.
  const [vbBron, setVbBron] = useState<NakijkBron | null>(null);
  const [vbVast, setVbVast] = useState<Onzeker[]>([]);
  // Recepten die we al op de achtergrond ophaalden, per weblink.
  const vooruitCache = useRef<Map<string, Promise<ImportedRecipe>>>(new Map());

  /** Sluit het venster en maakt alles leeg. */
  function sluitVenster() {
    setVensterOpen(false);
    setVoorbeeld(null);
    setVbBezig(false);
    setVbFout(null);
  }

  /** Toont het gevonden recept in een venster om na te kijken. Niets wordt vooraf bewaard. */
  function toonVoorbeeld(data: ImportedRecipe, bron: NakijkBron = { soort: "zoek" }) {
    setImportFout(null);
    setVbBron({ ...bron, url: bron.url ?? data.source_url ?? null });
    setVbVast(onzekerVelden(data).filter((o) => o.veld === "gok"));
    setVbFotoWeg(false);
    setVensterOpen(true);
    setVbBezig(false);
    setVbFout(null);
    setVoorbeeld(data);
    setVbTitel(data.title);
    setVbIngredienten(
      data.ingredients
        .map((i) => ingredientToLine({ name: i.name, quantity: i.quantity, unit: i.unit ?? "" }))
        .join("\n"),
    );
    setVbStappen(data.instructions.join("\n"));
    setVbSoort(
      kiesSoort(
        data.category,
        data.title,
        data.tags,
        data.ingredients.map((i) => i.name),
      ),
    );
  }

  /** Bouwt het nagekeken recept uit de velden in het venster. */
  function voorbeeldRecept(): ImportedRecipe | null {
    if (!voorbeeld) return null;
    return {
      ...voorbeeld,
      title: vbTitel.trim() || voorbeeld.title,
      ingredients: parseIngredientText(vbIngredienten).map((i) => ({
        name: i.name,
        quantity: i.quantity,
        unit: i.unit ?? "",
      })),
      category: vbSoort,
      instructions: vbStappen
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    };
  }

  /** Neemt het nagekeken voorbeeld over in het formulier om nog aan te passen. */
  function bevestigVoorbeeld() {
    const bijgewerkt = voorbeeldRecept();
    if (!bijgewerkt) return;
    vulIn(bijgewerkt);
    if (vbFotoWeg) setPhotoPath(null);
    if (bijgewerkt.source_url) setSourceUrl(bijgewerkt.source_url);
    sluitVenster();
    toast.success("Het recept staat in het formulier. Sla het op als het klopt.");
  }

  /** Bewaart het nagekeken recept meteen bij jouw gerechten. */
  async function bewaarVoorbeeld() {
    const r = voorbeeldRecept();
    if (!r) return;
    vulIn(r);
    if (vbFotoWeg) setPhotoPath(null);
    if (r.source_url) setSourceUrl(r.source_url);
    sluitVenster();
    await handleSave({
      title: r.title,
      description: r.description,
      servings: Number(r.servings) || 1,
      prep: Number(r.prep_minutes) || 0,
      cook: Number(r.cook_minutes) || 0,
      category: kiesSoort(
        r.category,
        r.title,
        r.tags,
        r.ingredients.map((i) => i.name),
      ),
      difficulty: DIFFICULTIES.includes(r.difficulty as never) ? r.difficulty : "makkelijk",
      tags: r.tags.map((t) => t.trim().toLowerCase()).filter(Boolean),
      stappen: r.instructions,
      ingredienten: r.ingredients
        .map((i) => ingredientToLine({ name: i.name, quantity: i.quantity, unit: i.unit ?? "" }))
        .join("\n"),
      sourceUrl: r.source_url ?? null,
      imageUrl: vbFotoWeg ? null : (r.image_url ?? null),
    });
  }
  const bestaande = useQuery({
    queryKey: ["gerecht-zoeken", zoekTerm.trim().toLowerCase()],
    enabled: zoekTerm.trim().length > 2,
    queryFn: async () => {
      // Alleen eigen recepten: anders zou deze controle titels van anderen tonen (BUG-105).
      const ik = await eigenId();
      if (!ik) return [];
      const { data } = await supabase
        .from("recipes")
        .select("id, title, image_url, user_id")
        .eq("user_id", ik)
        .is("deleted_at", null)
        .ilike("title", `%${zoekTerm.trim()}%`)
        .limit(5);
      return data ?? [];
    },
  });

  const creditFn = useServerFn(creditOverzicht);
  const credits = useQuery({ queryKey: ["credits"], queryFn: () => creditFn(), enabled: !!user, retry: false });
  const qc = useQueryClient();

  function kost(feature: string): number {
    return credits.data?.kosten.find((k) => k.feature === feature)?.credit_cost ?? 0;
  }

  const laagSaldo =
    credits.data != null && credits.data.saldo <= credits.data.waarschuwingVanaf;


  /** Waarschuwt vooraf als het saldo te laag is. Gewone functies blijven altijd werken. */
  function magStarten(feature: string, aantal = 1): boolean {
    const c = kost(feature) * aantal;
    const saldo = credits.data?.saldo ?? 0;
    if (c > 0 && saldo < c) {
      toast.error(`Hiervoor heb je ${c} credits nodig. Je hebt er nog ${saldo}.`);
      return false;
    }
    return true;
  }

  function meldFout(err: unknown, standaard: string) {
    void qc.invalidateQueries({ queryKey: ["credits"] });
    toast.error(err instanceof Error && err.message.length < 300 ? err.message : standaard);
  }

  function naAiActie() {
    void qc.invalidateQueries({ queryKey: ["credits"] });
  }

  async function maakVoorstelFoto() {
    const naam = title.trim();
    if (!naam || fotoBezig) return;
    if (!magStarten("foto_maken")) return;
    laatsteFotoTitel.current = naam;
    setFotoBezig(true);
    try {
      const url = await gerechtFoto({ data: { titel: naam } });
      if (url) setVoorstelFoto(url);
      naAiActie();
    } catch (err) {
      meldFout(err, "De foto kon niet gemaakt worden");
    } finally {
      setFotoBezig(false);
    }
  }


  function verwijderFoto() {
    setPhotoPath(null);
    setVoorstelFoto(null);
    setFotoGeweigerd(true);
  }

  // Bewust geen automatische AI-foto: slimme functies starten alleen als jij erop tikt.


  // Raadt de soort mee terwijl je typt, tot je zelf een soort kiest.
  useEffect(() => {
    if (soortHandmatig) return;
    if (!title.trim() && !ingredientTekst.trim()) return;
    setCategory(
      raadSoort(
        title,
        tags.split(",").map((t) => t.trim()),
        parseIngredientText(ingredientTekst).map((i) => i.name),
      ),
    );
  }, [title, tags, ingredientTekst, soortHandmatig]);

  useEffect(() => {
    if (eetstijlHandmatig) return;
    if (!title.trim() && !ingredientTekst.trim()) return;
    setEetstijl(
      bepaalDieet(
        title,
        tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        parseIngredientText(ingredientTekst).map((i) => i.name),
      ),
    );
  }, [title, tags, ingredientTekst, eetstijlHandmatig]);

  function vulIn(data: ImportedRecipe) {
    setTitle(data.title);
    setDescription(data.description);
    setServings(String(data.servings));
    setPrep(String(data.prep_minutes));
    setCook(String(data.cook_minutes));
    setCategory(
      kiesSoort(
        data.category,
        data.title,
        data.tags,
        data.ingredients.map((i) => i.name),
      ),
    );
    setSoortHandmatig(true);
    setDifficulty(DIFFICULTIES.includes(data.difficulty as never) ? data.difficulty : "makkelijk");
    setTags(data.tags.join(", "));
    if (data.ingredients.length)
      setIngredientTekst(
        data.ingredients
          .map((i) => ingredientToLine({ name: i.name, quantity: i.quantity, unit: i.unit ?? "" }))
          .join("\n"),
      );
    if (data.instructions.length) setStappenTekst(data.instructions.join("\n"));
    if (data.image_url) setPhotoPath(data.image_url);
    setIngevuld(true);
  }

  const fotoTestmodus = isDemoOmgeving(
    import.meta.env as unknown as Record<string, string | undefined>,
  );

  async function handleFotoSuggestie(file: File) {
    // A-011: in de demo een vast, gelabeld voorbeeld (geen AI, geen credits).
    if (fotoTestmodus) {
      toast.message(TESTMODUS_FOTO_MELDING);
      toonVoorbeeld(testFotoRecept("gerecht"), { soort: "gerecht" });
      return;
    }
    if (!magStarten("gerecht_foto")) return;
    setSuggereren(true);
    try {
      const imageDataUrl = await fileToDataUrl(file);
      const data = await recipeFromPhoto({ data: { imageDataUrl } });
      naAiActie();
      let foto: string | null = null;
      if (user) {
        try {
          foto = await uploadRecipePhoto(file, user.id);
        } catch {
          // foto bewaren mag mislukken, het recept blijft staan
        }
      }
      if (!data.title && !data.ingredients.length) {
        setImportFout(FOUT_FOTO);
        return;
      }
      toonVoorbeeld(
        { ...data, is_suggestie: true, image_url: foto ?? data.image_url ?? null },
        { soort: "gerecht" },
      );
    } catch {
      void qc.invalidateQueries({ queryKey: ["credits"] });
      setImportFout(FOUT_FOTO);
    } finally {
      setSuggereren(false);
    }
  }

  /**
   * Terwijl je de zoekresultaten leest, halen we de eerste recepten al op de
   * achtergrond op. Klik je er dan op, dan staat het er meteen.
   */
  function begintAlvast(url: string) {
    if (vooruitCache.current.has(url)) return;
    vooruitCache.current.set(
      url,
      importRecipeFromUrl({ data: { url } }).catch(() => {
        vooruitCache.current.delete(url);
        throw new Error("niet gelukt");
      }),
    );
  }

  /** Zoekt echte receptpagina's op het web. Kost geen credits. */
  async function handleZoek() {
    const term = zoekTerm.trim();
    if (term.length < 3) {
      toast.error("Typ eerst de naam van een gerecht");
      return;
    }
    setWebBezig(true);
    setVoorstellen(null);
    try {
      const gekozenTaal = (["nl", "en", "fr", "de"] as const).find((c) => c === taal) ?? "nl";
      const lijst = await zoekReceptenOpWeb({ data: { term, taal: gekozenTaal } });
      setWebResultaten(lijst);
      // Alvast de eerste drie klaarzetten, zodat doorklikken niet meer wacht.
      lijst.slice(0, 3).forEach((r) => begintAlvast(r.url));
      if (!lijst.length) {
        toast.message("Niets gevonden op het web. Probeer 'Nieuwe ideeën'.");
      }
    } catch (err) {
      setWebResultaten([]);
      meldFout(err, "Zoeken is niet gelukt");
    } finally {
      setWebBezig(false);
    }
  }

  /** Haalt het gekozen webrecept op via de gewone import. Het venster gaat meteen open. */
  async function kiesWeb(r: WebResultaat) {
    setWebOphalen(r.url);
    setVoorbeeld(null);
    setVbFout(null);
    setVbBezig(true);
    setVensterOpen(true);
    try {
      begintAlvast(r.url);
      const data = await vooruitCache.current.get(r.url)!;
      if (data.fout) {
        setVbBezig(false);
        setVbFout(data.fout);
        return;
      }
      toonVoorbeeld({ ...data, source_url: data.source_url ?? r.url });
      naAiActie();
    } catch (err) {
      vooruitCache.current.delete(r.url);
      setVbBezig(false);
      setVbFout("We konden dit recept niet ophalen van de website.");
      meldFout(err, "We konden dit recept niet ophalen");
    } finally {
      setWebOphalen(null);
    }
  }

  /** Laat de AI het recept uitschrijven (kost credits) en toont het in hetzelfde venster. */
  async function schrijfMetAi(titel: string) {
    if (!magStarten("import_tekst")) return;
    setVoorbeeld(null);
    setVbFout(null);
    setVbBezig(true);
    setVensterOpen(true);
    try {
      const data = await receptVanNaam({ data: { titel } });
      toonVoorbeeld(data);
      naAiActie();
    } catch (err) {
      setVbBezig(false);
      setVbFout("We konden dit recept niet uitschrijven.");
      meldFout(err, "We konden dit recept niet uitschrijven");
    }
  }

  /** Extra: laat de AI varianten bedenken (kost credits). */
  async function handleIdeeen() {
    const term = zoekTerm.trim();
    if (term.length < 3) {
      toast.error("Typ eerst de naam van een gerecht");
      return;
    }
    if (!magStarten("suggesties")) return;
    setZoekBezig(true);
    try {
      const lijst = await gerechtVoorstellen({ data: { term } });
      setVoorstellen(lijst);
      naAiActie();
      if (!lijst.length) toast.error("We vonden hier geen varianten van");
    } catch (err) {
      meldFout(err, "Zoeken is niet gelukt");
    } finally {
      setZoekBezig(false);
    }
  }

  async function kiesVoorstel(v: GerechtVoorstel) {
    if (!magStarten("import_tekst")) return;
    setUitschrijven(v.title);
    try {
      const data = await receptVanNaam({ data: { titel: v.title, hint: v.omschrijving } });
      toonVoorbeeld(data);
      naAiActie();
    } catch (err) {
      meldFout(err, "We konden dit recept niet uitschrijven");
    } finally {
      setUitschrijven(null);
    }
  }

  /** M4: bronvermelding (bestand of ingesproken) vooraan de omschrijving; zichtbaar en eerlijk. */
  function metBron(omschrijving: string): string {
    if (!tekstBron) return omschrijving;
    const regel =
      tekstBron.soort === "bestand"
        ? bronVermelding("bestand", tekstBron.naam)
        : bronVermelding("dictee");
    return [regel, omschrijving].filter(Boolean).join(" ");
  }

  function nakijkBronTekst(zonderAi: boolean): NakijkBron {
    if (tekstBron?.soort === "bestand")
      return { soort: "bestand", zonderAi, bestandsnaam: tekstBron.naam };
    if (tekstBron?.soort === "dictee") return { soort: "dictee", zonderAi };
    return { soort: "tekst", zonderAi };
  }

  /** M4: PDF, Word of tekstbestand → tekst (op het toestel) → dezelfde parser → nakijken. */
  async function handleBestand(bestand: File) {
    setImportFout(null);
    setBestandBezig(true);
    try {
      const r = await leesBestand(bestand);
      if (!r.ok) {
        // Scan of foto: eerlijk doorsturen naar "Foto van recept", met de uitleg erbij.
        if (r.naar === "foto") {
          setManierRuw("foto");
          setBronGekozen(true);
        }
        setImportFout({
          titel: r.titel,
          uitleg: r.uitleg,
          alternatieven: r.naar === "foto" ? ["tekst", "zelf"] : ["tekst", "foto", "zelf"],
        });
        return;
      }
      const { recept } = leesReceptTekst(r.tekst);
      if (!recept.title && !recept.ingredients.length && !recept.instructions.length) {
        setImportFout({
          titel: "In dit bestand vonden we geen recept",
          uitleg:
            "Zet de ingrediënten elk op een eigen regel en de stappen daaronder, of kopieer de tekst en plak die.",
          alternatieven: ["tekst", "zelf"],
        });
        return;
      }
      toonVoorbeeld(
        {
          ...recept,
          description: [bronVermelding("bestand", bestand.name), recept.description]
            .filter(Boolean)
            .join(" "),
          source_url: null,
          bron: "bestand",
        },
        { soort: "bestand", zonderAi: true, bestandsnaam: bestand.name },
      );
    } catch {
      setImportFout({
        titel: "We konden dit bestand niet lezen",
        uitleg: "Kopieer de tekst van het recept en plak die, of maak er een foto van.",
        alternatieven: ["tekst", "foto", "zelf"],
      });
    } finally {
      setBestandBezig(false);
    }
  }

  /**
   * A-056 (M6): gedeelde foto's ophalen uit de cache van dit toestel (de service worker bewaarde
   * ze even) en meteen wissen. Niets gevonden: de eerlijke uitleg van vroeger.
   */
  const [gedeeldeFotoStand, setGedeeldeFotoStand] = useState<"" | "laden" | "klaar">(
    gedeeldeFotoId ? "laden" : "",
  );
  useEffect(() => {
    if (!gedeeldeFotoId) return;
    let weg = false;
    void haalGedeeldeFotosEenmaal(gedeeldeFotoId).then((bestanden) => {
      if (weg) return;
      if (bestanden.length) {
        voegFotosToe(bestanden);
        setGedeeldeFotoStand("klaar");
      } else {
        setGedeeldeFotoStand("");
        setImportFout({ ...DEEL_MELDINGEN.foto, alternatieven: [] });
      }
    });
    return () => {
      weg = true;
    };
  }, [gedeeldeFotoId]);

  /** M4: foto's toevoegen aan de lijst (hoogstens MAX_FOTOS); lezen gebeurt pas na een tik. */
  function voegFotosToe(lijst: FileList | readonly File[] | null) {
    const nieuw = [...(lijst ?? [])].filter((f) => isAfbeelding(f));
    if (lijst && lijst.length && !nieuw.length) {
      toast.error("Kies een foto (jpg of png)");
      return;
    }
    setImportFout(null);
    setFotos((oud) => {
      const plaats = Math.max(0, MAX_FOTOS - oud.length);
      if (nieuw.length > plaats) toast.message(`Hoogstens ${MAX_FOTOS} foto's per recept.`);
      return [
        ...oud,
        ...nieuw.slice(0, plaats).map((bestand) => ({
          id: `${Date.now()}-${Math.random()}`,
          bestand,
          voorbeeld: URL.createObjectURL(bestand),
        })),
      ];
    });
  }

  function haalFotoWeg(id: string) {
    setFotos((oud) => {
      const weg = oud.find((f) => f.id === id);
      if (weg) URL.revokeObjectURL(weg.voorbeeld);
      return oud.filter((f) => f.id !== id);
    });
  }

  /** M4: de foto's samen lezen — op het toestel (gratis, zonder AI) of met de slimme hulp. */
  async function leesFotos(hoe: "toestel" | "ai") {
    if (!fotos.length || fotosBezig) return;
    setImportFout(null);
    if (hoe === "toestel") {
      setFotosBezig("toestel");
      try {
        const tekst = await leesFotosOpToestel(fotos.map((f) => f.bestand));
        if (tekst === null) {
          setOcrKan(false);
          toast.message(OCR_NIET_BESCHIKBAAR);
          return;
        }
        const { recept } = leesReceptTekst(tekst);
        if (!recept.title && !recept.ingredients.length && !recept.instructions.length) {
          setImportFout({
            titel: "Op je toestel vonden we geen leesbare tekst",
            uitleg:
              "Neem de foto recht van boven, met goed licht. Of laat de slimme hulp de foto's lezen, of plak de tekst.",
            alternatieven: ["tekst", "zelf"],
          });
          return;
        }
        toonVoorbeeld(
          {
            ...recept,
            description: [bronVermelding("foto-toestel"), recept.description]
              .filter(Boolean)
              .join(" "),
            bron: "toestel",
          },
          { soort: "toestel", zonderAi: true, aantalFotos: fotos.length },
        );
      } catch {
        setImportFout(FOUT_FOTO);
      } finally {
        setFotosBezig("");
      }
      return;
    }
    if (fotoTestmodus) {
      toast.message(TESTMODUS_FOTO_MELDING);
      const voorbeeld = testFotoRecept("foto");
      toonVoorbeeld(
        {
          ...voorbeeld,
          description:
            fotos.length > 1
              ? `${voorbeeld.description} (${fotos.length} foto's gekozen, in jouw volgorde.)`
              : voorbeeld.description,
        },
        { soort: "foto", aantalFotos: fotos.length },
      );
      return;
    }
    // A-057 (M6): per foto één keer "foto lezen".
    if (!magStarten("import_foto", fotos.length)) return;
    setFotosBezig("ai");
    setScreenshotBezig(true);
    try {
      const imageDataUrls = await Promise.all(
        fotos.map(async (f) => blobNaarDataUrl(await verkleinVoorAi(f.bestand))),
      );
      const data = await importRecipeFromScreenshot({ data: { imageDataUrls } });
      naAiActie();
      if (!data.title && !data.ingredients.length && !data.instructions.length) {
        setImportFout(FOUT_FOTO);
        return;
      }
      toonVoorbeeld(data, { soort: "foto", aantalFotos: fotos.length });
    } catch {
      void qc.invalidateQueries({ queryKey: ["credits"] });
      setImportFout(FOUT_FOTO);
    } finally {
      setFotosBezig("");
      setScreenshotBezig(false);
    }
  }

  /**
   * Tekst plakken: eerst de slimme hulp (zoals vroeger). Lukt die niet (geen AI, geen credits,
   * storing), dan lezen we de tekst zelf, zonder AI. Het resultaat gaat altijd naar nakijken.
   */
  async function handleTekst() {
    const tekst = vrijeTekst.trim();
    if (tekst.length < 5) {
      toast.error("Plak eerst wat tekst");
      return;
    }
    const bronLink = importUrl.trim() || eersteLink(tekst);
    const zonderAi = () => {
      const { recept } = leesReceptTekst(tekst);
      if (!recept.title && !recept.ingredients.length && !recept.instructions.length) {
        setImportFout({
          titel: "Hier vonden we geen recept in",
          uitleg:
            "Zet de ingrediënten elk op een eigen regel en de stappen daaronder. Of typ het recept zelf, dat gaat ook snel.",
          alternatieven: ["zelf", "foto"],
        });
        return;
      }
      toonVoorbeeld(
        {
          ...recept,
          description: metBron(recept.description),
          source_url: bronLink,
          bron: "tekst",
        },
        nakijkBronTekst(true),
      );
    };
    setLezenTekst(true);
    try {
      const c = kost("import_tekst");
      if (c > 0 && (credits.data?.saldo ?? 0) < c) return zonderAi();
      const data = await importRecipeFromText({ data: { text: tekst } });
      naAiActie();
      if (!data.title && !data.ingredients.length) return zonderAi();
      toonVoorbeeld(
        {
          ...data,
          description: metBron(data.description),
          source_url: data.source_url ?? bronLink,
        },
        nakijkBronTekst(false),
      );
    } catch {
      void qc.invalidateQueries({ queryKey: ["credits"] });
      zonderAi();
    } finally {
      setLezenTekst(false);
    }
  }

  /** Video-link: herkennen, eventueel de meegeplakte beschrijving lezen (zonder AI), nakijken. */
  function handleVideo() {
    const link = herkenVideoLink(videoUrl);
    if (!link) {
      setVideoFout(
        videoUrl.trim()
          ? "Dit herkennen we niet als video. Plak de link van een video op YouTube, TikTok, Instagram of Facebook."
          : "Plak eerst de link van de video.",
      );
      return;
    }
    setVideoFout(null);
    const maker = videoMaker.trim() || link.maker;
    const { recept } = leesReceptTekst(videoTekst);
    const vermelding = maker ? `Video van ${maker} op ${link.platform}.` : "";
    toonVoorbeeld(
      {
        ...recept,
        description: [vermelding, recept.description].filter(Boolean).join(" "),
        source_url: link.url,
        bron: "video",
      },
      { soort: "video", zonderAi: true, platform: link.platform, maker, url: link.url },
    );
  }

  /** Een alternatief uit de foutmelding kiezen; wat al ingevuld was, blijft staan. */
  function kiesAlternatief(a: Alternatief) {
    const link = importUrl.trim();
    if (a === "video") {
      setVideoUrl(link);
      setVideoMaker(herkenVideoLink(link)?.maker ?? "");
    }
    if (a === "zelf" && link) setSourceUrl(link);
    setManier(a);
    if (a === "zelf") window.setTimeout(() => document.getElementById("title")?.focus(), 50);
  }

  async function handlePhoto(file: File) {
    if (!user) return;
    if (!isAfbeelding(file)) {
      toast.error("Kies een foto (jpg of png)");
      return;
    }
    setUploading(true);
    try {
      const path = await uploadRecipePhoto(file, user.id);
      setPhotoPath(path);
      setVoorstelFoto(null);
      setFotoGeweigerd(false);
      toast.success("Foto bewaard");
    } catch {
      toast.error("De foto kon niet worden opgeslagen. Probeer het opnieuw.");
    } finally {
      setUploading(false);
    }
  }

  async function handleIngredientPhoto(file: File) {
    if (!magStarten("ingredienten_foto")) return;
    setRecognizing(true);
    try {
      const imageDataUrl = await fileToDataUrl(file);
      const found = await recognizeIngredients({ data: { imageDataUrl } });
      naAiActie();
      if (!found.length) {
        toast.error("Geen ingrediënten herkend");
        return;
      }
      setIngredientTekst((prev) => [prev.trim(), found.join("\n")].filter(Boolean).join("\n"));
      toast.success(`${found.length} ingrediënten herkend`);
    } catch (err) {
      meldFout(err, "Herkennen is niet gelukt");
    } finally {
      setRecognizing(false);
    }
  }

  async function handleImport() {
    if (!importUrl.trim()) return;
    if (!magStarten("import_url")) return;
    setImporting(true);
    setImportInfo(null);
    const video = herkenVideoLink(importUrl);
    const linkFout = (uitleg: string, bestaand?: { id: string; title: string } | null) =>
      setImportFout({
        titel: bestaand ? "Dit recept heb je al" : "Deze link konden we niet inlezen",
        uitleg,
        bestaand: bestaand ?? null,
        alternatieven: bestaand
          ? []
          : video
            ? ["video", "tekst", "zelf"]
            : ["tekst", "foto", "zelf"],
      });
    try {
      const data = await importRecipeFromUrl({ data: { url: importUrl.trim() } });
      if (data.fout) {
        linkFout(
          data.reeds_bekend
            ? data.fout
            : video
              ? "Deze video konden we niet openen. Je kan ze gewoon als video-link bewaren, met de tekst onder de video erbij."
              : /opgehaald|fetch|bereik|time-?out|netwerk/i.test(data.fout)
                ? "We konden deze pagina niet openen. Ze is misschien even onbereikbaar, of de link klopt niet."
                : `${data.fout} Misschien staat er geen recept op deze pagina.`,
          data.reeds_bekend,
        );
        return;
      }
      naAiActie();
      const ontbrekend = (data.ontbrekend ?? []).filter((v) => v !== "foto");
      setImportInfo({
        platform: data.platform ?? "website",
        gratis: data.bron === "paginagegevens" || data.zonder_ai === true,
        ontbrekend,
      });
      toonVoorbeeld(
        { ...data, source_url: data.source_url ?? importUrl.trim() },
        {
          soort: video ? "video" : "link",
          platform: video?.platform ?? PLATFORM_NAAM[data.platform ?? "website"] ?? null,
          maker: video?.maker ?? null,
          zonderAi: data.bron === "paginagegevens" || data.zonder_ai === true,
          vulAan: data.vul_aan === true,
        },
      );
    } catch (err) {
      void qc.invalidateQueries({ queryKey: ["credits"] });
      linkFout(
        "We konden deze pagina niet openen. Ze is misschien even onbereikbaar, of er staat geen recept op.",
      );
    } finally {
      setImporting(false);
    }
  }




  useEffect(() => {
    if (recipe || !user || saving || definitiefBewaard.current || !title.trim()) return;
    const bewaarConcept = async () => {
      try {
        const velden = {
          title: title.trim(),
          description: description.trim(),
          instructions: stappen,
          image_url: photoPath && !photoPath.startsWith("http") && !photoPath.startsWith("data:") ? photoPath : null,
          source_url: sourceUrl.trim() || null,
          category,
          is_concept: true,
        };
        let id = conceptIdRef.current ?? conceptId;
        if (id) {
          await supabase.from("recipes").update(velden).eq("id", id);
        } else {
          const { data, error } = await supabase
            .from("recipes")
            .insert({ ...velden, user_id: user.id })
            .select("id")
            .single();
          if (error) throw error;
          id = data.id;
          conceptIdRef.current = id;
          setConceptId(id);
        }
        if (bewarenBezig.current || definitiefBewaard.current) return;
        await supabase.from("recipe_ingredients").delete().eq("recipe_id", id!);
        const rijen = parseIngredientText(ingredientTekst).map((r, index) => ({
          recipe_id: id!, name: r.name, quantity: r.quantity, unit: r.unit, position: index,
        }));
        if (rijen.length) await supabase.from("recipe_ingredients").insert(rijen);
        conceptPogingen.current = 0;
        setAutoStatus("ok");
      } catch {
        setAutoStatus("");
        // Netwerk of server even weg: een paar keer opnieuw, daarna wachten op de volgende wijziging.
        if (conceptPogingen.current < 3) {
          conceptPogingen.current += 1;
          conceptOpnieuw.current = true;
        }
      } finally {
        conceptBezig.current = false;
        if (conceptOpnieuw.current && !bewarenBezig.current && !definitiefBewaard.current) {
          conceptOpnieuw.current = false;
          setConceptTik((n) => n + 1);
        }
      }
    };
    const t = setTimeout(() => {
      if (bewarenBezig.current || definitiefBewaard.current) return;
      // Nog een vorige autosave onderweg: daarna meteen nog eens, met de nieuwste invoer.
      if (conceptBezig.current) {
        conceptOpnieuw.current = true;
        return;
      }
      conceptBezig.current = true;
      setAutoStatus("bezig");
      conceptBelofte.current = bewaarConcept();
    }, 1500);
    return () => clearTimeout(t);
    // BUG-055: `user` hoort erbij — laadt de aanmelding pas na het typen, dan toch bewaren.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, conceptTik, title, description, stappenTekst, ingredientTekst, photoPath, sourceUrl, category]);

  /** Gegevens die het venster meteen kan opslaan, zonder op de formulierstate te wachten. */
  type DirecteOpslag = {
    title: string;
    description: string;
    servings: number;
    prep: number;
    cook: number;
    category: string;
    difficulty: string;
    tags: string[];
    stappen: string[];
    ingredienten: string;
    sourceUrl: string | null;
    /** Foto van het gevonden recept (weblink of opslagpad), los van de schermstate. */
    imageUrl?: string | null;
  };

  async function handleSave(over?: DirecteOpslag) {
    if (!user) return;
    const naam = (over?.title ?? title).trim();
    if (!naam) {
      toast.error("Geef het gerecht een naam");
      return;
    }
    // Twee keer snel tikken bewaart maar één keer.
    if (bewarenBezig.current) return;
    setSaving(true);
    bewarenBezig.current = true;
    definitiefBewaard.current = true;
    try {
      // Wacht op een concept dat nog onderweg is, en werk dát recept bij.
      if (conceptBelofte.current) await conceptBelofte.current.catch(() => undefined);
      // Bij direct bewaren vanuit het voorbeeldvenster staat de foto nog niet in de
      // schermstate; die wordt dan meegegeven.
      let bewaardeFoto = over !== undefined ? (over.imageUrl ?? photoPath) : photoPath;
      if (!bewaardeFoto && voorstelFoto && !fotoGeweigerd) {
        try {
          bewaardeFoto = await uploadDataUrl(voorstelFoto, user.id);
          setPhotoPath(bewaardeFoto);
        } catch {
          bewaardeFoto = null;
        }
      }
      // Een foto van een website kan verdwijnen of geblokkeerd worden: we bewaren
      // een eigen kopie. Lukt dat niet, dan houden we gewoon de weblink.
      if (bewaardeFoto && bewaardeFoto.startsWith("http")) {
        try {
          const { dataUrl } = await haalAfbeelding({ data: { url: bewaardeFoto } });
          bewaardeFoto = await uploadDataUrl(dataUrl, user.id);
          setPhotoPath(bewaardeFoto);
        } catch {
          /* de weblink blijft staan */
        }
      }
      const ingredientenBron = over ? over.ingredienten : ingredientTekst;
      const payload = {
        user_id: user.id,
        title: naam,
        description: (over?.description ?? description).trim(),
        image_url: bewaardeFoto,
        servings: over ? over.servings : Number(servings) || schatting || 4,
        prep_minutes: over ? over.prep : Number(prep) || 0,
        cook_minutes: over ? over.cook : Number(cook) || 0,
        difficulty: over?.difficulty ?? difficulty,
        category: over?.category ?? category,
        tags: behoudSysteemTags(
          tagsMetEetstijl(
            over
              ? over.tags
              : tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean),
            eetstijl,
          ),
          recipe?.tags,
        ),
        instructions: over ? over.stappen : stappen,
        step_ingredients: !over && Object.keys(stapKeuze).length ? stapKeuze : null,
        source_url: over ? over.sourceUrl : sourceUrl.trim() || null,
        is_concept: false,
      };


      let recipeId = recipe?.id ?? conceptIdRef.current ?? conceptId ?? undefined;
      // M9 C-01: wat de lijst gebruikt (ingrediënten + porties), om te weten of ze moet volgen.
      const lijstVorm = (
        rijen: readonly { name: string; quantity: number | null; unit: string | null }[],
        porties: unknown,
      ) =>
        JSON.stringify([
          porties ?? null,
          rijen.map((r) => [r.name.trim().toLowerCase(), r.quantity ?? null, r.unit ?? ""]),
        ]);
      let oudeLijstVorm: string | null = null;
      if (recipeId && !recipe?.id) {
        const { error } = await supabase.from("recipes").update(payload).eq("id", recipeId);
        if (error) throw error;
        await supabase.from("recipe_ingredients").delete().eq("recipe_id", recipeId);
      } else if (recipeId) {
        // Vorige versie bewaren zodat je ze later kan terugzetten.
        try {
          const [oud, oudeIngredienten] = await Promise.all([
            supabase.from("recipes").select("*").eq("id", recipeId).maybeSingle(),
            supabase.from("recipe_ingredients").select("*").eq("recipe_id", recipeId),
          ]);
          if (oud.data) {
            oudeLijstVorm = lijstVorm(
              (
                (oudeIngredienten.data ?? []) as {
                  name: string;
                  quantity: number | null;
                  unit: string | null;
                  position?: number | null;
                }[]
              )
                .slice()
                .sort((x, y) => (x.position ?? 0) - (y.position ?? 0)),
              (oud.data as { servings?: number | null }).servings,
            );
            await supabase.from("recipe_versions").insert({
              recipe_id: recipeId,
              gewijzigd_door: user.id,
              // P3: met de reden, zodat "Versies" op het recept zegt wat er gebeurde.
              momentopname: {
                recept: oud.data,
                ingredienten: oudeIngredienten.data ?? [],
                reden: over ? "import" : "bewerken",
              },
            });
          }
        } catch {
          /* geschiedenis mag het opslaan nooit tegenhouden */
        }
        const { error } = await supabase.from("recipes").update(payload).eq("id", recipeId);
        if (error) throw error;
        await supabase.from("recipe_ingredients").delete().eq("recipe_id", recipeId);
      } else {
        const { data, error } = await supabase
          .from("recipes")
          .insert(payload)
          .select("id")
          .single();
        if (error) throw error;
        recipeId = data.id;
      }

      if (!recipeId) throw new Error("Het recept kon niet worden opgeslagen");
      const cleanRows = parseIngredientText(ingredientenBron).map((r, index) => ({
        recipe_id: recipeId,
        name: r.name,
        quantity: r.quantity,
        unit: r.unit,
        position: index,
      }));
      if (cleanRows.length) {
        const { error } = await supabase.from("recipe_ingredients").insert(cleanRows);
        if (error) throw error;
      }
      if (apparatuurAangepast && !over) {
        // Hulp voor de planner: mag het bewaren van het recept nooit tegenhouden.
        await bewaarVereisten(recipeId, apparatuurZelf).catch(() => null);
      }
      // BUG-238 (M7): het recept staat nu bewaard. Een sfeerfoto maken (met AI tot ±30 s) en de
      // lijsten opnieuw ophalen mogen het verder gaan niet tegenhouden: dat gebeurt op de
      // achtergrond, en het recept toont de foto zodra ze er is.
      if (!bewaardeFoto) {
        toast.message("Een passende foto wordt toegevoegd…");
        const fotoVoor = recipeId;
        void zorgVoorReceptFoto(fotoVoor, naam, user.id)
          .then((pad) => {
            if (!pad) return;
            void qc.invalidateQueries({ queryKey: ["recipe", fotoVoor] });
            void qc.invalidateQueries({ queryKey: ["recipes"] });
          })
          .catch(() => null);
      }

      void qc.invalidateQueries({ queryKey: ["recipes"] });
      void qc.invalidateQueries({ queryKey: ["eigen-recept-titels"] });

      // M9 C-01: een aangepast recept dat gepland staat → de lijst rekent het opnieuw uit
      // (ingrediënt vervangen, ander aantal porties), met ongedaan maken. Lukt dat niet, dan blijft
      // het recept bewaard en zegt de melding dat de lijst niet bijgewerkt is.
      let lijstMelding = "";
      let lijstTerug: (() => Promise<void>) | null = null;
      const lijstVeranderd =
        oudeLijstVorm !== null &&
        oudeLijstVorm !== lijstVorm(cleanRows, (payload as { servings?: number | null }).servings);
      if (recipe?.id && !koppelMaaltijd && lijstVeranderd) {
        try {
          const r = await receptGewijzigd(user.id, recipeId);
          if (r) {
            lijstMelding = lijstUitleg(r.effect);
            if (lijstMelding) lijstTerug = r.herstel;
          }
        } catch {
          lijstMelding = "je boodschappenlijst kon niet bijgewerkt worden";
        }
      }
      if (lijstMelding) {
        const terug = lijstTerug;
        toast.success(`Recept opgeslagen · ${lijstMelding}`, {
          ...(terug
            ? {
                action: {
                  label: "Lijst terugzetten",
                  onClick: () => {
                    void terug()
                      .then(() => qc.invalidateQueries({ queryKey: ["shopping"] }))
                      .catch(() => toast.error("Terugzetten lukte niet."));
                  },
                },
              }
            : {}),
        });
      } else toast.success("Recept opgeslagen");
      if (koppelMaaltijd) {
        // V2 (WP4): koppelen = vervangen; de boodschappenlijst schuift mee.
        try {
          const r = await wijzigMenu(user.id, planVervang(koppelMaaltijd, recipeId!));
          const uitleg = lijstUitleg(r.effect);
          toast.success(uitleg ? `Gekoppeld aan je weekmenu · ${uitleg}` : "Gekoppeld aan je weekmenu");
        } catch {
          toast.error("Het recept is bewaard, maar koppelen aan je weekmenu lukte niet.");
        }
        navigate({ to: "/planner" });
      } else {
        // M4: meteen "Plan in / Zet op lijst / Kook nu" op het nieuwe recept (eenmalig).
        if (!recipe) markeerNetBewaard(recipeId!);
        navigate({ to: "/recepten/$id", params: { id: recipeId! } });
      }
    } catch (err) {
      const melding = err instanceof Error ? err.message : "";
      if (melding.includes("RECEPT_LIMIET")) {
        toast.error(melding.split("RECEPT_LIMIET:").pop()?.trim() ?? "Je hebt het maximum aantal gerechten bereikt.");
      } else {
        toast.error("Opslaan is niet gelukt");
      }
      // Mislukt: concepten mogen weer bewaard worden.
      definitiefBewaard.current = false;

    } finally {
      bewarenBezig.current = false;
      setSaving(false);
    }
  }

  // Dubbelcheck (fase 2): pas laden als een nakijkscherm open is; nooit bij aanpassen.
  const eigenRecepten = useEigenReceptenVoorDubbel(
    user?.id,
    !recipe && (vensterOpen || controleOpen),
  );
  const vbIngNamen = parseIngredientText(vbIngredienten).map((i) => i.name);
  const vbDubbel =
    voorbeeld && !vbBezig
      ? dubbelVoor(
          eigenRecepten.data,
          { title: vbTitel, ingredienten: vbIngNamen, source_url: voorbeeld.source_url ?? null },
          [conceptId],
        )
      : null;
  const vbOnzeker: Onzeker[] = voorbeeld
    ? [
        ...vbVast,
        ...onzekerVelden({
          title: vbTitel,
          ingredients: parseIngredientText(vbIngredienten),
          instructions: vbStappen.split("\n").filter((x) => x.trim()),
        }),
      ]
    : [];
  const vbMoetNakijken = (veld: Onzeker["veld"]) => vbOnzeker.some((o) => o.veld === veld);
  const formDubbel = controleOpen
    ? dubbelVoor(
        eigenRecepten.data,
        {
          title,
          ingredienten: formIngredienten.map((i) => i.name),
          source_url: sourceUrl.trim() || null,
        },
        [conceptId],
      )
    : null;

  function openBestaande(id: string) {
    sluitVenster();
    setControleOpen(false);
    navigate({ to: "/recepten/$id", params: { id } });
  }

  /** Opent het controlevenster — vanaf de knop boven- of onderaan. */
  function openControle() {
    if (!title.trim()) { toast.error("Geef het gerecht een naam"); return; }
    setControleOpen(true);
  }

  // Fase 2: één ingang voor alle bronnen, met uitleg in gewone taal.
  const manieren: { id: Manier; label: string; uitleg: string; icon: typeof Link2 }[] = [
    {
      id: "link",
      label: "Link plakken",
      uitleg: "Van een website met recepten",
      icon: Link2,
    },
    {
      id: "tekst",
      label: "Tekst plakken",
      uitleg: "Uit een bericht, mail of je notities",
      icon: FileText,
    },
    {
      id: "foto",
      label: "Foto van recept",
      uitleg: "Kookboek, briefje of screenshot",
      icon: Camera,
    },
    {
      id: "bestand",
      label: "PDF of Word",
      uitleg: "Een bestand op je toestel",
      icon: FileUp,
    },
    {
      id: "video",
      label: "Video-link",
      uitleg: "YouTube, TikTok, Instagram, Facebook",
      icon: Video,
    },
    { id: "zelf", label: "Zelf typen", uitleg: "Alles samen of één ding tegelijk", icon: Pencil },
    { id: "zoek", label: "Zoeken", uitleg: "Vind een recept op naam", icon: Search },
  ];

  // Eén duidelijke voortgangsmelding tijdens het inlezen (ook voor schermlezers).
  const bezigMet = importing
    ? "De link wordt ingelezen…"
    : lezenTekst
      ? "De tekst wordt gelezen…"
      : fotosBezig === "toestel"
        ? "De foto's worden op je toestel gelezen…"
        : screenshotBezig
          ? fotos.length > 1
            ? "De foto's worden gelezen…"
            : "De foto wordt gelezen…"
          : bestandBezig
            ? "Het bestand wordt gelezen…"
            : suggereren
              ? "We herkennen het gerecht…"
              : recognizing
                ? "We zoeken de ingrediënten op de foto…"
                : null;

  // Bij "Zelf typen" meteen het hele formulier; bij link, tekst of foto pas als er iets is
  // ingelezen (of als je zelf al iets typte).
  function formulierZichtbaar() {
    return (
      Boolean(recipe) ||
      stapsgewijs ||
      ingevuld ||
      (bronGekozen && (manier === "zelf" || manier === "zoek")) ||
      Boolean(title.trim()) ||
      formIngredienten.length > 0 ||
      stappen.length > 0
    );
  }

  const toonBewaren =
    Boolean(recipe) ||
    bronGekozen ||
    ingevuld ||
    Boolean(title.trim()) ||
    formIngredienten.length > 0 ||
    stappen.length > 0;

  return (
    <div className="space-y-6">
      {!recipe && !stapsgewijs && toonBewaren && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-card p-2 shadow-zacht">
          {/* Niet plakkend: de paginakop is hoger dan 4,25 rem, waardoor deze balk bij het
              scrollen onder de kop verdween en inhoud bedekte. "Klaar" staat ook onderaan. */}
          <p className="flex-1 px-2 text-base font-medium">
            {koppelMaaltijd ? "Bijna klaar om te koppelen" : "Nieuw gerecht"}
          </p>
          {/* Eén gevulde hoofdknop per scherm: de vaste "Klaar" onderaan; deze is rustig. */}
          <Button
            variant="outline"
            onClick={openControle}
            disabled={saving}
            className="h-14 shrink-0 px-6 text-base"
          >
            {saving ? <Loader2 className="size-5 animate-spin" /> : null}
            {koppelMaaltijd ? "Klaar en koppelen" : "Bewaren"}
          </Button>
        </div>
      )}
      {!recipe && !stapsgewijs && (
        <section className="rounded-3xl bg-card p-4 shadow-kaart sm:p-5">
          <h2 className="text-sectietitel">Hoe wil je je recept toevoegen?</h2>
          <div className="mt-4 grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2 lg:grid-cols-3">
            {manieren.map((m) => {
              const Icon = m.icon;
              const actief = manier === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setManier(m.id)}
                  aria-pressed={actief}
                  // Onder 400 px een rij (pictogram links): zes keuzes passen zo zonder eindeloos scrollen.
                  className={
                    actief
                      ? "flex min-h-20 flex-wrap items-center gap-3 rounded-2xl border-2 border-primary bg-primary p-3 text-left text-primary-foreground shadow-zacht min-[400px]:min-h-28 min-[400px]:flex-col min-[400px]:items-start min-[400px]:justify-between min-[400px]:gap-2"
                      : "flex min-h-20 flex-wrap items-center gap-3 rounded-2xl border-2 border-transparent bg-secondary p-3 text-left transition-colors hover:border-primary/40 min-[400px]:min-h-28 min-[400px]:flex-col min-[400px]:items-start min-[400px]:justify-between min-[400px]:gap-2"
                  }
                >
                  <span
                    className={
                      actief
                        ? "flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15"
                        : "flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary"
                    }
                  >
                    <Icon className="size-5" aria-hidden />
                  </span>
                  {/* M7: bij 200 % komt het pictogram boven de tekst; anders "Link plakke n". */}
                  <span className="min-w-[min(100%,8rem)] flex-1 break-words hyphens-auto">
                    <span className="block text-base font-semibold leading-tight">{m.label}</span>
                    <span
                      className={
                        actief
                          ? "block text-[0.9rem] leading-snug text-primary-foreground/85"
                          : "block text-[0.9rem] leading-snug text-muted-foreground"
                      }
                    >
                      {m.uitleg}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {bezigMet ? (
            <p
              role="status"
              className="mt-4 flex items-center gap-3 rounded-2xl bg-[var(--honing-zacht)] px-4 py-3 text-base font-medium text-[var(--honing-foreground)]"
            >
              <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden />
              <span>
                {bezigMet}{" "}
                <span className="text-[var(--honing-foreground)]/80">
                  Dit duurt meestal 5 à 15 seconden.
                </span>
              </span>
            </p>
          ) : null}

          {laagSaldo && (
            <p className="mt-3 text-base text-muted-foreground">
              Nog {credits.data?.saldo ?? 0} credits over.{" "}
              <RouterLink to="/credits" className="font-semibold underline">
                Bekijk je credits
              </RouterLink>
            </p>
          )}


          {manier === "zoek" && (
            <div className="mt-4">
              <p className="text-base text-muted-foreground">
                Typ de naam van een gerecht, bijvoorbeeld “balletjes in tomatensaus Jeroen Meus”. Je
                ziet wat je al hebt en echte recepten van het web. Zoeken kost geen credits.
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Input
                  value={zoekTerm}
                  onChange={(e) => setZoekTerm(e.target.value)}
                  placeholder="Balletjes in tomatensaus"
                  aria-label="Naam van het gerecht"
                  className="h-14 text-base"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleZoek();
                    }
                  }}
                />
                <Button onClick={() => void handleZoek()} disabled={webBezig} className="h-14 px-6 text-base">
                  {webBezig ? <Loader2 className="size-5 animate-spin" /> : <Search className="size-5" />}
                  Zoeken
                </Button>
              </div>

              {(bestaande.data?.length ?? 0) > 0 && (
                <div className="mt-4">
                  <p className="text-base font-semibold">Al in je app</p>
                  <ul className="mt-2 space-y-2">
                    {(bestaande.data ?? []).map((r) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          onClick={() => navigate({ to: "/recepten/$id", params: { id: r.id } })}
                          className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left text-base font-semibold hover:bg-muted"
                        >
                          <BookOpen className="size-5 shrink-0 text-primary" aria-hidden />
                          <span className="min-w-0 flex-1 break-words">{r.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {webResultaten && webResultaten.length > 0 && (
                <div className="mt-4">
                  <p className="text-base font-semibold">Gevonden op het web</p>
                  <ul className="mt-2 space-y-2">
                    {webResultaten.map((r) => (
                      <li key={r.url}>
                        <button
                          type="button"
                          disabled={webOphalen !== null}
                          onClick={() => void kiesWeb(r)}
                          className="flex min-h-16 w-full items-start gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left hover:bg-muted"
                        >
                          {webOphalen === r.url ? (
                            <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-primary" aria-hidden />
                          ) : (
                            <Link2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-base font-semibold">
                              {r.titel}
                            </span>
                            <span className="mt-0.5 block text-base text-primary">{r.site}</span>
                            {r.fragment ? (
                              <span className="mt-0.5 block text-base text-muted-foreground">
                                {r.fragment}
                              </span>
                            ) : null}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-base text-muted-foreground">
                    We halen het recept van de gekozen pagina op, met bronvermelding.
                  </p>
                </div>
              )}

              {webResultaten && webResultaten.length === 0 && (
                <div className="mt-4 rounded-2xl border border-border bg-card p-4">
                  <p className="text-base font-semibold">
                    We vonden geen betrouwbaar recept voor “{zoekTerm.trim()}”.
                  </p>
                  <p className="mt-1 text-base text-muted-foreground">
                    Laat de AI het recept uitschrijven. Je kan het daarna nog nakijken en aanpassen.
                  </p>
                  <Button
                    onClick={() => void schrijfMetAi(zoekTerm.trim())}
                    className="mt-3 h-14 w-full text-base"
                  >
                    <Sparkles className="size-5" />
                    Laat de AI dit recept uitschrijven
                  </Button>
                </div>
              )}

              {webResultaten && webResultaten.length > 0 && !voorstellen && (
                <Button
                  variant="outline"
                  onClick={() => void handleIdeeen()}
                  disabled={zoekBezig}
                  className="mt-4 h-14 w-full text-base"
                >
                  {zoekBezig ? (
                    <Loader2 className="size-5 animate-spin" />
                  ) : (
                    <Sparkles className="size-5" />
                  )}
                  Nieuwe ideeën met AI
                </Button>
              )}

              {voorstellen && voorstellen.length > 0 && (
                <div className="mt-4">
                  <p className="text-base font-semibold">Nieuwe ideeën</p>
                  <ul className="mt-2 space-y-2">
                    {voorstellen.map((v) => (
                      <li key={v.title}>
                        <button
                          type="button"
                          disabled={uitschrijven !== null}
                          onClick={() => void kiesVoorstel(v)}
                          className="flex min-h-16 w-full items-start gap-3 rounded-2xl border border-border bg-secondary px-4 py-3 text-left hover:bg-muted"
                        >
                          {uitschrijven === v.title ? (
                            <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-primary" aria-hidden />
                          ) : (
                            <Sparkles className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block text-base font-semibold">{v.title}</span>
                            {v.omschrijving ? (
                              <span className="mt-0.5 block text-base text-muted-foreground">
                                {v.omschrijving}
                              </span>
                            ) : null}
                            <span className="mt-0.5 block text-base text-muted-foreground">
                              ± {v.minuten} min
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-base text-muted-foreground">
                    Een idee kiezen schrijft het volledige recept uit met AI.
                  </p>
                </div>
              )}
            </div>
          )}

          {manier === "link" && (
            <div className="mt-4">
              <p className="text-base text-muted-foreground">
                Plak de link van een recept, bijvoorbeeld van een kookwebsite of Pinterest. Wij
                vullen alles in en jij kijkt het daarna na.
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Input
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder="https://…"
                  inputMode="url"
                  aria-label="Link naar het recept"
                  className="h-14 text-base"
                />
                <Button onClick={handleImport} disabled={importing} className="h-14 px-6 text-base">
                  {importing ? (
                    <Loader2 className="size-5 animate-spin" />
                  ) : (
                    <Sparkles className="size-5" />
                  )}
                  Inlezen
                </Button>
              </div>

              {importInfo && (
                <div className="mt-3 rounded-2xl border border-border bg-secondary p-4 text-base">
                  <p className="font-semibold">
                    Ingelezen van {PLATFORM_NAAM[importInfo.platform] ?? "de website"}
                    {importInfo.gratis ? " — zonder credits" : ""}
                  </p>
                  {importInfo.ontbrekend.length > 0 ? (
                    <p className="mt-1 text-muted-foreground">
                      Niet alles stond erbij: vul zelf nog {importInfo.ontbrekend.join(" en ")} aan.
                      Je kan ook een foto toevoegen.
                    </p>
                  ) : (
                    <p className="mt-1 text-muted-foreground">
                      Kijk het even na en pas aan wat je anders wil.
                    </p>
                  )}
                </div>
              )}

              {importFout ? <ImportFout fout={importFout} onKies={kiesAlternatief} /> : null}
            </div>
          )}

          {manier === "tekst" && (
            <div className="mt-4">
              <p className="text-base text-muted-foreground">
                Plak de tekst van het recept: uit een bericht, een mail, Instagram of je eigen
                notities. Zet de ingrediënten liefst elk op een eigen regel.
              </p>
              {tekstBron?.soort === "bestand" ? (
                <p
                  className="mt-3 rounded-2xl bg-secondary px-4 py-3 text-base"
                  data-testid="tekst-uit-bestand"
                >
                  <FileUp className="mr-2 inline size-5 text-primary" aria-hidden />
                  Tekst uit je bestand “{tekstBron.naam}”. Kijk ze na en druk dan op “Recept eruit
                  halen”.
                </p>
              ) : null}
              <Textarea
                value={vrijeTekst}
                onChange={(e) => {
                  setVrijeTekst(e.target.value);
                  if (!e.target.value.trim()) setTekstBron(null);
                }}
                rows={5}
                placeholder="Plak of typ hier de tekst…"
                className="mt-3 text-base"
                aria-label="Tekst van het recept"
              />
              {/* M4: inspreken (Web Speech API, op het toestel). Zeg "nieuwe regel" voor een regel. */}
              <div className="mt-3">
                <DicteerKnop
                  testId="dicteer-tekst"
                  label="Spreek het recept in"
                  onTekst={(zin) => {
                    setVrijeTekst((t) => voegDictaatToe(t, zin));
                    setTekstBron((b) => b ?? { soort: "dictee" });
                  }}
                />
              </div>
              <Button onClick={handleTekst} disabled={lezenTekst} className="mt-3 h-14 w-full text-base">
                {lezenTekst ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <Sparkles className="size-5" />
                )}
                Recept eruit halen
              </Button>
              {importFout ? <ImportFout fout={importFout} onKies={kiesAlternatief} /> : null}
            </div>
          )}

          {manier === "bestand" && (
            <div className="mt-4 space-y-3">
              <p className="text-base text-muted-foreground">
                Kies een PDF of een Word-bestand (.docx) met je recept. We lezen de tekst op je
                toestel, zonder slimme hulp en zonder credits. Je kijkt het daarna na.
              </p>
              <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-4 text-center text-base font-semibold text-primary-foreground focus-within:outline focus-within:outline-3 focus-within:outline-ring">
                {bestandBezig ? (
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                ) : (
                  <FileUp className="size-5" aria-hidden />
                )}
                Kies een bestand
                <input
                  type="file"
                  accept=".pdf,.docx,.doc,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,text/plain"
                  className="sr-only"
                  data-testid="bestand-kiezen"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void handleBestand(f);
                  }}
                />
              </label>
              <p className="text-[0.9rem] text-muted-foreground">
                Een gescande PDF (een foto van een bladzijde) bevat geen tekst: die lees je via
                “Foto van recept”. Een oud Word-bestand (.doc) sla je eerst op als .docx of PDF.
              </p>
              {importFout ? <ImportFout fout={importFout} onKies={kiesAlternatief} /> : null}
            </div>
          )}

          {manier === "video" && (
            <div className="mt-4 space-y-4">
              <p className="text-base text-muted-foreground">
                Plak de link van een kookvideo. We bewaren de link en de naam van de maker. De video
                zelf blijft bij YouTube, TikTok, Instagram of Facebook.
              </p>
              <div>
                <Label htmlFor="video-url" className="text-base">
                  Link naar de video
                </Label>
                <Input
                  id="video-url"
                  value={videoUrl}
                  onChange={(e) => {
                    setVideoUrl(e.target.value);
                    setVideoFout(null);
                    const v = herkenVideoLink(e.target.value);
                    if (v?.maker && !videoMaker.trim()) setVideoMaker(v.maker);
                  }}
                  placeholder="https://…"
                  inputMode="url"
                  aria-describedby="video-url-hulp"
                  aria-invalid={videoFout ? true : undefined}
                  className="mt-2 h-14 text-base"
                />
                <p id="video-url-hulp" aria-live="polite" className="mt-1 text-base">
                  {videoFout ? (
                    <span role="alert" className="font-semibold text-destructive">
                      {videoFout}
                    </span>
                  ) : herkenVideoLink(videoUrl) ? (
                    <span className="font-semibold text-primary">
                      ✓ Video van {herkenVideoLink(videoUrl)!.platform} herkend
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      Tik in de app van de video op “Delen” en dan op “Link kopiëren”.
                    </span>
                  )}
                </p>
              </div>
              <div>
                <Label htmlFor="video-maker" className="text-base">
                  Wie maakte de video? (mag leeg)
                </Label>
                <Input
                  id="video-maker"
                  value={videoMaker}
                  onChange={(e) => setVideoMaker(e.target.value)}
                  placeholder="@naam"
                  className="mt-2 h-14 text-base"
                />
              </div>
              <div>
                <Label htmlFor="video-tekst" className="text-base">
                  Tekst onder de video (mag leeg)
                </Label>
                <Textarea
                  id="video-tekst"
                  value={videoTekst}
                  onChange={(e) => setVideoTekst(e.target.value)}
                  rows={5}
                  aria-describedby="video-tekst-hulp"
                  className="mt-2 text-base"
                />
                <p id="video-tekst-hulp" className="mt-1 text-[0.9rem] text-muted-foreground">
                  Staan de ingrediënten in de beschrijving? Kopieer die tekst hierheen. Een tijd bij
                  een stap, zoals 0:45, wordt een knop naar dat moment in de video.
                </p>
              </div>
              <Button onClick={handleVideo} className="h-14 w-full text-base">
                <Video className="size-5" aria-hidden />
                Verder naar nakijken
              </Button>
            </div>
          )}

          {manier === "foto" && (
            <div className="mt-4 space-y-4">
              {fotoTestmodus ? (
                <p
                  data-testid="foto-testmodus"
                  className="rounded-2xl border-2 border-dashed border-honing bg-honing-zacht px-4 py-3 text-base"
                >
                  <strong>Testmodus (demo):</strong> je ziet een vast voorbeeld. De foto wordt niet
                  echt gelezen; in de echte app doet de foto-herkenning dat (kost credits).
                </p>
              ) : null}
              {gedeeldeFotoStand ? (
                <p
                  role="status"
                  data-testid="gedeelde-foto"
                  className="rounded-2xl border border-primary/40 bg-secondary p-4 text-base"
                >
                  {gedeeldeFotoStand === "laden"
                    ? "Je gedeelde foto wordt opgehaald…"
                    : fotos.length === 1
                      ? "Je gedeelde foto staat klaar. Kies hieronder hoe Foodlo ze leest; je kijkt het recept daarna na."
                      : "Je gedeelde foto's staan klaar. Kies hieronder hoe Foodlo ze leest; je kijkt het recept daarna na."}
                </p>
              ) : null}
              <div>
                <p className="text-base font-semibold">Een recept op papier of scherm</p>
                <p className="text-base text-muted-foreground">
                  Een bladzijde uit een kookboek, een handgeschreven briefje of een screenshot.
                  Staat het recept op meer bladzijden? Voeg tot {MAX_FOTOS} foto's toe: ze worden
                  samen één recept. Je kijkt het daarna na.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label
                    className={
                      fotos.length
                        ? "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-border bg-card px-3 text-center text-base font-semibold leading-tight focus-within:outline focus-within:outline-3 focus-within:outline-ring"
                        : "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-3 text-center text-base font-semibold leading-tight text-primary-foreground focus-within:outline focus-within:outline-3 focus-within:outline-ring"
                    }
                  >
                    <Camera className="size-5" aria-hidden />
                    {fotos.length ? "Nog een foto maken" : "Recept fotograferen"}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      disabled={fotos.length >= MAX_FOTOS}
                      onChange={(e) => {
                        voegFotosToe(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-border bg-card px-3 text-center text-base font-semibold leading-tight focus-within:outline focus-within:outline-3 focus-within:outline-ring">
                    <ImageIcon className="size-5" aria-hidden />
                    {fotos.length ? "Nog een foto kiezen" : "Kies een foto"}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      data-testid="fotos-kiezen"
                      disabled={fotos.length >= MAX_FOTOS}
                      onChange={(e) => {
                        voegFotosToe(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>

                {fotos.length ? (
                  <div className="mt-4 space-y-3" data-testid="gekozen-fotos">
                    <p className="text-base font-semibold">
                      {fotos.length === 1
                        ? "1 foto gekozen"
                        : `${fotos.length} foto's — samen één recept, in deze volgorde`}
                    </p>
                    <ol className="space-y-2">
                      {fotos.map((f, i) => (
                        <li
                          key={f.id}
                          className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-2"
                        >
                          <img
                            src={f.voorbeeld}
                            alt={`Foto ${i + 1}`}
                            className="size-16 shrink-0 rounded-xl object-cover"
                          />
                          <span className="min-w-16 flex-1 text-base font-semibold">
                            Foto {i + 1}
                          </span>
                          {/* Bij grote tekst op een eigen regel, en mag zelf ook omslaan (BUG-220). */}
                          <span className="flex flex-wrap gap-1">
                            {fotos.length > 1 ? (
                              <>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="size-12"
                                  disabled={i === 0}
                                  aria-label={`Foto ${i + 1} hoger`}
                                  onClick={() => setFotos((l) => verschuif(l, i, -1))}
                                >
                                  <ArrowUp className="size-5" aria-hidden />
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="size-12"
                                  disabled={i === fotos.length - 1}
                                  aria-label={`Foto ${i + 1} lager`}
                                  onClick={() => setFotos((l) => verschuif(l, i, 1))}
                                >
                                  <ArrowDown className="size-5" aria-hidden />
                                </Button>
                              </>
                            ) : null}
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-12"
                              aria-label={`Foto ${i + 1} weghalen`}
                              onClick={() => haalFotoWeg(f.id)}
                            >
                              <Trash2 className="size-5" aria-hidden />
                            </Button>
                          </span>
                        </li>
                      ))}
                    </ol>
                    {ocrKan ? (
                      <Button
                        type="button"
                        onClick={() => void leesFotos("toestel")}
                        disabled={fotosBezig !== ""}
                        className="h-auto min-h-14 w-full whitespace-normal rounded-2xl py-3 text-base"
                      >
                        {fotosBezig === "toestel" ? (
                          <Loader2 className="size-5 animate-spin" aria-hidden />
                        ) : (
                          <Smartphone className="size-5" aria-hidden />
                        )}
                        Lees op dit toestel (gratis)
                      </Button>
                    ) : (
                      <p
                        className="text-[0.95rem] text-muted-foreground"
                        data-testid="ocr-niet-beschikbaar"
                      >
                        {OCR_NIET_BESCHIKBAAR}
                      </p>
                    )}
                    <Button
                      type="button"
                      variant={ocrKan ? "outline" : "default"}
                      onClick={() => void leesFotos("ai")}
                      disabled={fotosBezig !== ""}
                      className="h-auto min-h-14 w-full whitespace-normal rounded-2xl py-3 text-base"
                    >
                      {fotosBezig === "ai" ? (
                        <Loader2 className="size-5 animate-spin" aria-hidden />
                      ) : (
                        <Sparkles className="size-5" aria-hidden />
                      )}
                      {fotos.length > 1
                        ? "Lees de foto's met de slimme hulp"
                        : "Lees de foto met de slimme hulp"}
                      {fotoTestmodus ? " (testmodus)" : ""}
                    </Button>
                    {(() => {
                      // A-057 (M6): vooraf zeggen wat het kost (per foto).
                      if (fotoTestmodus)
                        return (
                          <p
                            className="text-[0.95rem] text-muted-foreground"
                            data-testid="foto-kost"
                          >
                            Testmodus: kost geen credits. In de echte app kost elke foto één keer
                            "foto lezen".
                          </p>
                        );
                      const k = fotoLeesKost(
                        kost("import_foto"),
                        fotos.length,
                        credits.data?.saldo ?? null,
                      );
                      return k ? (
                        <p className="text-[0.95rem] text-muted-foreground" data-testid="foto-kost">
                          {k.tekst}
                        </p>
                      ) : null;
                    })()}
                  </div>
                ) : null}
              </div>

              <div className="border-t border-border pt-4">
                <p className="text-base font-semibold">Een gerecht dat je voor je ziet</p>
                <p className="text-base text-muted-foreground">
                  Neem een foto van een bord eten. We stellen een passend recept voor. Dat is een
                  gok, dus kijk het goed na.
                </p>
                <label className="mt-3 flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-border bg-card px-3 text-center text-base font-semibold focus-within:outline focus-within:outline-3 focus-within:outline-ring">
                  {suggereren ? (
                    <Loader2 className="size-5 animate-spin" aria-hidden />
                  ) : (
                    <Sparkles className="size-5" aria-hidden />
                  )}
                  Gerecht herkennen
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void handleFotoSuggestie(f);
                    }}
                  />
                </label>
              </div>
              {importFout ? <ImportFout fout={importFout} onKies={kiesAlternatief} /> : null}
            </div>
          )}

          {manier === "zelf" && (
            <p className="mt-4 text-base text-muted-foreground">
              Vul hieronder gewoon een naam in. Ingrediënten en stappen mag je later aanvullen.
              Liever één ding tegelijk? Zet “Stap voor stap” aan.
            </p>
          )}
        </section>
      )}

      {!recipe && (
        <StappenKeuze
          aan={stapsgewijs}
          onWissel={(aan) => {
            setStapsgewijs(aan);
            setStap(1);
            bewaarStappenKeuze(aan);
          }}
        />
      )}
      {stapsgewijs && <StappenKop stap={stap} />}

      {!recipe && !formulierZichtbaar() ? (
        <p className="text-base text-muted-foreground" data-testid="formulier-later">
          Kies hierboven hoe je begint. Weet je de naam al? Typ hem hieronder: daarna verschijnen
          ingrediënten, bereiding en foto.
        </p>
      ) : null}
      <section className="space-y-4">
        <div className={toon(1) ? "" : "hidden"}>
          <Label htmlFor="title" className="text-base">
            Naam van het gerecht
          </Label>
          <Input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-describedby="title-hulp"
            className="mt-2 h-14 text-base"
          />
          <p id="title-hulp" className="mt-1 text-[0.9rem] text-muted-foreground">
            Bijvoorbeeld: Stoofvlees van oma
          </p>
        </div>




        <div className={toon(2) ? "" : "hidden"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="ingredienten" className="text-base">
              Ingrediënten — één per regel
            </Label>
            <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full border-2 border-border bg-card px-4 text-base font-semibold">
              {recognizing ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <Camera className="size-5" />
              )}
              Herken op foto
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleIngredientPhoto(f);
                }}
              />
            </label>
          </div>
          <Textarea
            id="ingredienten"
            value={ingredientTekst}
            onChange={(e) => setIngredientTekst(e.target.value)}
            rows={6}
            aria-describedby="ingredienten-hulp"
            className="mt-2 text-base"
          />
          <div className="mt-2">
            <DicteerKnop
              testId="dicteer-ingredienten"
              label="Ingrediënten inspreken"
              onTekst={(zin) => setIngredientTekst((t) => voegDictaatToe(t, zin))}
            />
          </div>
          {/* Voorbeeld als hulptekst i.p.v. placeholder: grijze voorbeeldtekst in het
              veld leek al ingevuld (BUG-038). */}
          <p id="ingredienten-hulp" className="mt-1 text-[0.9rem] text-muted-foreground">
            Eén ingrediënt per regel, bijvoorbeeld: 500 g bloem · 2 eieren · snufje zout
          </p>
          <VolgordeLijst
            id="volgorde-ingredienten"
            titel="Volgorde van de ingrediënten aanpassen"
            items={telbareRegels(ingredientTekst)}
            onVerplaats={(i, r) => setIngredientTekst((t) => verplaatsRegel(t, i, r))}
          />
        </div>

        {ingredientTekst.trim() && toon(2) && (
          <Voedingswaarden
            ingredienten={parseIngredientText(ingredientTekst)}
            porties={Number(servings) || schatting || 4}
          />
        )}

        <div className={toon(3) ? "" : "hidden"}>
          <Label htmlFor="stappen" className="text-base">
            Bereiding — één stap per regel
          </Label>
          <Textarea
            id="stappen"
            value={stappenTekst}
            onChange={(e) => setStappenTekst(e.target.value)}
            rows={7}
            aria-describedby="stappen-hulp"
            className="mt-2 text-base"
          />
          {/* M4: elke ingesproken zin wordt een nieuwe stap. */}
          <div className="mt-2">
            <DicteerKnop
              testId="dicteer-stappen"
              label="Stap inspreken"
              onTekst={(zin) => setStappenTekst((t) => voegDictaatToe(t, zin))}
            />
          </div>
          <p id="stappen-hulp" className="mt-1 text-[0.9rem] text-muted-foreground">
            Eén stap per regel, bijvoorbeeld: Verwarm de oven op 180 graden.
          </p>
          <VolgordeLijst
            id="volgorde-stappen"
            titel="Volgorde van de stappen aanpassen"
            items={telbareRegels(stappenTekst)}
            onVerplaats={(i, r) => {
              setStappenTekst((t) => verplaatsRegel(t, i, r));
              // "Wat gebruik je bij deze stap" verhuist mee met de stap.
              setStapKeuze((k) => wisselSleutels(k, i, i + r));
            }}
          />
          {stappen.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void kuisTekstOp()}
              disabled={taalBezig}
              className="mt-2 h-12"
            >
              {taalBezig ? <Loader2 className="size-5 animate-spin" /> : <Sparkles className="size-5" />}
              Tekst opschonen
            </Button>
          )}
        </div>

        <Dialog open={taalVoorstel !== null} onOpenChange={(o) => !o && setTaalVoorstel(null)}>
          <DialogContent className="max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Voorstel voor je tekst</DialogTitle>
              <DialogDescription>
                Alleen de taal is verbeterd. Hoeveelheden, tijden en volgorde blijven gelijk.
              </DialogDescription>
            </DialogHeader>
            <ol className="space-y-2 text-base">
              {(taalVoorstel ?? []).map((s, i) => (
                <li key={i} className="rounded-2xl border border-border bg-card p-3">
                  <span className="mr-2 font-semibold text-primary">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setTaalVoorstel(null)} className="h-14">
                Annuleren
              </Button>
              <Button
                onClick={() => {
                  if (taalVoorstel) setStappenTekst(taalVoorstel.join("\n"));
                  setTaalVoorstel(null);
                  toast.success("Tekst bijgewerkt");
                }}
                className="h-14"
              >
                Bewaren
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {stappen.length > 0 && formIngredienten.length > 0 && toon(3) && (
          <div>
            <Label className="text-base">Wat gebruik je bij elke stap?</Label>
            <p className="mt-1 text-base text-muted-foreground">
              We raden het zelf al aan. Tik een ingrediënt aan of uit om het bij te sturen.
            </p>
            <div className="mt-3 space-y-3">
              {stappen.map((s, i) => {
                const aan = new Set(
                  (stapKoppeling[i] ?? []).map((tr) => normaliseer(formIngredienten[tr.idx]!.name)),
                );
                return (
                  <div key={i} className="rounded-2xl border border-border bg-card p-3">
                    <p className="text-base">
                      <span className="mr-2 font-semibold text-primary">{i + 1}</span>
                      {s}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {formIngredienten.map((ing, idx) => ({ ing, idx })).filter(({ ing }) => aan.has(normaliseer(ing.name))).map(({ ing, idx }) => {
                        const actief = aan.has(normaliseer(ing.name));
                        return (
                          <button
                            key={`${i}-${idx}`}
                            type="button"
                            aria-pressed={actief}
                            onClick={() => wisselStapIngredient(i, ing.name)}
                            className={
                              actief
                                ? "inline-flex min-h-11 items-center rounded-full bg-primary px-3 text-base font-semibold text-primary-foreground"
                                : "inline-flex min-h-11 items-center rounded-full border border-border bg-card px-3 text-base text-muted-foreground"
                            }
                          >
                            {ing.name}
                          </button>
                        );
                      })}
                    </div>
                    <details className="mt-3">
                      <summary className="min-h-12 cursor-pointer py-3 text-base font-semibold text-primary">Ingrediënten aanpassen</summary>
                      <div className="flex flex-wrap gap-2 pt-2">
                        {formIngredienten.map((ing, idx) => {
                          const actief = aan.has(normaliseer(ing.name));
                          return <Button key={`extra-${i}-${idx}`} type="button" variant={actief ? "default" : "outline"} className="min-h-12" onClick={() => wisselStapIngredient(i, ing.name)}>{ing.name}</Button>;
                        })}
                      </div>
                    </details>
                  </div>
                );
              })}
            </div>
          </div>
        )}


        <div className={toon(1) && formulierZichtbaar() ? "" : "hidden"}>
          <Label className="text-base">Foto van het gerecht</Label>
          <div className="mt-2 flex items-center gap-4">
            <div className="relative shrink-0">
              <RecipePhoto
                path={photoPath ?? voorstelFoto}
                alt={title || "Gerecht"}
                className="size-24 rounded-2xl"
              />
              {(photoPath || voorstelFoto) && (
                <button
                  type="button"
                  onClick={verwijderFoto}
                  aria-label="Foto verwijderen"
                  className="absolute -right-2 -top-2 flex size-9 items-center justify-center rounded-full border border-border bg-card text-foreground shadow"
                >
                  <X className="size-5" aria-hidden />
                </button>
              )}
              {fotoBezig && !photoPath && !voorstelFoto && (
                <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-card/70">
                  <Loader2 className="size-6 animate-spin" aria-hidden />
                </div>
              )}
            </div>
            <div className="space-y-2">
              <FotoKiezer
                bezig={uploading}
                heeftFoto={!!(photoPath || voorstelFoto)}
                onBestand={(f) => void handlePhoto(f)}
              />
              {!photoPath && voorstelFoto && (
                <p className="text-base text-muted-foreground">
                  Voorgestelde foto. Niet goed? Klik op het kruisje.
                </p>
              )}
              {!photoPath && !voorstelFoto && (
                <button
                  type="button"
                  onClick={() => {
                    setFotoGeweigerd(false);
                    void maakVoorstelFoto();
                  }}
                  className="flex min-h-11 items-center text-base font-semibold text-primary"
                >
                  Stel een foto voor
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {stapsgewijs && stap === 4 ? (
        <NieuwReceptControle
          titel={title}
          ingredienten={formIngredienten.map((i) => i.name).filter(Boolean)}
        />
      ) : null}
      {stapsgewijs && stap === 4 && (
        <StappenControle
          titel={title}
          heeftFoto={!!(photoPath || voorstelFoto)}
          ingredienten={formIngredienten.map((i) => i.name)}
          stappen={stappen}
          onNaarStap={setStap}
        />
      )}

      <section className={toon(4) ? "rounded-2xl border border-border bg-card" : "hidden"}>
        <button
          type="button"
          onClick={() => setMeerDetails(!meerDetails)}
          aria-expanded={meerDetails}
          className="flex min-h-14 w-full items-center justify-between px-4 text-left text-base font-semibold"
        >
          Meer details (tijd) — mag je overslaan
          <ChevronDown
            className={meerDetails ? "size-6 rotate-180 transition" : "size-6 transition"}
            aria-hidden
          />
        </button>

        {meerDetails && (
          <div className="space-y-4 border-t border-border p-4">
            <div>
              <Label htmlFor="description" className="text-base">
                Korte omschrijving
              </Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="mt-2 text-base"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">

              <div>
                <Label htmlFor="prep" className="text-base">
                  Voorbereiden (min)
                </Label>
                <Input
                  id="prep"
                  value={prep}
                  onChange={(e) => setPrep(e.target.value)}
                  inputMode="numeric"
                  className="mt-2 h-14 text-base"
                />
              </div>
              <div>
                <Label htmlFor="cook" className="text-base">
                  Koken (min)
                </Label>
                <Input
                  id="cook"
                  value={cook}
                  onChange={(e) => setCook(e.target.value)}
                  inputMode="numeric"
                  className="mt-2 h-14 text-base"
                />
              </div>
              <div className="sm:col-span-2">
                <p className="text-base font-medium">Soort gerecht</p>
                <SoortKeuze
                  waarde={category}
                  onKies={(c) => {
                    setCategory(c);
                    setSoortHandmatig(true);
                  }}
                />
              </div>
              <div>
                <Label htmlFor="difficulty" className="text-base">
                  Moeilijkheid
                </Label>
                <select
                  id="difficulty"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="mt-2 h-14 w-full rounded-2xl border-2 border-input bg-card px-4 text-base"
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <ReceptApparatuur
                titel={title}
                beschrijving={description}
                tags={tags.split(",").map((t) => t.trim()).filter(Boolean)}
                stappen={stappen}
                zelf={apparatuurZelf}
                zet={(a) => {
                  setApparatuurZelf(a);
                  setApparatuurAangepast(true);
                }}
              />
              <div>
                <Label htmlFor="tags" className="text-base">
                  Labels (met komma)
                </Label>
                <Input
                  id="tags"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  aria-describedby="tags-hulp"
                  className="mt-2 h-14 text-base"
                />
                {/* Zoals bij de ingrediënten: voorbeeld als hulptekst, niet als grijze tekst in het veld (BUG-038). */}
                <p id="tags-hulp" className="mt-1 text-[0.9rem] text-muted-foreground">
                  Bijvoorbeeld: vegetarisch, snel
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {ingevuld && !recipe && (
        <p className="text-base text-muted-foreground">
          Alles ingevuld op basis van wat je gaf. Lees het even na en pas aan wat je anders wil.
        </p>
      )}

      {stapsgewijs && (
        <StappenNavigatie
          stap={stap}
          titel={title}
          bezig={saving}
          bewaarLabel={koppelMaaltijd ? "Bewaren en koppelen" : "Bewaren"}
          onVorige={() => setStap(vorigeStap(stap))}
          onVolgende={() => setStap(volgendeStap(stap))}
          onBewaar={() => void handleSave()}
        />
      )}
      <div
        className={
          stapsgewijs || (!recipe && !toonBewaren)
            ? "hidden"
            : "sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 -mx-1 rounded-2xl border border-border bg-card/95 p-2 shadow-lg backdrop-blur md:bottom-4"
        }
      >
        <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 px-2 pb-1 text-base text-muted-foreground" aria-label="Wat is al ingevuld">
          {([
            ["Naam", !!title.trim()],
            ["Foto", !!photoPath],
            ["Ingrediënten", formIngredienten.length > 0],
            ["Bereiding", stappen.length > 0],
          ] as const).map(([label, ok]) => (
            <li key={label} className={ok ? "font-semibold text-primary" : ""}>{ok ? "✓" : "○"} {label}</li>
          ))}
        </ul>
        {!recipe && autoStatus ? (
          <p className="px-2 pb-1 text-center text-base text-muted-foreground" aria-live="polite">
            {autoStatus === "bezig" ? "Bezig met bewaren…" : "Automatisch bewaard als concept"}
          </p>
        ) : null}
        <Button onClick={openControle} disabled={saving} className="h-14 w-full text-lg">
          {saving ? <Loader2 className="size-5 animate-spin" /> : null}
          {koppelMaaltijd ? "Klaar en koppelen" : "Klaar"}
        </Button>
      </div>

      <Dialog open={controleOpen} onOpenChange={setControleOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-left text-xl">Klopt alles?</DialogTitle>
            <DialogDescription className="text-left text-base">
              Kijk je recept nog even na. Pas gerust iets aan en bewaar daarna.
            </DialogDescription>
          </DialogHeader>
          {/* Fase 1/2: past dit recept voor jou en voor wie in het huishouden meeëet? */}
          <NakijkVeiligheid
            titel={title}
            ingredienten={formIngredienten.map((i) => i.name).filter(Boolean)}
          />
          {formDubbel && !recipe ? (
            <DubbelMelding dubbel={formDubbel} onOpen={() => openBestaande(formDubbel.recept.id)} />
          ) : null}
          {/* Ronde 3 (FR-RI-05): wisselen tussen nakijken en een voorbeeld van het resultaat. */}
          <div role="group" aria-label="Weergave" className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={voorbeeldTonen ? "outline" : "default"}
              aria-pressed={!voorbeeldTonen}
              onClick={() => setVoorbeeldTonen(false)}
              className="h-12"
            >
              Nakijken
            </Button>
            <Button
              type="button"
              variant={voorbeeldTonen ? "default" : "outline"}
              aria-pressed={voorbeeldTonen}
              onClick={() => setVoorbeeldTonen(true)}
              className="h-12"
            >
              Voorbeeld
            </Button>
          </div>
          {voorbeeldTonen ? (
            <ReceptVoorbeeld
              titel={title}
              omschrijving={description}
              fotoPad={photoPath}
              soort={category}
              minuten={(Number(prep) || 0) + (Number(cook) || 0)}
              personen={Number(servings) || null}
              ingredienten={formIngredienten}
              stappen={stappen}
            />
          ) : null}
          <div className={voorbeeldTonen ? "space-y-5 border-t border-border pt-5" : "space-y-5"}>
            <label className="block text-base font-medium">
              Naam
              <Input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 h-14 text-base" />
            </label>
            <div>
              <p className="text-base font-medium">Soort gerecht</p>
              <SoortKeuze waarde={category} onKies={(c) => { setCategory(c); setSoortHandmatig(true); }} />
            </div>
            <div>
              <p className="text-base font-medium">Eetstijl</p>
              <EetstijlKeuze
                waarde={eetstijl}
                onKies={(e) => {
                  setEetstijl(e);
                  setEetstijlHandmatig(true);
                }}
              />
            </div>
            <div>
              <p className="text-base font-medium">Moeilijkheid</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {DIFFICULTIES.map((d) => (
                  <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}
                    className={difficulty === d ? "min-h-12 rounded-full bg-primary px-4 text-base font-medium text-primary-foreground" : "min-h-12 rounded-full border-2 border-input bg-card px-4 text-base"}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-base">Voorbereiden (min)<Input type="number" min={0} value={prep} onChange={(e) => setPrep(e.target.value)} className="mt-1 h-14 text-base" /></label>
              <label className="text-base">Koken (min)<Input type="number" min={0} value={cook} onChange={(e) => setCook(e.target.value)} className="mt-1 h-14 text-base" /></label>
            </div>
            <ul className="space-y-1 rounded-2xl bg-secondary p-4 text-base">
              <li>{photoPath ? "✓ Foto" : "○ Nog geen foto (we maken er zelf één)"}</li>
              <li>{formIngredienten.length ? `✓ ${formIngredienten.length} ingrediënten` : "○ Nog geen ingrediënten"}</li>
              <li>{stappen.length ? `✓ ${stappen.length} stappen` : "○ Nog geen stappen"}</li>
            </ul>
            <div className="grid gap-2">
              <Button onClick={() => { setControleOpen(false); void handleSave(); }} disabled={saving} className="h-14 w-full text-lg">
                {koppelMaaltijd
                  ? "Bewaren en koppelen"
                  : formDubbel && !recipe
                    ? "Toch bewaren"
                    : "Bewaren"}
              </Button>
              <Button variant="secondary" onClick={() => setControleOpen(false)} className="h-14 w-full text-lg">Nog iets aanpassen</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={vensterOpen} onOpenChange={(open) => !open && sluitVenster()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-left text-xl">Kijk je recept na</DialogTitle>
            <DialogDescription className="text-left text-base">
              Er is nog niets bewaard. Pas aan wat je anders wil en bewaar het daarna.
            </DialogDescription>
          </DialogHeader>
          {vbBezig && (
            <p className="flex items-center gap-3 py-6 text-base text-muted-foreground">
              <Loader2 className="size-5 animate-spin text-primary" aria-hidden />
              Recept wordt opgehaald…
            </p>
          )}
          {!vbBezig && vbFout && (
            <div className="py-2">
              <p className="text-base">{vbFout}</p>
              <Button
                onClick={() => void schrijfMetAi(zoekTerm.trim() || vbTitel)}
                className="mt-3 h-14 w-full text-base"
              >
                <Sparkles className="size-5" />
                Laat de AI dit recept uitschrijven
              </Button>
            </div>
          )}
          <div className={voorbeeld && !vbBezig ? "space-y-4" : "hidden"}>
            {voorbeeld && vbBron ? <BronRegel bron={vbBron} /> : null}
            {voorbeeld ? <NakijkVeiligheid titel={vbTitel} ingredienten={vbIngNamen} /> : null}
            {vbDubbel ? (
              <DubbelMelding dubbel={vbDubbel} onOpen={() => openBestaande(vbDubbel.recept.id)} />
            ) : null}
            <OnzekerLijst items={vbOnzeker} />
            {voorbeeld?.image_url && !vbFotoWeg ? (
              <div className="relative">
                <RecipePhoto
                  path={voorbeeld.image_url}
                  alt={vbTitel || voorbeeld.title}
                  className="h-44 w-full rounded-2xl"
                />
                <button
                  type="button"
                  onClick={() => setVbFotoWeg(true)}
                  aria-label="Foto niet gebruiken"
                  className="absolute right-2 top-2 flex size-10 items-center justify-center rounded-full border border-border bg-card text-foreground shadow"
                >
                  <X className="size-5" aria-hidden />
                </button>
                <p className="mt-2 text-base text-muted-foreground">
                  Deze foto wordt mee bewaard. Niet goed? Klik op het kruisje.
                </p>
              </div>
            ) : null}
            <div>
              <Label htmlFor="vb-titel" className="text-base">
                Naam
                <NakijkLabel toon={vbMoetNakijken("naam")} />
              </Label>
              <Input
                id="vb-titel"
                value={vbTitel}
                onChange={(e) => setVbTitel(e.target.value)}
                className="mt-2 h-14 text-base"
              />
            </div>
            <div>
              <Label htmlFor="vb-ing" className="text-base">
                Ingrediënten — één per regel
                <NakijkLabel
                  toon={vbMoetNakijken("ingredienten") || vbMoetNakijken("hoeveelheden")}
                />
              </Label>
              <Textarea
                id="vb-ing"
                value={vbIngredienten}
                onChange={(e) => setVbIngredienten(e.target.value)}
                rows={6}
                className="mt-2 text-base"
              />
            </div>
            <div>
              <Label htmlFor="vb-stap" className="text-base">
                Bereiding — één stap per regel
                <NakijkLabel toon={vbMoetNakijken("stappen")} />
              </Label>
              <Textarea
                id="vb-stap"
                value={vbStappen}
                onChange={(e) => setVbStappen(e.target.value)}
                rows={8}
                className="mt-2 text-base"
              />
            </div>
            <div>
              <p className="text-base font-medium">Soort gerecht</p>
              <SoortKeuze waarde={vbSoort} onKies={setVbSoort} />
            </div>

          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {voorbeeld && !vbBezig ? (
              <>
                <Button variant="outline" onClick={bevestigVoorbeeld} className="h-14 text-base">
                  Eerst aanpassen
                </Button>
                <Button
                  onClick={() => void bewaarVoorbeeld()}
                  disabled={saving || !vbTitel.trim()}
                  className="h-14 text-base"
                >
                  {saving
                    ? "Bezig met bewaren…"
                    : vbDubbel
                      ? "Toch bewaren"
                      : "Bewaar bij mijn recepten"}
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={sluitVenster} className="h-14 text-base">
                Annuleren
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      </div>
  );
}

/** Grote knoppen om de soort van een gerecht te kiezen. */
function SoortKeuze({
  waarde,
  onKies,
}: {
  waarde: string;
  onKies: (soort: string) => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {CATEGORIES.map((c) => {
        const actief = waarde === c;
        return (
          <button
            key={c}
            type="button"
            aria-pressed={actief}
            onClick={() => onKies(c)}
            className={
              actief
                ? "min-h-12 rounded-full bg-primary px-4 text-base font-medium text-primary-foreground"
                : "min-h-12 rounded-full border-2 border-input bg-card px-4 text-base"
            }
          >
            {soortLabel(c)}
          </button>
        );
      })}
    </div>
  );
}

function EetstijlKeuze({ waarde, onKies }: { waarde: Eetstijl; onKies: (waarde: Eetstijl) => void }) {
  return <div className="mt-2 grid grid-cols-3 gap-2">{EETSTIJLEN.map((keuze) => <Button key={keuze.waarde} type="button" variant={waarde === keuze.waarde ? "default" : "outline"} className="min-h-12 px-2" onClick={() => onKies(keuze.waarde)}>{keuze.label}</Button>)}</div>;
}
