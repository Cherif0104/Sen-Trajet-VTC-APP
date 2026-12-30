"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { ActionForm, useFormState } from "@/components/forms";
import { PinInput } from "./pin-input";
import { navetteLogin, navetteRegister } from "@/server/actions/navette";
import { normalizeSenegalPhone } from "@/lib/navette";
import { cn } from "@/lib/utils";

function PhoneField({ defaultValue, error, autoFocus }: { defaultValue?: string; error?: string; autoFocus?: boolean }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor="nav-phone" className="text-sm font-semibold">
        Numéro de téléphone
      </label>
      <div className={cn("flex h-14 items-center rounded-2xl bg-white ring-1 ring-black/10 focus-within:ring-2 focus-within:ring-gold", error && "ring-2 ring-red-500")}>
        <span className="flex h-full items-center border-r border-black/10 px-4 text-base font-semibold text-graphite/70">+221</span>
        <input
          id="nav-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="77 123 45 67"
          defaultValue={defaultValue}
          autoFocus={autoFocus}
          aria-invalid={!!error || undefined}
          className="h-full min-w-0 flex-1 rounded-r-2xl bg-transparent px-4 text-lg font-semibold tracking-wide outline-none placeholder:font-normal placeholder:text-graphite/30"
        />
      </div>
      {error && <p className="text-xs font-medium text-red-700">{error}</p>}
    </div>
  );
}

function BottomAction({ children, pendingLabel, type = "submit", onClick, disabled }: { children: React.ReactNode; pendingLabel: string; type?: "submit" | "button"; onClick?: () => void; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-ivory via-ivory to-ivory/0 pt-6 pb-safe">
      <div className="mx-auto max-w-lg px-4 pb-3">
        <button
          type={type}
          onClick={onClick}
          disabled={pending || disabled}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-base font-semibold text-white transition active:scale-[0.99] disabled:opacity-60"
        >
          {pending && <Loader2 className="size-5 animate-spin" />}
          {pending ? pendingLabel : children}
        </button>
      </div>
    </div>
  );
}

function LoginFields({ pinLength }: { pinLength: number }) {
  const state = useFormState();
  const [length, setLength] = useState(pinLength);
  const submitRef = useRef<HTMLButtonElement>(null);
  const [autoSubmit, setAutoSubmit] = useState(0);
  const failed = state && state.ok === false;
  // Après le rendu, le champ caché contient le code complet : on peut envoyer.
  useEffect(() => {
    if (autoSubmit) submitRef.current?.form?.requestSubmit();
  }, [autoSubmit]);
  return (
    <>
      <PhoneField defaultValue={state?.values?.phone} error={state?.errors?.phone} autoFocus />
      <PinInput
        name="password"
        length={length}
        label="Code PIN"
        error={failed && !state?.errors?.phone ? "Vérifiez votre code et réessayez." : undefined}
        errorKey={state}
        onComplete={() => {
          const phone = (document.getElementById("nav-phone") as HTMLInputElement | null)?.value ?? "";
          if (normalizeSenegalPhone(phone)) setAutoSubmit((n) => n + 1);
        }}
      />
      {pinLength !== 4 && (
        <button type="button" onClick={() => setLength(length === 4 ? pinLength : 4)} className="text-xs font-semibold text-gold-deep underline">
          {length === 4 ? `Mon code a ${pinLength} chiffres` : "Mon code a 4 chiffres"}
        </button>
      )}
      <button ref={submitRef} type="submit" hidden tabIndex={-1} aria-hidden />
      <BottomAction pendingLabel="Connexion…">Se connecter</BottomAction>
    </>
  );
}

export function LoginForm({ next, pinLength }: { next: string; pinLength: number }) {
  return (
    <ActionForm action={navetteLogin} className="space-y-6" toastOnSuccess={false}>
      <input type="hidden" name="next" value={next} />
      <LoginFields pinLength={pinLength} />
    </ActionForm>
  );
}

const STEP_OF_FIELD: Record<string, number> = { phone: 0, firstName: 0, lastName: 0, password: 1, confirm: 2, consent: 2 };

