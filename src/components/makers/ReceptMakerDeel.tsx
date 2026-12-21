/**
 * Op de receptpagina (module B): bronvermelding "Van <maker>", video-link, "Bewaar in…" en een
 * meldknop voor openbare recepten. Zonder de tabellen (productie vóór 0008) toont dit niets.
 */
import { veiligeExterneLink } from "@/lib/beveiliging/veilige-link";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { videoBron } from "@/lib/makers";
import { haalPubliekeBron, telReceptWeergave } from "@/lib/makers-db";
import { MAKER_PROFIEL_MODULE } from "@/lib/maker-foto";
import { useModuleBeschikbaar } from "@/lib/module-beschikbaar";
import { BewaarIn } from "./BewaarIn";
import { MakerBron, MeldKnop } from "./MakerOnderdelen";
import { VindIkLeuk } from "./VindIkLeuk";

export function ReceptMakerDeel({
  receptId,
  zonderVideo = false,
}: {
  receptId: string;
  /** Fase 4: de video van de maker staat al op de videokaart (met tijden bij de stappen). */
  zonderVideo?: boolean;
}) {
  const { user } = useAuth();
  const makers = useModuleBeschikbaar("creators");
  const verzamelingen = useModuleBeschikbaar("collections");
  const { data: bron } = useQuery({
    queryKey: ["recept-bron", receptId],
    enabled: makers.beschikbaar,
    queryFn: () => haalPubliekeBron(receptId),
    staleTime: 60 * 1000,
  });
  const video = zonderVideo ? null : videoBron(bron?.publicatie.video_url);
  const eigen = bron?.maker.user_id === user?.id;
  // M9 E-01: een weergave tellen voor de maker (alleen dagtotalen, nooit wie; niet je eigen
  // recept). De databank telt alleen openbare, goedgekeurde recepten (voorstel 0031).
  const weergaven = useModuleBeschikbaar(MAKER_PROFIEL_MODULE);
  const telbaar = !!bron && !!user && !eigen && weergaven.beschikbaar;
  useEffect(() => {
    if (telbaar) void telReceptWeergave(receptId);
  }, [telbaar, receptId]);

  if (!bron && !verzamelingen.beschikbaar) return null;
  return (
    <div className="space-y-2">
      {bron ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <MakerBron maker={bron.maker} />
          {video ? (
            <a
              href={veiligeExterneLink(video.url)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 text-base font-semibold text-primary underline underline-offset-4"
            >
              <ExternalLink className="size-5 shrink-0" aria-hidden />
              Video op {video.platform}
              <span className="sr-only">(opent buiten Foodlo)</span>
            </a>
          ) : null}
        </div>
      ) : null}
      {/* M10-B: "Vind ik leuk" (voorstel 0033), apart van bewaren; alleen een totaal, nooit wie. */}
      {bron ? <VindIkLeuk receptId={receptId} eigen={eigen} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        {verzamelingen.beschikbaar ? <BewaarIn receptId={receptId} /> : null}
        {bron && !eigen ? (
          <MeldKnop soort="recept" doelId={receptId} label="Recept melden" />
        ) : null}
      </div>
    </div>
  );
}
