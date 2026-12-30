"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { BottomSheet } from "./bottom-sheet";
import { cn } from "@/lib/utils";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// L'événement `beforeinstallprompt` n'est émis qu'une fois par chargement : on le garde au niveau du module.
let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let listening = false;

// L'événement émis avant l'hydratation est capté par EARLY_INSTALL_CAPTURE (src/lib/navette-install.ts).
function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  const early = (window as Window & { __navetteInstall?: InstallPromptEvent }).__navetteInstall;
  if (early) deferred = early;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
}

type Platform = "standalone" | "installable" | "ios" | "unsupported" | "installed";

function snapshot(): Platform {
  if (installed) return "installed";
  if (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone) return "standalone";
  if (deferred) return "installable";
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "unsupported";
}

function subscribe(l: () => void) {
  listen();
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useInstall() {
  const platform = useSyncExternalStore<Platform | null>(subscribe, snapshot, () => null);
  async function install() {
    if (!deferred) return false;
    const ev = deferred;
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    deferred = null;
    if (outcome === "accepted") installed = true;
    emit();
    return outcome === "accepted";
  }
  return { platform, install };
}

/** Enregistre le service worker de la navette (portée /navette) et commence à écouter l'invitation d'installation. */
export function NavetteServiceWorker() {
  useEffect(() => {
    listen();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/navette/sw.js", { scope: "/navette" }).catch(() => {});
  }, []);
  return null;
}

export function IosInstallSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <BottomSheet title="Installer sur iPhone" description="Avec Safari, en trois gestes :" open={open} onOpenChange={onOpenChange}>
      <ol className="space-y-3 text-sm">
        <li className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ivory">
            <Share className="size-4" />
          </span>
          <span>
            Touchez <strong>Partager</strong> en bas de l&apos;écran.
          </span>
        </li>
        <li className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ivory">
            <SquarePlus className="size-4" />
          </span>
          <span>
            Choisissez <strong>Sur l&apos;écran d&apos;accueil</strong>.
          </span>
        </li>
        <li className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ivory text-xs font-bold">OK</span>
          <span>
            Touchez <strong>Ajouter</strong> : l&apos;icône SEN TRAJET Navette apparaît.
          </span>
        </li>
      </ol>
    </BottomSheet>
  );
}

/** Carte « Installer l'application » : n'apparaît que si l'installation est réellement possible. */
export function InstallCard({ className, dismissible = true }: { className?: string; dismissible?: boolean }) {
  const { platform, install } = useInstall();
  const [iosOpen, setIosOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  if (hidden || !platform || platform === "standalone" || platform === "unsupported") return null;
  if (platform === "installed")
    return <p className={cn("rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-black/5", className)}>Application installée : retrouvez-la sur votre écran d&apos;accueil.</p>;
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl bg-white p-3 pr-2 ring-1 ring-black/5", className)}>
      <Image src="/navette/icons/icon-192.png" alt="" width={44} height={44} className="size-11 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Installer l&apos;application</p>
        <p className="text-xs text-graphite/60">Accès direct depuis l&apos;écran d&apos;accueil.</p>
      </div>
      <button
        type="button"
        onClick={() => (platform === "ios" ? setIosOpen(true) : install())}
        className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-xs font-semibold text-white"
      >
        <Download className="size-3.5" /> Installer
      </button>
      {dismissible && (
        <button type="button" onClick={() => setHidden(true)} className="grid size-8 place-items-center rounded-full text-graphite/50" aria-label="Masquer">
          <X className="size-4" />
        </button>
      )}
      <IosInstallSheet open={iosOpen} onOpenChange={setIosOpen} />
    </div>
  );
}
