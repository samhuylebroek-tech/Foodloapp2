/**
 * M4 — Spraakknoppen (Web Speech API, op het toestel, zonder AI).
 * - `DicteerKnop`: inspreken in een tekstveld. Niet beschikbaar → geen knop, wel uitleg.
 * - `SpraakBediening`: kookstand bedienen met "volgende", "vorige", "herhaal", "timer 10 minuten".
 *   Luistert pas na een tik én een eenmalige toestemming, en alleen zolang de kookstand open is.
 */
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  herkenKookCommando,
  herkennerKlasse,
  SPRAAK_NIET_BESCHIKBAAR,
  type Herkenner,
  type KookCommando,
} from "@/lib/capture/spraak";

const TAAL = "nl-BE";

function foutUitleg(code: string): string {
  if (code === "not-allowed" || code === "service-not-allowed")
    return "Je gaf geen toegang tot de microfoon. Dat kan je aanzetten in de instellingen van je browser.";
  if (code === "no-speech") return "We hoorden niets. Tik opnieuw en spreek rustig.";
  if (code === "network") return "Inspreken lukt nu niet (geen verbinding). Typ het gewoon.";
  return "Inspreken lukte niet. Probeer het opnieuw of typ het.";
}

/** True na het laden in de browser als spraakherkenning bestaat (nooit tijdens server-rendering). */
export function useSpraakBeschikbaar(): boolean | null {
  const [kan, setKan] = useState<boolean | null>(null);
  useEffect(() => setKan(herkennerKlasse() !== null), []);
  return kan;
}

export function DicteerKnop({
  onTekst,
  label = "Inspreken",
  uitlegId,
  testId,
}: {
  /** Krijgt elke afgewerkte zin. */
  onTekst: (zin: string) => void;
  label?: string;
  uitlegId?: string;
  testId?: string;
}) {
  const kan = useSpraakBeschikbaar();
  const [luistert, setLuistert] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const herkenner = useRef<Herkenner | null>(null);
  const onTekstRef = useRef(onTekst);
  onTekstRef.current = onTekst;

  useEffect(() => () => herkenner.current?.stop(), []);

  if (kan === null) return null;
  if (!kan) {
    return (
      <p
        className="text-[0.9rem] text-muted-foreground"
        data-testid={testId ? `${testId}-niet` : undefined}
      >
        {SPRAAK_NIET_BESCHIKBAAR}
      </p>
    );
  }

  function wissel() {
    if (luistert) {
      herkenner.current?.stop();
      setLuistert(false);
      return;
    }
    const Klasse = herkennerKlasse();
    if (!Klasse) return;
    const h = new Klasse();
    h.lang = TAAL;
    h.continuous = true;
    h.interimResults = false;
    h.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r && r.isFinal && r[0]?.transcript) onTekstRef.current(r[0].transcript);
      }
    };
    h.onerror = (e) => {
      setFout(foutUitleg(e.error));
      setLuistert(false);
    };
    h.onend = () => setLuistert(false);
    herkenner.current = h;
    setFout(null);
    try {
      h.start();
      setLuistert(true);
    } catch {
      setFout(foutUitleg(""));
    }
  }

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant={luistert ? "default" : "outline"}
        onClick={wissel}
        aria-pressed={luistert}
        aria-describedby={uitlegId}
        data-testid={testId}
        className="h-auto min-h-12 whitespace-normal px-4 text-base"
      >
        {luistert ? (
          <MicOff className="size-5" aria-hidden />
        ) : (
          <Mic className="size-5" aria-hidden />
        )}
        {luistert ? "Stop met inspreken" : label}
      </Button>
      <p aria-live="polite" className="text-[0.9rem]">
        {fout ? (
          <span className="font-semibold text-destructive">{fout}</span>
        ) : luistert ? (
          <span className="text-muted-foreground">
            Foodlo luistert… Zeg “nieuwe regel” voor een volgende regel.
            {/* A-058 (M5): eerlijk over waar de omzetting gebeurt. */}
            <span className="block" data-testid="spraak-privacy">
              Je browser zet je stem om in tekst (in Chrome via Google). Foodlo bewaart geen geluid.
            </span>
          </span>
        ) : null}
      </p>
    </div>
  );
}

const TOESTEMMING_SLEUTEL = "foodlo-kookstand-spraak-ok";

function heeftToestemming(): boolean {
  try {
    return window.localStorage.getItem(TOESTEMMING_SLEUTEL) === "ja";
  } catch {
    return false;
  }
}

/** Leest een tekst voor (gratis, op het toestel) als de browser dat kan. */
export function leesVoor(tekst: string, klaar?: () => void): boolean {
  try {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance !== "function") return false;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(tekst);
    u.lang = TAAL;
    u.onend = () => klaar?.();
    u.onerror = () => klaar?.();
    synth.speak(u);
    return true;
  } catch {
    return false;
  }
}

