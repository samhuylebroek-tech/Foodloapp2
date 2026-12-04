import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Cloud, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { PageSkeleton } from "@/components/PageSkeleton";
import { ModuleNietBeschikbaar } from "@/components/ModuleNietBeschikbaar";
import { VoedingKeuze } from "@/components/voeding/VoedingKeuze";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { bewaarKennismaking, leesToestelKennismaking, type Kennismaking } from "@/lib/kennismaking";
import {
  allergeenNaam,
  gelijkeVoeding,
  opslagStand,
  opsomming,
  standTekst,
  vergelijkToestelAccount,
} from "@/lib/gezondheid/voeding-sync";
import {
  DIEETEN,
  LEGE_VOEDING,
  normaliseerVoeding,
  toestemmingDatum,
  type Voeding,
} from "@/lib/persoonlijke-voeding";
import {
  bewaarPersoonlijkeVoedingMetControle,
  usePersoonlijkeVoeding,
  wisPersoonlijkeVoeding,
} from "@/lib/voeding-db";

export const Route = createFileRoute("/mijn-voeding")({
  head: () => ({
    meta: [
      { title: "Mijn allergieën en voorkeuren – Foodlo" },
      {
        name: "description",
        content: "Je allergieën, intoleranties, dieet en wat je liever niet eet. Alleen voor jou.",
      },
    ],
  }),
  component: MijnVoedingPagina,
});

const BELOFTE = "Alleen voor jou. Nooit naar de AI. Niet zichtbaar voor je gezin.";

