"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { scanTicket, type ScanState } from "@/server/actions/navette";
import { cn } from "@/lib/utils";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (opts: { formats: string[] }) => Detector;
  }
}

/**
 * Contrôle des billets : scan du QR (caméra, si le navigateur sait lire les QR) ou saisie du code.
 * Le résultat vient toujours du serveur ; rien n'est validé dans le téléphone.
 */
export function TicketScanner({ departureId }: { departureId: string }) {
  const [state, action, pending] = useActionState<ScanState, FormData>(scanTicket, {});
  const formRef = useRef<HTMLFormElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<"off" | "on" | "unsupported" | "denied">("off");
  const lastRef = useRef<{ value: string; at: number }>({ value: "", at: 0 });

  useEffect(() => {
    if (camera !== "on") return;
    let stream: MediaStream | null = null;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const detector = new window.BarcodeDetector!({ formats: ["qr_code"] });
        const loop = async () => {
          if (stop || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes[0]?.rawValue;
            const now = Date.now();
            if (value && (value !== lastRef.current.value || now - lastRef.current.at > 4000)) {
              lastRef.current = { value, at: now };
              if (codeRef.current) codeRef.current.value = value;
              formRef.current?.requestSubmit();
            }
          } catch {}
          setTimeout(loop, 350);
        };
        loop();
      } catch {
        setCamera("denied");
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);

  const toggleCamera = () => {
    if (camera === "on") return setCamera("off");
    if (!window.BarcodeDetector || !navigator.mediaDevices?.getUserMedia) return setCamera("unsupported");
    setCamera("on");
  };

  const outcome = state.outcome;
  const good = outcome?.result === "valide";

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl bg-ink">
        {camera === "on" ? (
          <video ref={videoRef} className="aspect-square w-full object-cover" muted playsInline />
        ) : (
          <div className="grid aspect-[4/3] place-items-center p-6 text-center text-sm text-white/70">
            {camera === "unsupported"
              ? "Ce navigateur ne sait pas lire les QR codes : saisissez le code du billet ci-dessous."
              : camera === "denied"
                ? "Accès à la caméra refusé : autorisez-le dans le navigateur ou saisissez le code."
                : "Ouvrez la caméra pour scanner le QR du voyageur."}
          </div>
        )}
      </div>
      <Button type="button" variant="outline" className="h-12 w-full text-base" onClick={toggleCamera}>
        {camera === "on" ? (
          <>
            <CameraOff className="size-5" /> Fermer la caméra
          </>
        ) : (
          <>
            <Camera className="size-5" /> Scanner un QR
          </>
        )}
      </Button>

      <form ref={formRef} action={action} className="flex gap-2">
        <input type="hidden" name="departureId" value={departureId} />
        <input
          ref={codeRef}
          name="code"
          required
          autoComplete="off"
          autoCapitalize="characters"
          placeholder="Code billet (ex. ABC-234)"
          aria-label="Code du billet"
          className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-white px-3 font-mono text-lg tracking-widest uppercase"
        />
        <Button type="submit" className="h-12 px-5 text-base font-semibold" disabled={pending}>
          {pending ? <Loader2 className="size-5 animate-spin" /> : "Vérifier"}
        </Button>
      </form>

      {(outcome || state.message) && (
        <div
          key={state.at}
          role="status"
          aria-live="assertive"
          className={cn("rounded-2xl p-5 ring-2", good ? "bg-emerald-50 text-emerald-900 ring-emerald-400" : "bg-red-50 text-red-900 ring-red-400")}
        >
          <p className="flex items-center gap-2 text-lg font-bold">
            {good ? <CheckCircle2 className="size-6" /> : <XCircle className="size-6" />}
            {outcome?.label ?? state.message}
          </p>
          {outcome?.passengerName && (
            <p className="mt-2 text-base">
              {outcome.passengerName}
              {outcome.seatNumber ? ` · place ${outcome.seatNumber}` : ""}
            </p>
          )}
          {outcome?.boardStop && (
            <p className="text-sm opacity-80">
              {outcome.boardStop} → {outcome.alightStop}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