export function SpraakBediening({
  onCommando,
  stapTekst,
}: {
  onCommando: (c: KookCommando) => void;
  /** Tekst van de huidige stap: wordt voorgelezen bij "herhaal" en bij een nieuwe stap. */
  stapTekst: string;
}) {
  const kan = useSpraakBeschikbaar();
  const [aan, setAan] = useState(false);
  const [vraag, setVraag] = useState(false);
  const [laatste, setLaatste] = useState("");
  const [fout, setFout] = useState<string | null>(null);
  const herkenner = useRef<Herkenner | null>(null);
  const aanRef = useRef(false);
  const spreekt = useRef(false);
  const onCommandoRef = useRef(onCommando);
  onCommandoRef.current = onCommando;
  const stapRef = useRef(stapTekst);
  stapRef.current = stapTekst;

  function stop() {
    aanRef.current = false;
    setAan(false);
    herkenner.current?.stop();
    herkenner.current = null;
  }

  useEffect(() => () => stop(), []);

  // Nieuwe stap terwijl de stem aan staat: voorlezen (handen vrij).
  useEffect(() => {
    if (!aan || !stapTekst) return;
    spreekt.current = leesVoor(stapTekst, () => {
      spreekt.current = false;
    });
  }, [aan, stapTekst]);

  function start() {
    const Klasse = herkennerKlasse();
    if (!Klasse) return;
    const h = new Klasse();
    h.lang = TAAL;
    h.continuous = true;
    h.interimResults = false;
    h.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r || !r.isFinal) continue;
        const gehoord = r[0]?.transcript ?? "";
        const c = herkenKookCommando(gehoord);
        if (!c || spreekt.current) continue;
        setLaatste(gehoord.trim());
        if (c.soort === "stop") {
          stop();
          continue;
        }
        if (c.soort === "herhaal") {
          spreekt.current = leesVoor(stapRef.current, () => {
            spreekt.current = false;
          });
          continue;
        }
        onCommandoRef.current(c);
      }
    };
    h.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      setFout(foutUitleg(e.error));
      stop();
    };
    // Browsers stoppen na een stilte: zolang de stem aan staat, opnieuw beginnen.
    h.onend = () => {
      if (aanRef.current) {
        try {
          h.start();
        } catch {
          stop();
        }
      }
    };
    herkenner.current = h;
    aanRef.current = true;
    setFout(null);
    try {
      h.start();
      setAan(true);
    } catch {
      setFout(foutUitleg(""));
      aanRef.current = false;
    }
  }

  if (!kan) return null;

  return (
    <div className="mt-6 rounded-2xl bg-secondary p-3" data-testid="kookstand-spraak">
      <Button
        type="button"
        variant={aan ? "default" : "outline"}
        aria-pressed={aan}
        onClick={() => {
          if (aan) return stop();
          if (heeftToestemming()) return start();
          setVraag(true);
        }}
        className="h-auto min-h-14 w-full whitespace-normal px-4 text-lg"
      >
        {aan ? <MicOff className="size-6" aria-hidden /> : <Mic className="size-6" aria-hidden />}
        {aan ? "Stop met luisteren" : "Bedien met je stem"}
      </Button>
      <p aria-live="polite" className="mt-2 text-base">
        {fout ? (
          <span className="font-semibold text-destructive">{fout}</span>
        ) : aan ? (
          <span>
            Zeg “volgende”, “vorige”, “herhaal” of “timer 10 minuten”.
            {laatste ? (
              <span className="block text-muted-foreground">Gehoord: “{laatste}”</span>
            ) : null}
          </span>
        ) : (
          <span className="text-muted-foreground">Handig met vuile handen.</span>
        )}
      </p>
      <Dialog open={vraag} onOpenChange={setVraag}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mag Foodlo luisteren?</DialogTitle>
            <DialogDescription>
              Alleen zolang de kookstand open is en tot je op “Stop met luisteren” tikt. Foodlo
              reageert op: volgende, vorige, herhaal en timer (bv. “timer 10 minuten”).
            </DialogDescription>
          </DialogHeader>
          <p className="text-base text-muted-foreground">
            Foodlo bewaart niets van wat je zegt. Je browser zet je stem om in tekst; in Chrome
            gebeurt dat via de servers van Google. Je browser vraagt zo nog toegang tot je
            microfoon.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setVraag(false)} className="h-14 text-base">
              Niet nu
            </Button>
            <Button
              onClick={() => {
                try {
                  window.localStorage.setItem(TOESTEMMING_SLEUTEL, "ja");
                } catch {
                  // alleen deze keer
                }
                setVraag(false);
                start();
              }}
              className="h-14 text-base"
            >
              Ja, luister mee
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