function MijnVoedingPagina() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = usePersoonlijkeVoeding();
  const account = q.data?.data ?? null;
  const opAccountMogelijk = q.data?.beschikbaar !== false;
  const [v, setV] = useState<Voeding | null>(null);
  /** De accountversie waarmee je begon te bewerken (M2: gelijktijdige wijzigingen herkennen). */
  const [basis, setBasis] = useState<string | null>(null);
  const [begin, setBegin] = useState<Voeding | null>(null);
  const [vraagToestemming, setVraagToestemming] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [toestelVersie, setToestelVersie] = useState(0);
  const toestel = useMemo(
    () => leesToestelKennismaking(user?.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, toestelVersie],
  );

  // Beginwaarde: wat op je account staat, anders wat op dit toestel staat (zoals voorheen).
  useEffect(() => {
    if (!user || q.isLoading || v) return;
    if (account) {
      const n = normaliseerVoeding(account);
      setV(n);
      setBegin(n);
      setBasis(account.bijgewerkt_op ?? null);
      return;
    }
    const k = leesToestelKennismaking(user.id);
    setV(normaliseerVoeding({ ...LEGE_VOEDING, allergieen: k.allergieen, dieet: k.dieet ?? null }));
  }, [user, q.isLoading, account, v]);

  // Kwam er intussen een nieuwere versie binnen (ander toestel) en veranderde je hier nog niets?
  // Dan die tonen. Veranderde je wel iets, dan voegt "Bewaren" beide samen (beslisBewaren).
  useEffect(() => {
    if (!account || !v || !begin) return;
    const nieuw = account.bijgewerkt_op ?? null;
    if (basis === nieuw) return;
    if (gelijkeVoeding(v, begin)) {
      const n = normaliseerVoeding(account);
      setV(n);
      setBegin(n);
      setBasis(nieuw);
    }
  }, [account, v, begin, basis]);

  const stand = opslagStand({
    beschikbaar: opAccountMogelijk,
    account,
    toestel: normaliseerVoeding({ allergieen: toestel.allergieen, dieet: toestel.dieet ?? null }),
  });
  const verschil = account
    ? vergelijkToestelAccount(toestel, account)
    : { soort: "gelijk" as const };

  function opToestel(w: Pick<Voeding, "allergieen" | "dieet">) {
    if (!user) return;
    const k = leesToestelKennismaking(user.id);
    const nieuw: Kennismaking = { ...k, allergieen: [...w.allergieen] };
    if (w.dieet) nieuw.dieet = w.dieet;
    else delete nieuw.dieet;
    bewaarKennismaking(user.id, nieuw);
    setToestelVersie((n) => n + 1);
  }

  async function naarAccount(w: Voeding, toestemmingOp: string, eersteKeer: boolean) {
    if (!user) return;
    setBezig(true);
    try {
      const uit = await bewaarPersoonlijkeVoedingMetControle({
        userId: user.id,
        mijn: w,
        toestemmingOp,
        verwacht: eersteKeer ? null : basis,
      });
      if (uit.soort === "ingetrokken") {
        toast.warning(
          "Op een ander toestel werd je toestemming net ingetrokken. Wil je het toch op je account bewaren?",
        );
        // Bewust niet opnieuw laden: dan blijft wat je net koos staan tot je opnieuw toestemt.
        setBasis(null);
        setVraagToestemming(true);
        return;
      }
      // Dit toestel volgt je account: wat je hier weghaalt, geldt dan ook echt niet meer.
      opToestel(uit.voeding);
      setV(uit.voeding);
      setBegin(uit.voeding);
      await qc.invalidateQueries({ queryKey: ["persoonlijke-voeding", user.id] });
      const vers = qc.getQueryData<{ data: { bijgewerkt_op?: string } | null }>([
        "persoonlijke-voeding",
        user.id,
      ]);
      setBasis(vers?.data?.bijgewerkt_op ?? null);
      setVraagToestemming(false);
      if (uit.soort === "samengevoegd") {
        toast.warning(
          `Op een ander toestel werd intussen ook iets gewijzigd. We hebben beide samengevoegd: ${opsomming(uit.vanAnder)} staat er nu ook bij. Kijk het even na.`,
          { duration: 12000 },
        );
      } else if (eersteKeer) {
        toast.success("Bewaard op je account. Ook op je andere toestellen.", {
          action: {
            label: "Ongedaan maken",
            onClick: () => {
              void wisPersoonlijkeVoeding(user.id).then(() =>
                qc.invalidateQueries({ queryKey: ["persoonlijke-voeding", user.id] }),
              );
            },
          },
        });
      } else toast.success("Bewaard op al je toestellen");
    } catch {
      toast.error("Bewaren lukte niet. Je keuzes staan nog op dit toestel.");
      opToestel(w);
    } finally {
      setBezig(false);
    }
  }

  function bewaar() {
    if (!v || !user) return;
    if (account) {
      void naarAccount(v, account.toestemming_op, false);
      return;
    }
    if (opAccountMogelijk) {
      setVraagToestemming(true);
      return;
    }
    opToestel(v);
    toast.success("Bewaard op dit toestel");
  }

  /** Verschil toestel ↔ account: jij kiest (nooit stil overschrijven). */
  function verschilOpAccount() {
    if (!account || verschil.soort === "gelijk") return;
    const erbij = normaliseerVoeding({
      ...account,
      allergieen: [
        ...account.allergieen,
        ...(verschil.soort === "toestel-heeft-meer" ? verschil.allergieen : []),
      ],
      dieet: verschil.dieet ?? account.dieet,
    });
    void naarAccount(erbij, account.toestemming_op, false);
  }

  function verschilVanToestel() {
    if (!account || !user) return;
    const oud = leesToestelKennismaking(user.id);
    opToestel(account);
    toast.success("Dit toestel volgt nu je account", {
      action: {
        label: "Ongedaan maken",
        onClick: () => {
          bewaarKennismaking(user.id, oud);
          setToestelVersie((n) => n + 1);
        },
      },
    });
  }

  async function trekIn() {
    if (!user || !account) return;
    if (
      !window.confirm(
        "Wil je je allergieën en voorkeuren van je account wissen? Op dit toestel blijven ze staan.",
      )
    )
      return;
    setBezig(true);
    try {
      opToestel(account);
      await wisPersoonlijkeVoeding(user.id);
      await qc.invalidateQueries({ queryKey: ["persoonlijke-voeding", user.id] });
      toast.success("Gewist van je account. Ze staan nu alleen nog op dit toestel.");
    } catch {
      toast.error("Wissen lukte niet. Probeer het opnieuw.");
    } finally {
      setBezig(false);
    }
  }

  return (
    <AppShell title="Mijn allergieën en voorkeuren">
      <div className="space-y-7">
        <Button asChild variant="ghost" className="-ml-2 w-fit">
          <Link to="/instellingen" hash="maaltijden">
            <ArrowLeft className="size-5" aria-hidden /> Instellingen
          </Link>
        </Button>

        <div className="paneel flex flex-wrap items-start gap-3 p-4">
          <Lock className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
          <p className="min-w-0 flex-1 text-lg font-semibold">{BELOFTE}</p>
          {/* M6: over de volle breedte (niet naast het slot), zodat "toestemming van …" bij
              200 % niet midden in een woord afbreekt. */}
          {account ? (
            <p
              className="basis-full text-base text-muted-foreground"
              data-testid="voeding-toestemming"
            >
              Op je account bewaard met je toestemming van{" "}
              <span className="whitespace-nowrap">{toestemmingDatum(account.toestemming_op)}</span>.
            </p>
          ) : (
            <p className="basis-full text-base text-muted-foreground">
              Nu staan je keuzes alleen op dit toestel.
            </p>
          )}
          <p
            data-testid="voeding-stand"
            className={`flex basis-full items-start gap-2 rounded-2xl px-3 py-1 text-base font-semibold ${
              stand === "account"
                ? "bg-secondary text-secondary-foreground"
                : "bg-honing-zacht text-honing-foreground"
            }`}
          >
            {stand === "account" ? (
              <Cloud className="mt-0.5 size-5 shrink-0" aria-hidden />
            ) : (
              <Smartphone className="mt-0.5 size-5 shrink-0" aria-hidden />
            )}
            <span className="min-w-0">{standTekst(stand)}</span>
          </p>
        </div>

        {account && verschil.soort !== "gelijk" ? (
          <section
            aria-labelledby="verschil-titel"
            className="rounded-[1.25rem] bg-honing-zacht p-4 ring-1 ring-honing/40"
          >
            <h2 id="verschil-titel" className="text-lg font-semibold text-honing-foreground">
              Dit toestel weet iets meer dan je account
            </h2>
            <p className="mt-2 text-base text-honing-foreground">
              {verschil.soort === "toestel-heeft-meer"
                ? `Op dit toestel staat ook: ${opsomming(verschil.allergieen.map(allergeenNaam))}. `
                : ""}
              {verschil.dieet
                ? `Op dit toestel staat het dieet "${DIEETEN.find((d) => d.id === verschil.dieet)?.naam ?? verschil.dieet}". `
                : ""}
              Voor je veiligheid geldt dat hier nog. Wat wil je?
            </p>
            <div className="mt-4 grid gap-2">
              <Button onClick={verschilOpAccount} disabled={bezig} className="w-full">
                <Cloud className="size-5" aria-hidden /> Ook op mijn account zetten
              </Button>
              <Button
                variant="zacht"
                onClick={verschilVanToestel}
                disabled={bezig}
                className="w-full"
              >
                Hier weghalen, mijn account volgen
              </Button>
            </div>
          </section>
        ) : null}

        {!opAccountMogelijk ? <ModuleNietBeschikbaar compact naam="Bewaren op je account" /> : null}

        {q.isLoading || !v ? (
          <PageSkeleton rows={3} />
        ) : (
          <>
            <VoedingKeuze waarde={v} onWijzig={setV} />

            {vraagToestemming ? (
              <section
                aria-labelledby="toestemming-titel"
                className="rounded-[1.25rem] bg-honing-zacht p-4 ring-1 ring-honing/40"
              >
                <h2 id="toestemming-titel" className="text-lg font-semibold text-honing-foreground">
                  Mogen we dit bewaren op je account?
                </h2>
                <p className="mt-2 text-base text-honing-foreground">
                  {BELOFTE} Dan weet Foodlo het ook op je andere toestellen. Je kan dit altijd weer
                  wissen.
                </p>
                <div className="mt-4 grid gap-2">
                  <Button
                    onClick={() => void naarAccount(v, new Date().toISOString(), true)}
                    disabled={bezig}
                    className="w-full"
                  >
                    <ShieldCheck className="size-5" aria-hidden /> Ja, bewaar op mijn account
                  </Button>
                  <Button
                    variant="zacht"
                    onClick={() => {
                      opToestel(v);
                      setVraagToestemming(false);
                      toast.success("Bewaard op dit toestel");
                    }}
                    disabled={bezig}
                    className="w-full"
                  >
                    <Smartphone className="size-5" aria-hidden /> Nee, alleen op dit toestel
                  </Button>
                </div>
              </section>
            ) : (
              <Button onClick={bewaar} disabled={bezig} className="w-full">
                Bewaren
              </Button>
            )}

            {opAccountMogelijk && !account && !vraagToestemming ? (
              <p className="text-base text-muted-foreground">
                Intoleranties en “liever niet” onthoudt Foodlo pas als je ze op je account bewaart.
              </p>
            ) : null}

            {account ? (
              <Button
                variant="ghost"
                onClick={() => void trekIn()}
                disabled={bezig}
                className="w-full text-destructive"
              >
                Toestemming intrekken en wissen van mijn account
              </Button>
            ) : null}
          </>
        )}
      </div>
    </AppShell>
  );
}
