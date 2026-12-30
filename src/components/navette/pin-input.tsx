"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { backspaceAt, emptyPin, isComplete, moveFocus, pinValue, typeAt } from "@/lib/pin-input";
import { cn } from "@/lib/utils";

/**
 * Saisie d'un code en cases séparées (4 ou 6 chiffres). La valeur est envoyée dans un champ caché
 * `name`, comme un champ de formulaire classique.
 */
export function PinInput({
  name,
  length = 4,
  label,
  description,
  error,
  errorKey,
  autoFocus,
  autoComplete = "off",
  onComplete,
  onChange,
  tone = "light",
  resetKey,
}: {
  name: string;
  length?: number;
  label: string;
  description?: string;
  error?: string;
  /** Change à chaque nouvelle erreur pour rejouer la secousse et vider les cases. */
  errorKey?: unknown;
  autoFocus?: boolean;
  /** « one-time-code » pour un code reçu par SMS ; « off » pour un code PIN personnel. */
  autoComplete?: string;
  onComplete?: (value: string) => void;
  onChange?: (value: string) => void;
  tone?: "light" | "dark";
  resetKey?: unknown;
}) {
  const uid = useId();
  const [digits, setDigits] = useState(() => emptyPin(length));
  const [reveal, setReveal] = useState(false);
  const [shaking, setShaking] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const labelId = `${uid}-label`;
  const errorId = `${uid}-error`;

  const [prevLength, setPrevLength] = useState(length);
  if (prevLength !== length) {
    setPrevLength(length);
    setDigits(emptyPin(length));
  }

  const [prevReset, setPrevReset] = useState(resetKey);
  if (prevReset !== resetKey) {
    setPrevReset(resetKey);
    setDigits(emptyPin(length));
  }

  const [prevErrorKey, setPrevErrorKey] = useState(errorKey);
  if (error && prevErrorKey !== errorKey) {
    setPrevErrorKey(errorKey);
    setDigits(emptyPin(length));
    setShaking(true);
  }

  useEffect(() => {
    if (!shaking) return;
    refs.current[0]?.focus();
    const t = setTimeout(() => setShaking(false), 450);
    return () => clearTimeout(t);
  }, [shaking]);

  useEffect(() => {
    if (resetKey !== undefined) refs.current[0]?.focus();
  }, [resetKey]);

  function apply(next: string[], focus: number) {
    setDigits(next);
    refs.current[focus]?.focus();
    refs.current[focus]?.select();
    const value = pinValue(next);
    onChange?.(value);
    if (isComplete(next)) onComplete?.(value);
  }

  const dark = tone === "dark";
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <span id={labelId} className={cn("text-sm font-semibold", dark ? "text-white" : "text-ink")}>
          {label}
        </span>
        <button
          type="button"
          onClick={() => setReveal((r) => !r)}
          className={cn("flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium", dark ? "text-white/70" : "text-graphite/70")}
          aria-pressed={reveal}
        >
          {reveal ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          {reveal ? "Masquer" : "Afficher"}
        </button>
      </div>
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={error ? errorId : undefined}
        className={cn("flex justify-center", length === 6 ? "gap-2" : "gap-3", shaking && "animate-shake")}
      >
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type={reveal ? "text" : "password"}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={i === 0 ? autoComplete : "off"}
            autoFocus={autoFocus && i === 0}
            enterKeyHint={i === length - 1 ? "done" : "next"}
            aria-label={`Chiffre ${i + 1} sur ${length}`}
            aria-invalid={!!error || undefined}
            value={d}
            maxLength={length}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              const { digits: next, focus } = typeAt(digits, i, e.currentTarget.value.replace(d, "") || e.currentTarget.value);
              apply(next, focus);
            }}
            onPaste={(e) => {
              e.preventDefault();
              const { digits: next, focus } = typeAt(digits, i, e.clipboardData.getData("text"));
              apply(next, focus);
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace") {
                e.preventDefault();
                const { digits: next, focus } = backspaceAt(digits, i);
                apply(next, focus);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                refs.current[moveFocus(i, -1, length)]?.focus();
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                refs.current[moveFocus(i, 1, length)]?.focus();
              }
            }}
            className={cn(
              "min-w-0 flex-1 rounded-2xl text-center text-2xl font-bold caret-gold transition outline-none",
              length === 6 ? "h-14 max-w-12" : "h-16 max-w-16",
              dark
                ? "bg-white/10 text-white ring-1 ring-white/15 focus:ring-2 focus:ring-gold"
                : "bg-white text-ink ring-1 ring-black/10 focus:ring-2 focus:ring-gold",
              d && (dark ? "ring-white/40" : "ring-ink/40"),
              error && "ring-2 ring-red-500",
            )}
          />
        ))}
      </div>
      <input type="hidden" name={name} value={pinValue(digits)} />
      {error ? (
        <p id={errorId} role="alert" className={cn("text-xs font-medium", dark ? "text-red-300" : "text-red-700")}>
          {error}
        </p>
      ) : description ? (
        <p className={cn("text-xs", dark ? "text-white/60" : "text-graphite/60")}>{description}</p>
      ) : null}
    </div>
  );
}
