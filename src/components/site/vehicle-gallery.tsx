"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Expand, Maximize2, Minimize2, Play, X, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";

export type GalleryItem =
  | { type: "image"; url: string; alt: string | null; caption: string | null; view: string | null; side: string | null; illustration: boolean }
  | { type: "video"; kind: "iframe" | "video"; src: string; title: string | null };

const SIDES = [
  { value: "exterieur", label: "Extérieur" },
  { value: "interieur", label: "Intérieur" },
  { value: "detail", label: "Détails" },
  { value: "video", label: "Vidéos" },
] as const;

const sideOf = (it: GalleryItem) => (it.type === "video" ? "video" : (it.side ?? "exterieur"));
const unopt = (url: string) => url.startsWith("/api/");

/** Swipe horizontal (doigt ou souris) : appelle onSwipe(-1 | 1). */
function useSwipe(onSwipe: (dir: number) => void, enabled = true) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (enabled) start.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s || !enabled) return;
      const dx = e.clientX - s.x;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - s.y)) onSwipe(dx < 0 ? 1 : -1);
    },
  };
}

function Badge({ illustration }: { illustration: boolean }) {
  return (
    <span className={cn("rounded-full px-2.5 py-1 text-[0.68rem] font-semibold backdrop-blur", illustration ? "bg-white/90 text-graphite" : "bg-emerald-600/90 text-white")}>
      {illustration ? "Photo d'illustration" : "Photo réelle du véhicule"}
    </span>
  );
}

function VideoFrame({ item, className }: { item: Extract<GalleryItem, { type: "video" }>; className?: string }) {
  return item.kind === "iframe" ? (
    <iframe
      src={item.src}
      title={item.title ?? "Vidéo du véhicule"}
      className={cn("size-full", className)}
      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      allowFullScreen
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  ) : (
    <video src={item.src} controls playsInline preload="metadata" className={cn("size-full bg-black object-contain", className)} />
  );
}

