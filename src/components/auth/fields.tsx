"use client";

import { useId, useState } from "react";
import { Check, Eye, EyeOff, X } from "lucide-react";
import { PASSWORD_RULES } from "@/lib/validation";
import { cn } from "@/lib/cn";

/** Password input with a show/hide toggle. */
export function PasswordInput({ label, error, hint, id, className, required, ...props }: { label: string; error?: string; hint?: React.ReactNode; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const fid = id ?? auto;
  const [show, setShow] = useState(false);
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={fid} className="block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      <div className="relative">
        <input
          id={fid}
          type={show ? "text" : "password"}
          required={required}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${fid}-error` : hint ? `${fid}-hint` : undefined}
          {...props}
          className={cn(
            "block h-10 w-full rounded-lg border bg-white px-3 pr-10 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2",
            error ? "border-red-400 focus:border-red-500 focus:ring-red-500/20" : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30",
          )}
        />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-slate-600">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {error ? (
        <p id={`${fid}-error`} role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${fid}-hint`} className="text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Live checklist of the server's password rules. */
export function PasswordChecklist({ password }: { password: string }) {
  const passed = PASSWORD_RULES.filter((r) => r.test(password)).length;
  const strength = passed <= 2 ? "Weak" : passed <= 4 ? "Fair" : "Strong";
  return (
    <div className="space-y-2" data-testid="password-checklist">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1" aria-hidden>
          {PASSWORD_RULES.map((_, i) => (
            <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < passed ? (passed <= 2 ? "bg-red-500" : passed <= 4 ? "bg-amber-500" : "bg-emerald-500") : "bg-slate-200")} />
          ))}
        </div>
        {password && <span className="text-xs font-medium text-slate-600">{strength}</span>}
      </div>
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {PASSWORD_RULES.map((r) => {
          const ok = r.test(password);
          return (
            <li key={r.label} className={cn("flex items-center gap-1.5 text-xs", ok ? "text-emerald-700" : "text-slate-500")}>
              {ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
              <span>
                {r.label}
                <span className="sr-only">{ok ? " (met)" : " (not met)"}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export const passwordValid = (p: string) => PASSWORD_RULES.every((r) => r.test(p));

/** Single input for a 6-digit one-time code (works with paste and SMS autofill). */
export function CodeInput({ value, onChange, error, label = "Verification code", id, autoFocus, ...rest }: { value: string; onChange: (v: string) => void; error?: string; label?: string; id?: string; autoFocus?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className="space-y-1.5">
      <label htmlFor={fid} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        id={fid}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        placeholder="••••••"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? `${fid}-error` : undefined}
        {...rest}
        className={cn(
          "block h-12 w-full rounded-lg border bg-white px-3 text-center font-mono text-2xl tracking-[0.5em] text-slate-900 shadow-sm focus:outline-none focus:ring-2",
          error ? "border-red-400 focus:ring-red-500/20" : "border-slate-300 focus:border-brand-500 focus:ring-brand-500/30",
        )}
      />
      {error && (
        <p id={`${fid}-error`} role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

/** Shows the echoed one-time code in development/demo deployments. */
export function DevCodeHint({ code, label = "Demo mode" }: { code?: string | null; label?: string }) {
  if (!code) return null;
  return (
    <p className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="dev-code">
      <span className="font-semibold">{label}:</span> your code is <span className="font-mono font-semibold tracking-widest">{code}</span>. Simulated messages are also in the{" "}
      <a href="/dev/mailbox" target="_blank" rel="noreferrer" className="underline">
        dev mailbox
      </a>
      .
    </p>
  );
}
