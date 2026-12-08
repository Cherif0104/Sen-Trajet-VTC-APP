"use client";

import { useState, useTransition } from "react";
import { Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { emailOfficialDocument } from "@/server/actions/official-documents";

export function OfficialEmailForm({ id, email, issued }: { id: string; email: string; issued: boolean }) {
  const [to, setTo] = useState(email);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const fd = new FormData();
          fd.set("id", id);
          fd.set("to", to);
          const res = await emailOfficialDocument(fd);
          if (res.ok) toast.success(res.message);
          else toast.error(res.message ?? "Envoi impossible.");
        });
      }}
    >
      <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="adresse@exemple.com" aria-label="E-mail du destinataire" className="h-10 bg-white" />
      <Button type="submit" variant="outline" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />} {issued ? "Envoyer par e-mail" : "Émettre et envoyer par e-mail"}
      </Button>
    </form>
  );
}
