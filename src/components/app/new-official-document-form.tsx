"use client";

import { useState } from "react";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { createOfficialDocument } from "@/server/actions/official-documents";
import { OFFICIAL_KINDS, OFFICIAL_KIND_KEYS, type OfficialKind } from "@/lib/official-documents";

type Opt = { value: string; label: string };

const HINTS: Record<OfficialKind, string> = {
  proposition_partenariat: "Reprend toutes les rubriques du modèle de proposition Toyota Hilux : forfait progressif, charges prises en charge, modalités, phase expérimentale, véhicule supplémentaire, responsabilités et exclusions, durée et conditions, conclusion, signatures pour accord de principe.",
  proposition_contrat: "Projet de contrat d'exploitation : véhicules, rémunération progressive, période d'essai, responsabilités, limites et exclusions, durée, préavis, restitution, litiges. Les informations inconnues sont marquées [à préciser].",
  demande_agrement: "Demande de référencement comme prestataire de mobilité auprès d'une entreprise : présentation, services proposés (transport du personnel, transferts, 4x4 de terrain, groupes, protocole…), engagements.",
  demande_cotation: "Demande d'offre à un fournisseur : détail du besoin, éléments attendus (HT, TVA, TTC, délais, validité, paiement), date limite.",
  courrier: "Courrier libre sur papier à en-tête : objet, formule d'appel, texte et signature.",
};

const CIVILITIES = ["Monsieur", "Madame", "Madame, Monsieur"].map((v) => ({ value: v, label: v }));

export function NewOfficialDocumentForm({ suppliers, owners, defaults }: { suppliers: Opt[]; owners: Opt[]; defaults: { kind: OfficialKind; source: string; customer?: Opt } }) {
  const [kind, setKind] = useState<OfficialKind>(defaults.kind);
  const [source, setSource] = useState(defaults.source);
  const sources: Opt[] = [
    { value: "", label: "Saisir le destinataire" },
    ...(defaults.customer ? [{ value: `client:${defaults.customer.value}`, label: `Client — ${defaults.customer.label}` }] : []),
    ...suppliers.map((s) => ({ value: `fournisseur:${s.value}`, label: `Fournisseur — ${s.label}` })),
    ...owners.map((o) => ({ value: `proprietaire:${o.value}`, label: `Propriétaire — ${o.label}` })),
  ];
  const isProposal = kind === "proposition_partenariat" || kind === "proposition_contrat";
  return (
    <ActionForm action={createOfficialDocument} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="kind" label="Type de document" options={OFFICIAL_KIND_KEYS.map((k) => ({ value: k, label: OFFICIAL_KINDS[k].label }))} value={kind} onChange={(e) => setKind(e.target.value as OfficialKind)} hint={HINTS[kind]} />
        <SelectField name="source" label="Destinataire" options={sources} value={source} onChange={(e) => setSource(e.target.value)} hint="Les coordonnées de la fiche sont reprises et restent modifiables dans le document." />
        <SelectField name="civility" label="Formule d'appel" options={CIVILITIES} defaultValue="Monsieur" />
      </div>
      {!source && (
        <div className="grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-2">
          <TextField name="recipientName" label="Interlocuteur" required placeholder="Ex. Momodou Fall" />
          <TextField name="recipientCompany" label="Société" placeholder="Ex. TRANSPORT NDONGO FALL (TNDF)" />
          <TextField name="recipientAddress" label="Adresse" className="sm:col-span-2" />
          <TextField name="recipientRccm" label="RCCM" />
          <TextField name="recipientNinea" label="NINEA" />
          <TextField name="recipientPhone" label="Téléphone (WhatsApp)" />
          <TextField name="recipientEmail" label="E-mail" type="email" />
        </div>
      )}
      {(isProposal || kind === "demande_cotation") && (
        <div className="grid gap-4 sm:grid-cols-2">
          {isProposal && <TextField name="vehicles" label="Véhicule(s) concerné(s)" placeholder="Ex. deux Toyota Hilux 2025 double cabine, boîte manuelle à six vitesses" className="sm:col-span-2" />}
          <TextField name="zone" label="Zone d'exploitation ou lieu" placeholder="Ex. Kédougou et ses environs" />
          {isProposal && <TextField name="history" label="Collaboration antérieure (facultatif)" placeholder="Ex. Dans la continuité de notre collaboration relative au Toyota Hiace," />}
        </div>
      )}
      <div className="flex justify-end">
        <SubmitButton>Créer le brouillon</SubmitButton>
      </div>
    </ActionForm>
  );
}
