"use client";

import { useState } from "react";
import { ChevronRight, Download, FileText, KeyRound, LogOut, Phone, Sparkles } from "lucide-react";
import { ActionForm, SubmitButton, useFormState } from "@/components/forms";
import { BottomSheet } from "./bottom-sheet";
import { IosInstallSheet, useInstall } from "./install";
import { PinInput } from "./pin-input";
import { replayOnboarding } from "./onboarding";
import { changeMyPin, navetteLogout } from "@/server/actions/navette";

function Row({ icon: Icon, label, hint, onClick, danger }: { icon: typeof KeyRound; label: string; hint?: string; onClick?: () => void; danger?: boolean }) {
  return (
    <button type={onClick ? "button" : "submit"} onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-ivory">
      <span className={danger ? "grid size-9 place-items-center rounded-xl bg-red-50 text-red-700" : "grid size-9 place-items-center rounded-xl bg-ivory text-ink"}>
        <Icon className="size-[1.1rem]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={danger ? "block font-semibold text-red-700" : "block font-semibold"}>{label}</span>
        {hint && <span className="block text-xs text-graphite/55">{hint}</span>}
      </span>
      {!danger && <ChevronRight className="size-4 text-graphite/35" />}
    </button>
  );
}

function ChangePinFields({ pinLength }: { pinLength: number }) {
  const state = useFormState();
  const [done, setDone] = useState(0);
  const [currentLength, setCurrentLength] = useState(pinLength);
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.ok) setDone((n) => n + 1);
  }
  return (
    <>
      {state?.ok && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Code PIN modifié.</p>}
      <PinInput name="currentPin" length={currentLength} label="Code actuel" error={state?.errors?.currentPin} errorKey={state} resetKey={done || undefined} />
      {pinLength !== 4 && (
        <button type="button" onClick={() => setCurrentLength(currentLength === 4 ? pinLength : 4)} className="text-xs font-semibold text-gold-deep underline">
          {currentLength === 4 ? `Mon code actuel a ${pinLength} chiffres` : "Mon code actuel a 4 chiffres"}
        </button>
      )}
      <PinInput name="newPin" length={pinLength} label="Nouveau code" error={state?.errors?.newPin} errorKey={state} resetKey={done || undefined} />
      <PinInput name="confirmPin" length={pinLength} label="Confirmer le nouveau code" error={state?.errors?.confirmPin} errorKey={state} resetKey={done || undefined} />
      <SubmitButton className="h-12 w-full rounded-2xl text-base" pendingLabel="Enregistrement…">
        Changer mon code
      </SubmitButton>
    </>
  );
}

export function AccountMenu({ pinLength, supportPhone, policies }: { pinLength: number; supportPhone: string; policies: string[] }) {
  const [pinOpen, setPinOpen] = useState(false);
  const [policiesOpen, setPoliciesOpen] = useState(false);
  const [iosOpen, setIosOpen] = useState(false);
  const { platform, install } = useInstall();
  const canInstall = platform === "installable" || platform === "ios";

  return (
    <>
      <div className="divide-y divide-black/5 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/5">
        <Row icon={KeyRound} label="Changer mon code PIN" onClick={() => setPinOpen(true)} />
        {canInstall && (
          <Row icon={Download} label="Installer l'application" hint="Sur l'écran d'accueil du téléphone" onClick={() => (platform === "ios" ? setIosOpen(true) : install())} />
        )}
        {platform === "standalone" && <p className="px-4 py-3.5 text-sm text-graphite/60">Vous utilisez l&apos;application installée.</p>}
        <Row icon={FileText} label="Conditions de voyage" hint="Annulation, absence, bagages" onClick={() => setPoliciesOpen(true)} />
        {supportPhone && (
          <a href={`tel:${supportPhone.replace(/\s/g, "")}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-ivory">
            <span className="grid size-9 place-items-center rounded-xl bg-ivory">
              <Phone className="size-[1.1rem]" />
            </span>
            <span className="flex-1">
              <span className="block font-semibold">Assistance</span>
              <span className="block text-xs text-graphite/55">{supportPhone}</span>
            </span>
          </a>
        )}
        <Row icon={Sparkles} label="Revoir la présentation" onClick={replayOnboarding} />
      </div>

      <form action={navetteLogout} className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/5">
        <Row icon={LogOut} label="Se déconnecter" danger />
      </form>

      <BottomSheet title="Changer mon code PIN" open={pinOpen} onOpenChange={setPinOpen}>
        <ActionForm action={changeMyPin} className="space-y-5 pt-2" toastOnSuccess={false}>
          <ChangePinFields pinLength={pinLength} />
        </ActionForm>
      </BottomSheet>
      <BottomSheet title="Conditions de voyage" open={policiesOpen} onOpenChange={setPoliciesOpen}>
        <div className="space-y-3 text-sm text-graphite">
          {policies.filter(Boolean).map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      </BottomSheet>
      <IosInstallSheet open={iosOpen} onOpenChange={setIosOpen} />
    </>
  );
}
