"use client";

import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { waLink } from "@/lib/whatsapp";

export function ShareLinkActions({ url, message }: { url: string; message: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          toast.success("Lien copié.");
        }}
      >
        {copied ? <Check /> : <Copy />} Copier le lien
      </Button>
      <a
        href={waLink(null, `${message}\n${url}`)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
      >
        <MessageCircle className="size-3.5" /> WhatsApp
      </a>
    </div>
  );
}
