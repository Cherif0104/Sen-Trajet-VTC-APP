"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Download, Eye, FileText, Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const downloadUrl = (src: string) =>
  `${src}${src.includes("?") ? "&" : "?"}download=1`;

type Size = "default" | "sm";

/**
 * « Voir » ouvre le document dans la plateforme (rendu PDF.js, y compris sur Android où le navigateur
 * renvoie sinon vers Google Drive) ; « Télécharger » enregistre le fichier sur l'appareil.
 */
export function FileActions({
  src,
  title,
  size = "default",
  viewLabel = "Voir",
  className,
}: {
  src: string;
  title: string;
  size?: Size;
  viewLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-2", className)}>
      <Button
        type="button"
        variant="outline"
        size={size}
        onClick={() => setOpen(true)}
      >
        <Eye className="size-4" /> {viewLabel}
      </Button>
      <DownloadLink src={src} size={size} />
      <FileViewer src={src} title={title} open={open} onOpenChange={setOpen} />
    </span>
  );
}

export function DownloadLink({
  src,
  size = "default",
  label = "Télécharger",
  variant = "outline",
}: {
  src: string;
  size?: Size;
  label?: string;
  variant?: "outline" | "default";
}) {
  return (
    <a
      href={downloadUrl(src)}
      download
      className={buttonVariants({ variant, size })}
    >
      <Download className="size-4" /> {label}
    </a>
  );
}

/** Lien texte d'une pièce jointe (liste de documents) : ouvre l'aperçu dans la plateforme. */
export function FileLink({
  src,
  title,
  children,
  className,
}: {
  src: string;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("min-w-0 cursor-pointer text-left", className)}
      >
        {children}
      </button>
      <FileViewer src={src} title={title} open={open} onOpenChange={setOpen} />
    </>
  );
}

type Loaded =
  | { kind: "pdf"; data: ArrayBuffer }
  | { kind: "image"; url: string }
  | { kind: "other" };

export function FileViewer({
  src,
  title,
  open,
  onOpenChange,
}: {
  src: string;
  title: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92dvh] max-h-[92dvh] w-full max-w-[calc(100%-1rem)] flex-col gap-3 p-3 sm:max-w-4xl sm:p-4">
        <DialogHeader className="pr-10">
          <DialogTitle className="truncate">{title}</DialogTitle>
          <DialogDescription className="sr-only">
            Aperçu du document
          </DialogDescription>
        </DialogHeader>
        {open && <ViewerBody src={src} title={title} />}
        <div className="flex justify-end gap-2">
          <DownloadLink src={src} variant="default" />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ViewerBody({ src, title }: { src: string; title: string }) {
  const [state, setState] = useState<{
    loading: boolean;
    error?: string;
    doc?: Loaded;
  }>({ loading: true });
  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    fetch(src, { credentials: "same-origin" })
      .then(async (r) => {
        if (!r.ok)
          throw new Error(
            r.status === 401 || r.status === 403
              ? "Accès refusé : reconnectez-vous."
              : "Document introuvable.",
          );
        const type = r.headers.get("content-type") ?? "";
        if (type.includes("pdf"))
          return { kind: "pdf", data: await r.arrayBuffer() } as Loaded;
        if (type.startsWith("image/")) {
          objectUrl = URL.createObjectURL(await r.blob());
          return { kind: "image", url: objectUrl } as Loaded;
        }
        return { kind: "other" } as Loaded;
      })
      .then((doc) => !cancelled && setState({ loading: false, doc }))
      .catch(
        (e: Error) =>
          !cancelled &&
          setState({
            loading: false,
            error: e.message || "Chargement impossible.",
          }),
      );
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  return (
    <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-mist">
      {state.loading ? (
        <div className="flex h-full items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" /> Chargement du document…
        </div>
      ) : state.error ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-destructive">
          <AlertCircle className="size-6" /> {state.error}
        </div>
      ) : state.doc?.kind === "pdf" ? (
        <PdfPages data={state.doc.data} />
      ) : state.doc?.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={state.doc.url}
          alt={title}
          className="mx-auto h-auto max-w-full"
        />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
          <FileText className="size-6" /> Pas d&apos;aperçu pour ce type de
          fichier : téléchargez-le pour l&apos;ouvrir.
        </div>
      )}
    </div>
  );
}

function PdfPages({ data }: { data: ArrayBuffer }) {
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | null = null;
    (async () => {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      const task = pdfjs.getDocument({ data: data.slice(0) });
      destroy = () => void task.destroy();
      const pdf = await task.promise;
      const el = box.current;
      if (!el || cancelled) return;
      el.replaceChildren();
      const width = Math.max(280, el.clientWidth - 16);
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      for (let n = 1; n <= pdf.numPages && !cancelled; n++) {
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: (width / base.width) * ratio,
        });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / ratio)}px`;
        canvas.className = "mx-auto mb-2 block bg-white shadow-sm";
        canvas.setAttribute("aria-label", `Page ${n}`);
        el.appendChild(canvas);
        await page.render({ canvasContext: canvas.getContext("2d")!, viewport })
          .promise;
      }
    })().catch(
      () =>
        !cancelled &&
        setError(
          "Aperçu impossible sur cet appareil : téléchargez le document.",
        ),
    );
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [data]);
  if (error)
    return (
      <p className="p-6 text-center text-sm text-muted-foreground">{error}</p>
    );
  return <div ref={box} className="p-2" />;
}
