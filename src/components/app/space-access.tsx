"use client";

import { useActionState, useState } from "react";
import { KeyRound, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { FormMessage, SubmitButton, TextField } from "@/components/forms";
import { Badge } from "@/components/app/ui";
import { createSpaceAccess, remindSpaceAccess, resetSpaceAccess } from "@/server/actions/access";
import { initialState, type ActionState } from "@/lib/action-state";
import { waLink } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

type Kind = "client" | "proprietaire" | "chauffeur";

const SPACE: Record<Kind, string> = { client: "votre espace client", proprietaire: "votre espace propriétaire partenaire", chauffeur: "votre espace chauffeur" };

function credentialsText(kind: Kind, name: string, email: string, password: string | null, loginUrl: string) {
  return [
    `Bonjour ${name.split(" ")[0]},`,
    `Voici vos accès à ${SPACE[kind]} SENTRAJET PREMIUM.`,
    `Connexion : ${loginUrl}`,
    `Identifiant : ${email}`,
    password ? `Mot de passe provisoire (valable 14 jours) : ${password}` : null,
    password ? "À la première connexion, vous choisirez votre mot de passe personnel." : "Mot de passe : celui que vous avez choisi. Oublié ? Répondez à ce message.",
    "",
    "L'équipe SENTRAJET PREMIUM",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

function WhatsAppSend({ phone, text, onSent, label = "Envoyer les identifiants par WhatsApp", className }: { phone: string | null; text: string; onSent?: () => void; label?: string; className?: string }) {
  if (!phone) return <p className="text-xs text-muted-foreground">Ajoutez un numéro de téléphone sur la fiche pour envoyer les identifiants par WhatsApp.</p>;
  return (
    <a href={waLink(phone, text)} target="_blank" rel="noopener noreferrer" onClick={onSent} className={cn(buttonVariants({ size: "sm" }), "w-full bg-[#1fa855] text-white hover:bg-[#1a8f48]", className)}>
      <MessageCircle className="size-4" />
      {label}
    </a>
  );
}

/** Bouton d'en-tête de fiche : renvoie en un clic le lien, l'identifiant et, s'il est encore provisoire, le mot de passe. */
export function AccessQuickSend({ kind, id, name, phone, loginUrl, account, knownPassword }: { kind: Kind; id: string; name: string; phone: string | null; loginUrl: string; account: { email: string } | null; knownPassword: string | null }) {
  if (!account || !phone) return null;
  return (
    <WhatsAppSend
      phone={phone}
      label="Envoyer ses accès"
      className="w-auto"
      text={credentialsText(kind, name, account.email, knownPassword, loginUrl)}
      onSent={() => {
        void remindSpaceAccess(kind, id);
        toast.success("WhatsApp ouvert avec ses accès.");
      }}
    />
  );
}

export function SpaceAccess({
  kind,
  id,
  name,
  phone,
  suggestedEmail,
  hasDefaultPassword,
  loginUrl,
  account,
  knownPassword,
}: {
  kind: Kind;
  id: string;
  name: string;
  phone: string | null;
  suggestedEmail: string;
  hasDefaultPassword: boolean;
  loginUrl: string;
  account: { email: string; mustChangePassword: boolean; lastLoginAt: string | null; status: string } | null;
  knownPassword: string | null;
}) {
  const [created, createAction] = useActionState(createSpaceAccess, initialState);
  const [reset, resetAction] = useActionState(resetSpaceAccess, initialState);
  const [showReset, setShowReset] = useState(false);
  const done: ActionState | null = created.ok ? created : reset.ok ? reset : null;

  if (done?.values) {
    return (
      <div className="space-y-3 text-sm">
        <FormMessage state={done} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-mist/60 p-3">
          <dt className="text-muted-foreground">Identifiant</dt>
          <dd className="font-medium break-all">{done.values.email}</dd>
          <dt className="text-muted-foreground">Mot de passe</dt>
          <dd className="font-mono">{done.values.password}</dd>
        </dl>
        <WhatsAppSend phone={phone} text={credentialsText(kind, name, done.values.email, done.values.password, loginUrl)} onSent={() => toast.success("WhatsApp ouvert avec le message prêt à envoyer.")} />
      </div>
    );
  }

  if (account) {
    return (
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <KeyRound className="size-4 text-gold" />
          <span className="font-medium break-all">{account.email}</span>
          {account.status !== "actif" ? (
            <Badge tone="danger">Suspendu</Badge>
          ) : account.mustChangePassword ? (
            <Badge tone="warning">Mot de passe provisoire</Badge>
          ) : (
            <Badge tone="success">Actif</Badge>
          )}
        </div>
        <p className="text-muted-foreground">{account.lastLoginAt ? `Dernière connexion le ${account.lastLoginAt}.` : "Jamais connecté pour l'instant."}</p>
        <WhatsAppSend
          phone={phone}
          text={credentialsText(kind, name, account.email, knownPassword, loginUrl)}
          onSent={() => {
            void remindSpaceAccess(kind, id);
            toast.success("WhatsApp ouvert avec ses accès.");
          }}
        />
        {showReset ? (
          <form action={resetAction} className="space-y-3 border-t border-border pt-3" noValidate>
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="id" value={id} />
            {!reset.ok && <FormMessage state={reset} />}
            <TextField
              name="password"
              label="Nouveau mot de passe provisoire"
              state={reset}
              autoComplete="off"
              placeholder={hasDefaultPassword ? "Laisser vide : mot de passe initial des Paramètres" : "8 caractères minimum"}
            />
            <SubmitButton variant="outline" size="sm" className="w-full" pendingLabel="Réinitialisation…">
              Remettre un mot de passe provisoire
            </SubmitButton>
          </form>
        ) : (
          <button type="button" onClick={() => setShowReset(true)} className="block text-xs text-muted-foreground underline hover:text-foreground">
            Mot de passe oublié ? Remettre un mot de passe provisoire
          </button>
        )}
      </div>
    );
  }

  return (
    <form action={createAction} className="space-y-3 text-sm" noValidate>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <p className="text-muted-foreground">Pas encore d&apos;accès. Il est créé automatiquement dès que le mot de passe initial est défini dans Paramètres, ou ici tout de suite. L&apos;identifiant sert uniquement à se connecter ; le mot de passe devra être changé à la première connexion.</p>
      {!created.ok && <FormMessage state={created} />}
      <TextField name="email" label="Identifiant" defaultValue={suggestedEmail} state={created} autoComplete="off" />
      <TextField
        name="password"
        label="Mot de passe provisoire"
        state={created}
        autoComplete="off"
        placeholder={hasDefaultPassword ? "Laisser vide : mot de passe initial des Paramètres" : "8 caractères minimum"}
      />
      <SubmitButton className="w-full" pendingLabel="Création…">
        Créer l&apos;accès
      </SubmitButton>
    </form>
  );
}
