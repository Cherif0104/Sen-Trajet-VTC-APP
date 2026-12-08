"use client";

import { toast } from "sonner";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { logWhatsApp, type WaKind } from "@/server/actions/whatsapp";
import { waLink, waNumber, type WaTemplate } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";

/**
 * Message WhatsApp prêt à envoyer au client : modèle au choix, numéro et texte modifiables.
 * Le lien wa.me ouvre l'application sur le téléphone, WhatsApp Web sur ordinateur.
 */
export function WhatsAppComposer({
  kind,
  id,
  phone,
  templates,
  initial,
  label = "WhatsApp",
  variant = "outline",
  className,
  recipient = "du client",
  size,
}: {
  kind: WaKind;
  recipient?: string;
  size?: "sm" | "default";
  id: string;
  phone: string | null;
  templates: WaTemplate[];
  initial?: string;
  label?: string;
  variant?: "outline" | "default";
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tpl, setTpl] = useState(initial && templates.some((t) => t.id === initial) ? initial : templates[0]?.id);
  const [number, setNumber] = useState(phone ?? "");
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(templates.map((t) => [t.id, t.text])));
  const [, start] = useTransition();
  const text = texts[tpl ?? ""] ?? "";
  const valid = waNumber(number).length >= 11;

  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => setOpen(true)} className={cn("gap-1.5", className)}>
        <MessageCircle className="size-4 text-emerald-600" /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Envoyer par WhatsApp</DialogTitle>
            <DialogDescription>Le message s&apos;ouvre dans WhatsApp, prêt à partir : vérifiez-le puis appuyez sur Envoyer.</DialogDescription>
          </DialogHeader>
          {templates.length > 1 && (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Type de message">
              {templates.map((t) => (
                <Button key={t.id} type="button" size="sm" variant={t.id === tpl ? "default" : "outline"} role="radio" aria-checked={t.id === tpl} onClick={() => setTpl(t.id)}>
                  {t.label}
                </Button>
              ))}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`wa-${id}`}>Numéro WhatsApp {recipient}</Label>
            <Input id={`wa-${id}`} type="tel" inputMode="tel" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="77 000 00 00" className="h-10 bg-white text-base md:text-sm" />
            {!valid && <p className="text-xs text-muted-foreground">Sans numéro valide, WhatsApp vous laissera choisir le contact.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`wa-text-${id}`}>Message</Label>
            <Textarea id={`wa-text-${id}`} value={text} onChange={(e) => setTexts((m) => ({ ...m, [tpl ?? ""]: e.target.value }))} rows={9} className="bg-white text-sm" />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline">Annuler</Button>} />
            <a
              href={waLink(valid ? number : null, text)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                setOpen(false);
                start(async () => {
                  const res = await logWhatsApp(kind, id, tpl ?? "");
                  if (res.message) toast.success(res.message);
                  router.refresh();
                });
              }}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="size-4" /> Ouvrir WhatsApp
            </a>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