function SignupSteps({ pinLength }: { pinLength: number }) {
  const state = useFormState();
  const [step, setStep] = useState(0);
  const [pin, setPin] = useState("");
  const [localError, setLocalError] = useState<{ field: string; message: string; at: number } | null>(null);
  const [confirmReset, setConfirmReset] = useState(0);
  const [pinReset, setPinReset] = useState(0);

  function choosePin() {
    setStep(1);
    setPin("");
    setPinReset((n) => n + 1);
  }

  // Une erreur du serveur ramène à l'étape du champ concerné.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    const field = Object.keys(state?.errors ?? {})[0];
    if (state?.ok === false) {
      setStep(field && field in STEP_OF_FIELD ? STEP_OF_FIELD[field] : 2);
      if (field === "password") setPin("");
    }
  }

  const err = (f: string) => (localError?.field === f ? localError.message : state?.errors?.[f]);

  function continueFromIdentity() {
    const phone = (document.getElementById("nav-phone") as HTMLInputElement).value;
    const first = (document.getElementById("nav-first") as HTMLInputElement).value.trim();
    const last = (document.getElementById("nav-last") as HTMLInputElement).value.trim();
    if (!normalizeSenegalPhone(phone)) return setLocalError({ field: "phone", message: "Numéro sénégalais invalide (ex. 77 123 45 67).", at: Date.now() });
    if (first.length < 2) return setLocalError({ field: "firstName", message: "Indiquez votre prénom.", at: Date.now() });
    if (last.length < 2) return setLocalError({ field: "lastName", message: "Indiquez votre nom.", at: Date.now() });
    setLocalError(null);
    choosePin();
  }

  const titles = [
    { title: "Créer mon compte", text: "Votre numéro suffit. Pas d'e-mail ni de mot de passe." },
    { title: "Choisissez votre code", text: `${pinLength} chiffres, à garder pour vous. Évitez 1234 ou votre année de naissance.` },
    { title: "Confirmez votre code", text: "Saisissez-le une seconde fois." },
  ];

  return (
    <>
      <div className="flex gap-1.5" aria-hidden>
        {titles.map((t, i) => (
          <span key={t.title} className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-gold" : "bg-black/10")} />
        ))}
      </div>
      <div>
        <h1 className="text-[1.7rem] leading-tight font-bold">{titles[step].title}</h1>
        <p className="mt-1 text-sm text-graphite/60">{titles[step].text}</p>
      </div>

      <div
        className={cn("space-y-4", step !== 0 && "hidden")}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            continueFromIdentity();
          }
        }}
      >
        <PhoneField defaultValue={state?.values?.phone} error={err("phone")} autoFocus />
        <div className="grid grid-cols-2 gap-3">
          {[
            { id: "nav-first", name: "firstName", label: "Prénom", ac: "given-name" },
            { id: "nav-last", name: "lastName", label: "Nom", ac: "family-name" },
          ].map((f) => (
            <div key={f.name} className="grid gap-1.5">
              <label htmlFor={f.id} className="text-sm font-semibold">
                {f.label}
              </label>
              <input
                id={f.id}
                name={f.name}
                autoComplete={f.ac}
                defaultValue={state?.values?.[f.name]}
                aria-invalid={!!err(f.name) || undefined}
                className={cn("h-14 rounded-2xl bg-white px-4 text-base font-semibold ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-gold", err(f.name) && "ring-2 ring-red-500")}
              />
              {err(f.name) && <p className="text-xs font-medium text-red-700">{err(f.name)}</p>}
            </div>
          ))}
        </div>
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-xs text-amber-900 ring-1 ring-amber-200">
          La vérification du numéro par SMS n&apos;est pas encore branchée : aucun code ne vous sera envoyé. Votre compte est créé avec un numéro « non vérifié ».
        </p>
      </div>

      <div className={cn(step !== 1 && "hidden")}>
        <PinInput
          name="password"
          length={pinLength}
          label="Nouveau code"
          error={err("password")}
          errorKey={state}
          resetKey={pinReset || undefined}
          onChange={setPin}
          onComplete={(v) => {
            setPin(v);
            setStep(2);
            setConfirmReset((n) => n + 1);
          }}
        />
      </div>

      <div className={cn("space-y-5", step !== 2 && "hidden")}>
        <PinInput
          name="confirm"
          length={pinLength}
          label="Confirmation"
          error={err("confirm")}
          errorKey={localError?.field === "confirm" ? localError.at : state}
          resetKey={confirmReset}
          onComplete={(v) => {
            if (v !== pin) setLocalError({ field: "confirm", message: "Les deux codes ne correspondent pas.", at: Date.now() });
            else setLocalError(null);
          }}
        />
        <label className="flex items-start gap-3 rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
          <input type="checkbox" name="consent" className="mt-0.5 size-5 shrink-0 accent-[#C99A32]" />
          <span>J&apos;accepte que SEN TRAJET utilise mon numéro pour gérer mes réservations et me contacter au sujet de mes trajets.</span>
        </label>
        {err("consent") && <p className="text-xs font-medium text-red-700">{err("consent")}</p>}
        <button type="button" onClick={choosePin} className="text-sm font-semibold text-gold-deep underline">
          Changer de code
        </button>
      </div>

      {step === 0 ? (
        <BottomAction type="button" onClick={continueFromIdentity} pendingLabel="…">
          Continuer
        </BottomAction>
      ) : step === 1 ? (
        <BottomAction type="button" disabled={pin.length !== pinLength} onClick={() => setStep(2)} pendingLabel="…">
          Continuer
        </BottomAction>
      ) : (
        <BottomAction pendingLabel="Création du compte…">Créer mon compte</BottomAction>
      )}
    </>
  );
}

export function SignupForm({ next, pinLength }: { next: string; pinLength: number }) {
  return (
    <ActionForm action={navetteRegister} className="space-y-6" toastOnSuccess={false}>
      <input type="hidden" name="next" value={next} />
      <SignupSteps pinLength={pinLength} />
    </ActionForm>
  );
}
