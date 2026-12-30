"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, MapPinned, QrCode, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

const KEY = "sentrajet.navette.onboarding";
const EVENT = "navette:onboarding";

const SLIDES = [
  {
    icon: MapPinned,
    title: "Thiès ↔ Dakar, votre place réservée",
    text: "Choisissez le sens, le jour et l'heure. Les places restantes s'affichent avant de réserver.",
  },
  {
    icon: Smartphone,
    title: "Payez par mobile money",
    text: "Vos places sont bloquées le temps de payer. Un agent SEN TRAJET vérifie la réception puis confirme votre réservation.",
  },
  {
    icon: QrCode,
    title: "Montez avec votre billet QR",
    text: "Présentez le QR code au chauffeur. Chaque billet n'est valable qu'une fois, pour son départ.",
  },
];

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function seen() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true;
  }
}

export function replayOnboarding() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

function finish() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function Onboarding() {
  const show = useSyncExternalStore(subscribe, () => !seen(), () => false);
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  if (!show) return null;

  const go = (i: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };
  const last = index === SLIDES.length - 1;

  return (
    <div role="dialog" aria-modal="true" aria-label="Présentation de l'application" className="fixed inset-0 z-[60] flex flex-col bg-ink pt-safe pb-safe text-white">
      <div className="flex justify-end px-5 pt-4">
        <button type="button" onClick={finish} className="rounded-full px-3 py-1.5 text-sm font-medium text-white/70 hover:text-white">
          Passer
        </button>
      </div>
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
        className="scrollbar-none flex flex-1 snap-x snap-mandatory overflow-x-auto"
      >
        {SLIDES.map((s, i) => (
          <section key={s.title} className="flex w-full shrink-0 snap-center flex-col items-center justify-center px-8 text-center" aria-hidden={i !== index}>
            <div className="relative grid size-40 place-items-center">
              <span className="absolute inset-0 rounded-full border border-gold/20" />
              <span className="absolute inset-5 rounded-full border border-gold/30" />
              <span className="grid size-24 place-items-center rounded-full bg-gold text-ink">
                <s.icon className="size-10" strokeWidth={1.75} />
              </span>
            </div>
            <h2 className="mt-10 max-w-xs text-[1.65rem] leading-tight font-bold">{s.title}</h2>
            <p className="mt-3 max-w-xs text-[0.95rem] leading-relaxed text-white/65">{s.text}</p>
          </section>
        ))}
      </div>
      <div className="space-y-6 px-6 pb-6">
        <div className="flex justify-center gap-2" aria-hidden>
          {SLIDES.map((s, i) => (
            <span key={s.title} className={cn("h-1.5 rounded-full transition-all", i === index ? "w-6 bg-gold" : "w-1.5 bg-white/25")} />
          ))}
        </div>
        <button
          type="button"
          onClick={() => (last ? finish() : go(index + 1))}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gold text-base font-semibold text-ink active:scale-[0.99]"
        >
          {last ? "Commencer" : "Suivant"} <ArrowRight className="size-5" />
        </button>
      </div>
    </div>
  );
}