function Lightbox({ items, index, setIndex, title, onClose }: { items: GalleryItem[]; index: number; setIndex: (i: number) => void; title: string; onClose: () => void }) {
  const [zoom, setZoom] = useState(false);
  const [origin, setOrigin] = useState("50% 50%");
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const item = items[index];
  const go = useCallback(
    (d: number) => {
      setZoom(false);
      setIndex((index + d + items.length) % items.length);
    },
    [index, items.length, setIndex],
  );
  const swipe = useSwipe(go, !zoom);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("fullscreenchange", onFs);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      prev?.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if ((e.key === "+" || e.key === "=" || e.key === "-") && item.type === "image") setZoom(e.key !== "-");
      else if (e.key === "Tab" && root.current) {
        const f = root.current.querySelectorAll<HTMLElement>("button, iframe, video, [tabindex]:not([tabindex='-1'])");
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose, item.type]);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.().catch(() => {});
  };

  return createPortal(
    <div ref={root} role="dialog" aria-modal="true" aria-label={`Galerie : ${title}`} className="fixed inset-0 z-[100] flex flex-col bg-black/95 text-white">
      <div className="flex items-center justify-between gap-3 p-3 md:p-4">
        <p className="min-w-0 truncate text-sm">
          <span className="text-white/60">
            {index + 1} / {items.length}
          </span>{" "}
          · {item.type === "image" ? (item.caption ?? title) : (item.title ?? "Vidéo")}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          {item.type === "image" && (
            <button type="button" onClick={() => setZoom((z) => !z)} className="rounded-full p-2.5 hover:bg-white/10" aria-label={zoom ? "Dézoomer" : "Zoomer"}>
              {zoom ? <ZoomOut className="size-5" /> : <ZoomIn className="size-5" />}
            </button>
          )}
          <button type="button" onClick={toggleFull} className="hidden rounded-full p-2.5 hover:bg-white/10 sm:inline-flex" aria-label={full ? "Quitter le plein écran" : "Plein écran"}>
            {full ? <Minimize2 className="size-5" /> : <Maximize2 className="size-5" />}
          </button>
          <button ref={closeBtn} type="button" onClick={onClose} className="rounded-full p-2.5 hover:bg-white/10" aria-label="Fermer la galerie">
            <X className="size-5" />
          </button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 touch-pan-y select-none" {...swipe}>
        {item.type === "image" ? (
          <div
            className={cn("relative size-full overflow-hidden", zoom ? "cursor-zoom-out" : "cursor-zoom-in")}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
              setZoom((z) => !z);
            }}
            onPointerMove={(e) => {
              if (!zoom || e.pointerType !== "mouse") return;
              const r = e.currentTarget.getBoundingClientRect();
              setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
            }}
          >
            <Image
              key={item.url}
              src={item.url}
              alt={item.alt ?? item.caption ?? title}
              fill
              sizes="100vw"
              quality={90}
              unoptimized={unopt(item.url)}
              className="object-contain transition-transform duration-300"
              style={{ transform: zoom ? "scale(2.2)" : undefined, transformOrigin: origin }}
              draggable={false}
            />
          </div>
        ) : (
          <div className="mx-auto flex size-full max-w-6xl items-center px-2 md:px-16">
            <div className="aspect-video w-full overflow-hidden rounded-xl">
              <VideoFrame item={item} />
            </div>
          </div>
        )}
        {items.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Précédent" className="absolute top-1/2 left-2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 md:left-4">
              <ChevronLeft className="size-6" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Suivant" className="absolute top-1/2 right-2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 md:right-4">
              <ChevronRight className="size-6" />
            </button>
          </>
        )}
        {item.type === "image" && (
          <div className="pointer-events-none absolute bottom-3 left-3">
            <Badge illustration={item.illustration} />
          </div>
        )}
      </div>
      {items.length > 1 && (
        <div className="flex justify-center gap-2 overflow-x-auto p-3">
          {items.map((it, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setZoom(false);
                setIndex(i);
              }}
              aria-label={`Afficher l'élément ${i + 1}`}
              aria-current={i === index}
              className={cn("relative aspect-[4/3] w-16 shrink-0 overflow-hidden rounded-md opacity-60 ring-2 ring-transparent transition md:w-20", i === index && "opacity-100 ring-gold")}
            >
              {it.type === "image" ? (
                <Image src={it.url} alt="" fill sizes="80px" className="object-cover" unoptimized={unopt(it.url)} />
              ) : (
                <span className="flex size-full items-center justify-center bg-white/10">
                  <Play className="size-5" />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}

export function VehicleGallery({ items, title }: { items: GalleryItem[]; title: string }) {
  const [i, setI] = useState(0);
  const [side, setSide] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const go = (d: number) => setI((x) => (x + d + items.length) % items.length);
  const swipe = useSwipe(go, items.length > 1);

  if (items.length === 0) {
    return <div className="flex aspect-[4/3] items-center justify-center rounded-2xl bg-ink font-display text-3xl text-gold-light/60">{title}</div>;
  }
  const item = items[i];
  const sides = SIDES.filter((s) => items.some((it) => sideOf(it) === s.value));
  const thumbs = items.map((it, idx) => ({ it, idx })).filter(({ it }) => !side || sideOf(it) === side);

  return (
    <div className="min-w-0 space-y-3">
      <div
        className="group relative aspect-[4/3] touch-pan-y overflow-hidden rounded-2xl bg-ink outline-none focus-visible:ring-4 focus-visible:ring-gold/50"
        tabIndex={0}
        role="region"
        aria-roledescription="carrousel"
        aria-label={`Photos de ${title}`}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(1);
          else if (e.key === "ArrowLeft") go(-1);
          else if (e.key === "Enter") setOpen(true);
        }}
        {...swipe}
      >
        {item.type === "image" ? (
          <button type="button" onClick={() => setOpen(true)} className="absolute inset-0 cursor-zoom-in" aria-label="Agrandir la photo">
            <Image
              key={item.url}
              src={item.url}
              alt={item.alt ?? item.caption ?? title}
              fill
              preload={i === 0}
              fetchPriority={i === 0 ? "high" : "auto"}
              sizes="(min-width: 1024px) 60vw, 100vw"
              unoptimized={unopt(item.url)}
              className="animate-in object-cover duration-500 fade-in"
              draggable={false}
            />
          </button>
        ) : (
          <VideoFrame item={item} />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          {item.type === "image" ? <Badge illustration={item.illustration} /> : <span />}
          {item.type === "image" && (
            <span className="pointer-events-auto">
              <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-full bg-ink/70 px-3 py-1.5 text-xs font-medium text-white backdrop-blur hover:bg-ink">
                <Expand className="size-3.5" /> Plein écran
              </button>
            </span>
          )}
        </div>
        {items.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Image précédente" className="absolute top-1/2 left-3 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-ink/70 text-white backdrop-blur hover:bg-ink">
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Image suivante" className="absolute top-1/2 right-3 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-ink/70 text-white backdrop-blur hover:bg-ink">
              <ChevronRight className="size-5" />
            </button>
          </>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/60 to-transparent p-3 pt-10 text-white">
          <p className="min-w-0 truncate text-sm">{item.type === "image" ? (item.caption ?? "") : (item.title ?? "Vidéo de présentation")}</p>
          <span className="shrink-0 rounded-full bg-ink/70 px-3 py-1 text-xs">
            {i + 1} / {items.length}
          </span>
        </div>
      </div>
      {sides.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer la galerie">
          {[{ value: null as string | null, label: "Tout" }, ...sides].map((s) => (
            <button
              key={s.label}
              type="button"
              aria-pressed={side === s.value}
              onClick={() => {
                setSide(s.value);
                const first = items.findIndex((it) => !s.value || sideOf(it) === s.value);
                if (first >= 0) setI(first);
              }}
              className={cn("rounded-full px-3 py-1.5 text-xs font-medium ring-1", side === s.value ? "bg-ink text-gold-light ring-ink" : "bg-white text-graphite ring-border hover:ring-ink")}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      {thumbs.length > 1 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {thumbs.map(({ it, idx }) => (
            <button
              key={idx}
              type="button"
              onClick={() => setI(idx)}
              aria-label={it.type === "image" ? `Afficher ${it.caption ?? `la photo ${idx + 1}`}` : `Lire la vidéo ${it.title ?? ""}`}
              aria-current={idx === i}
              className={cn("relative aspect-[4/3] w-20 shrink-0 overflow-hidden rounded-lg ring-2 ring-transparent md:w-24", idx === i && "ring-gold")}
            >
              {it.type === "image" ? (
                <Image src={it.url} alt="" fill sizes="96px" className="object-cover" unoptimized={unopt(it.url)} />
              ) : (
                <span className="flex size-full items-center justify-center bg-ink text-gold-light">
                  <Play className="size-5" />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {open && <Lightbox items={items} index={i} setIndex={setI} title={title} onClose={() => setOpen(false)} />}
    </div>
  );
}
