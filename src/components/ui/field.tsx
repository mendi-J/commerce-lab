import { useId } from "react";
import { cn } from "@/lib/cn";

const control =
  "block w-full rounded-lg border bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 disabled:bg-slate-100 disabled:text-slate-500";
const ok = "border-slate-300";
const bad = "border-red-400 focus:border-red-500 focus:ring-red-500/20";

type FieldProps = { label?: React.ReactNode; error?: string; hint?: React.ReactNode; className?: string; required?: boolean };

function Wrap({ id, label, error, hint, className, required, children }: FieldProps & { id: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label}
          {required && <span className="text-red-500"> *</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Input({ label, error, hint, className, required, id, ...props }: FieldProps & React.InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Wrap id={fid} label={label} error={error} hint={hint} className={className} required={required}>
      <input id={fid} required={required} aria-invalid={!!error || undefined} aria-describedby={error ? `${fid}-error` : hint ? `${fid}-hint` : undefined} {...props} className={cn(control, "h-10", error ? bad : ok)} />
    </Wrap>
  );
}

export function Textarea({ label, error, hint, className, required, id, ...props }: FieldProps & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Wrap id={fid} label={label} error={error} hint={hint} className={className} required={required}>
      <textarea id={fid} required={required} aria-invalid={!!error || undefined} aria-describedby={error ? `${fid}-error` : undefined} rows={4} {...props} className={cn(control, "py-2", error ? bad : ok)} />
    </Wrap>
  );
}

export function Select({ label, error, hint, className, required, id, children, ...props }: FieldProps & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Wrap id={fid} label={label} error={error} hint={hint} className={className} required={required}>
      <select id={fid} required={required} aria-invalid={!!error || undefined} {...props} className={cn(control, "h-10 pr-8", error ? bad : ok)}>
        {children}
      </select>
    </Wrap>
  );
}

export function Checkbox({ label, error, className, id, ...props }: { label: React.ReactNode; error?: string; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className={className}>
      <label htmlFor={fid} className="flex items-start gap-2.5 text-sm text-slate-700">
        <input id={fid} type="checkbox" aria-invalid={!!error || undefined} {...props} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
        <span>{label}</span>
      </label>
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
