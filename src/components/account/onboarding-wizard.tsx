"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, CheckCircle2, MapPin, PartyPopper, SkipForward } from "lucide-react";
import { api } from "@/lib/client";
import { cn } from "@/lib/cn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Alert, Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { CodeInput, DevCodeHint } from "@/components/auth/fields";
import { useCooldown } from "@/components/auth/use-cooldown";
import { AddressFields, addressPayload, emptyAddress, validateAddress, type AddressInput } from "./address-form";
import { NotificationPrefsTable } from "./notification-prefs-table";
import { BUDGETS, FREQUENCIES, GENDERS, INTERESTS, type NotificationPrefs } from "./constants";

type Step = { step: number; key: string; title: string; skippable: boolean };
type SavedAddress = { id: string; recipientName: string; street: string; city: string; state: string; isDefault: boolean };
export type OnboardingState = {
  step: number;
  completed: boolean;
  skipped: string[];
  steps: readonly Step[];
  data: {
    email: string;
    emailVerified: boolean;
    firstName: string;
    lastName: string;
    phone: string | null;
    phoneVerified: boolean;
    dateOfBirth: string | null;
    gender: string | null;
    shoppingPreferences: { budget?: string; frequency?: string; interests?: string[] } | null;
    preferredCategoryIds: string[];
    notificationPrefs: NotificationPrefs;
    addresses: SavedAddress[];
  };
};
type Category = { id: string; name: string; slug: string; description: string | null; productCount: number };

const STEP_HELP: Record<string, string> = {
  verify_email: "Enter the code we emailed you so we know it's really you.",
  personal_info: "Tell us a little about yourself. We use this for deliveries and receipts.",
  verify_phone: "We'll text you delivery updates. Confirm your number with a one-time code.",
  shopping_preferences: "Help us tailor deals and recommendations to you.",
  categories: "Pick the categories you shop most. We'll feature them on your homepage.",
  address: "Where should we deliver your orders? You can add more addresses later.",
  notifications: "Choose how you'd like to hear from us. You can change this any time.",
  complete: "Review your setup and start shopping.",
};

export function OnboardingWizard({ initial, categories, exitTo }: { initial: OnboardingState; categories: Category[]; exitTo: string }) {
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState(initial);
  const [current, setCurrent] = useState(initial.completed ? 9 : Math.max(2, initial.step));
  const [done, setDone] = useState(initial.completed);
  const form = useApiForm();
  const skipper = useApiForm();

  const def = state.steps[current - 1];
  const progress = Math.round(((Math.min(state.step, 9) - 1) / 8) * 100);

  const advanceTo = (next: OnboardingState) => {
    setState(next);
    setCurrent((c) => Math.min(Math.max(c + 1, 2), next.step));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submitStep = async (body: unknown) => {
    const res = await form.run(() => api<OnboardingState>(`/api/v1/onboarding/steps/${current}`, { body }));
    if (res) advanceTo(res);
    return res;
  };

  const skip = async () => {
    const res = await skipper.run(() => api<OnboardingState>(`/api/v1/onboarding/steps/${current}/skip`, { method: "POST" }));
    if (res) {
      toast({ tone: "info", title: `${def.title} skipped`, description: "You can finish this later from your account." });
      advanceTo(res);
    }
  };

  const finish = async () => {
    const res = await form.run(() => api<OnboardingState>(`/api/v1/onboarding/steps/9`, { method: "POST", body: {} }));
    if (res) {
      setState(res);
      setDone(true);
      router.refresh();
    }
  };

  if (done) {
    return (
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm" data-testid="onboarding-complete">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700">
          <PartyPopper className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">You&apos;re all set, {state.data.firstName}!</h1>
        <p className="mt-2 text-sm text-slate-600">Your account is ready. Discover deals picked for you, and track everything from your account.</p>
        {state.skipped.length > 0 && (
          <p className="mt-3 text-xs text-slate-500">You skipped {state.skipped.length} optional step{state.skipped.length === 1 ? "" : "s"}. You can complete them any time from your account settings.</p>
        )}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <ButtonLink href={exitTo} data-testid="onboarding-start-shopping">
            Start shopping
          </ButtonLink>
          <ButtonLink href="/account" variant="outline">
            Go to my account
          </ButtonLink>
        </div>
      </div>
    );
  }

  const busy = form.submitting || skipper.submitting;

  return (
    <div className="w-full max-w-4xl" data-testid="onboarding">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Set up your account</h1>
          <p className="mt-1 text-sm text-slate-500">Your progress is saved automatically — you can leave and pick up where you left off.</p>
        </div>
        <Link href={exitTo} className="text-sm font-medium text-slate-600 hover:text-slate-900" data-testid="onboarding-later">
          Save and continue later
        </Link>
      </div>

      {/* Mobile progress */}
      <div className="mb-4 md:hidden">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-slate-900">
            Step {current} of 9 · {def.title}
          </span>
          <span className="text-slate-500">{progress}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Onboarding progress">
          <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-[230px_1fr]">
        <nav aria-label="Onboarding steps" className="hidden md:block">
          <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Onboarding progress">
            <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
          <ol className="space-y-1">
            {state.steps.map((s) => {
              const skipped = state.skipped.includes(s.key);
              const complete = s.step < state.step && !skipped;
              const reachable = s.step >= 2 && s.step <= state.step;
              const active = s.step === current;
              return (
                <li key={s.step}>
                  <button
                    type="button"
                    disabled={!reachable || busy}
                    onClick={() => {
                      form.setFormError(null);
                      form.setErrors({});
                      setCurrent(s.step);
                    }}
                    aria-current={active ? "step" : undefined}
                    data-testid={`onboarding-nav-${s.step}`}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                      active ? "bg-brand-50 font-medium text-brand-800" : reachable ? "text-slate-700 hover:bg-slate-100" : "cursor-default text-slate-400",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                        complete ? "bg-brand-600 text-white" : skipped ? "bg-slate-200 text-slate-500" : active ? "border-2 border-brand-600 text-brand-700" : "border border-slate-300 text-slate-500",
                      )}
                    >
                      {complete ? <Check className="h-3.5 w-3.5" /> : skipped ? <SkipForward className="h-3 w-3" /> : s.step}
                    </span>
                    <span className="flex-1">{s.title}</span>
                    {skipped && <span className="text-[10px] uppercase tracking-wide text-slate-400">Skipped</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8" data-testid="onboarding-step" data-step={current} data-step-key={def.key}>
          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Step {current} of 9</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-900">{def.title}</h2>
            <p className="mt-1 text-sm text-slate-500">{STEP_HELP[def.key]}</p>
          </div>
          {form.formError && (
            <Alert tone="error" className="mb-4">
              {form.formError}
            </Alert>
          )}
          {skipper.formError && (
            <Alert tone="error" className="mb-4">
              {skipper.formError}
            </Alert>
          )}

          {current === 2 && <VerifyEmailStep key="s2" state={state} form={form} submit={submitStep} />}
          {current === 3 && <PersonalStep key="s3" state={state} form={form} submit={submitStep} />}
          {current === 4 && <PhoneStep key="s4" state={state} form={form} submit={submitStep} onAlreadyVerified={() => void submitStep({ action: "continue" })} />}
          {current === 5 && <PrefsStep key="s5" state={state} form={form} submit={submitStep} />}
          {current === 6 && <CategoriesStep key="s6" state={state} form={form} submit={submitStep} categories={categories} />}
          {current === 7 && <AddressStep key="s7" state={state} form={form} submit={submitStep} />}
          {current === 8 && <NotificationsStep key="s8" state={state} form={form} submit={submitStep} />}
          {current === 9 && <CompleteStep key="s9" state={state} categories={categories} />}

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <Button variant="ghost" type="button" disabled={current <= 2 || busy} onClick={() => setCurrent((c) => Math.max(2, c - 1))} data-testid="onboarding-back">
              Back
            </Button>
            <div className="flex items-center gap-2">
              {def.skippable && (
                <Button variant="outline" type="button" onClick={skip} loading={skipper.submitting} disabled={form.submitting} data-testid="onboarding-skip">
                  Skip for now
                </Button>
              )}
              {current === 9 ? (
                <Button type="button" onClick={finish} loading={form.submitting} data-testid="onboarding-finish">
                  Finish setup
                </Button>
              ) : (
                <Button type="submit" form="onboarding-form" loading={form.submitting} disabled={skipper.submitting} data-testid="onboarding-next">
                  {current === 2 ? "Verify and continue" : current === 4 ? "Verify and continue" : "Save and continue"}
                </Button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

type Form = ReturnType<typeof useApiForm>;
type StepProps = { state: OnboardingState; form: Form; submit: (body: unknown) => Promise<OnboardingState | undefined> };

function StepForm({ onSubmit, children }: { onSubmit: () => void; children: React.ReactNode }) {
  return (
    <form
      id="onboarding-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-4"
    >
      {children}
    </form>
  );
}

function VerifyEmailStep({ state, form, submit }: StepProps) {
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const resend = useApiForm();
  const cooldown = useCooldown(0);
  const toast = useToast();
  if (state.data.emailVerified) {
    return (
      <StepForm onSubmit={() => submit({ code: "000000" })}>
        <Alert tone="success">{state.data.email} is verified.</Alert>
      </StepForm>
    );
  }
  return (
    <StepForm
      onSubmit={() => {
        if (!/^\d{6}$/.test(code)) return form.setErrors({ code: "Enter the 6-digit code" });
        submit({ code });
      }}
    >
      <p className="text-sm text-slate-600">
        Code sent to <span className="font-medium text-slate-900">{state.data.email}</span>.
      </p>
      <CodeInput value={code} onChange={(v) => { setCode(v); form.clearField("code"); }} error={form.errors.code} autoFocus data-testid="onboarding-email-code" />
      <DevCodeHint code={devCode} />
      {resend.formError && <Alert tone="error">{resend.formError}</Alert>}
      <button
        type="button"
        className="text-sm font-medium text-brand-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
        disabled={cooldown.active || resend.submitting}
        data-testid="onboarding-email-resend"
        onClick={async () => {
          const r = await resend.run(() => api<{ devCode?: string }>("/api/v1/auth/verify-email/resend", { method: "POST" }));
          if (r) {
            setDevCode(r.devCode ?? null);
            cooldown.start(60);
            toast({ tone: "success", title: "New code sent" });
          }
        }}
      >
        {resend.submitting ? "Sending…" : cooldown.active ? `Resend code in ${cooldown.left}s` : "Didn't get it? Resend code"}
      </button>
    </StepForm>
  );
}

const NG_PHONE = /^(\+234|234|0)[789][01]\d{8}$/;
const localPhone = (p: string | null) => (p?.startsWith("+234") ? `0${p.slice(4)}` : p ?? "");

function PersonalStep({ state, form, submit }: StepProps) {
  const d = state.data;
  const [v, setV] = useState({ firstName: d.firstName, lastName: d.lastName, phone: localPhone(d.phone), dateOfBirth: d.dateOfBirth ? d.dateOfBirth.slice(0, 10) : "", gender: d.gender ?? "" });
  const set = (k: keyof typeof v, val: string) => {
    setV((x) => ({ ...x, [k]: val }));
    form.clearField(k);
  };
  const [maxDob] = useState(() => new Date(Date.now() - 13 * 365.25 * 86400_000).toISOString().slice(0, 10));
  return (
    <StepForm
      onSubmit={() => {
        const e: Record<string, string> = {};
        if (!v.firstName.trim()) e.firstName = "First name is required";
        if (!v.lastName.trim()) e.lastName = "Last name is required";
        if (!NG_PHONE.test(v.phone.replace(/[\s-]/g, ""))) e.phone = "Enter a valid Nigerian phone number, e.g. 08012345678";
        if (v.dateOfBirth && v.dateOfBirth > maxDob) e.dateOfBirth = "You must be at least 13 years old";
        if (Object.keys(e).length) return form.setErrors(e);
        submit({ ...v, dateOfBirth: v.dateOfBirth || null, gender: v.gender || null });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="First name" required value={v.firstName} onChange={(e) => set("firstName", e.target.value)} error={form.errors.firstName} autoComplete="given-name" data-testid="onboarding-firstName" />
        <Input label="Last name" required value={v.lastName} onChange={(e) => set("lastName", e.target.value)} error={form.errors.lastName} autoComplete="family-name" data-testid="onboarding-lastName" />
        <Input label="Phone number" type="tel" required value={v.phone} onChange={(e) => set("phone", e.target.value)} error={form.errors.phone} autoComplete="tel" placeholder="08012345678" data-testid="onboarding-phone" />
        <Input label="Date of birth" type="date" max={maxDob} value={v.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} error={form.errors.dateOfBirth} hint="Optional" data-testid="onboarding-dob" />
        <Select label="Gender" value={v.gender} onChange={(e) => set("gender", e.target.value)} error={form.errors.gender} hint="Optional" data-testid="onboarding-gender">
          <option value="">Prefer not to say</option>
          {GENDERS.map((g) => (
            <option key={g.value} value={g.value}>
              {g.label}
            </option>
          ))}
        </Select>
      </div>
    </StepForm>
  );
}

function PhoneStep({ state, form, submit, onAlreadyVerified }: StepProps & { onAlreadyVerified: () => void }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const sender = useApiForm();
  const cooldown = useCooldown(0);
  const toast = useToast();
  if (state.data.phoneVerified) {
    return (
      <StepForm onSubmit={onAlreadyVerified}>
        <Alert tone="success">{state.data.phone} is already verified.</Alert>
      </StepForm>
    );
  }
  const send = async () => {
    const r = await sender.run(() => api<{ devCode?: string; phone: string }>(`/api/v1/onboarding/steps/4`, { body: { action: "send" } }));
    if (r) {
      setSent(true);
      setDevCode(r.devCode ?? null);
      cooldown.start(60);
      toast({ tone: "success", title: "Code sent", description: `We texted ${r.phone}` });
    }
  };
  return (
    <StepForm
      onSubmit={() => {
        if (!sent) return void send();
        if (!/^\d{6}$/.test(code)) return form.setErrors({ code: "Enter the 6-digit code" });
        submit({ action: "verify", code });
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
        <div>
          <p className="text-xs text-slate-500">Phone number</p>
          <p className="font-medium text-slate-900" data-testid="onboarding-phone-display">{state.data.phone ?? "Not set"}</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={send} loading={sender.submitting} disabled={cooldown.active} data-testid="onboarding-phone-send">
          {cooldown.active ? `Resend in ${cooldown.left}s` : sent ? "Resend code" : "Send code"}
        </Button>
      </div>
      {sender.formError && <Alert tone="error">{sender.formError}</Alert>}
      {sent && (
        <>
          <CodeInput label="SMS code" value={code} onChange={(v) => { setCode(v); form.clearField("code"); }} error={form.errors.code} autoFocus data-testid="onboarding-phone-code" />
          <DevCodeHint code={devCode} />
        </>
      )}
      {!sent && <p className="text-sm text-slate-500">Tap “Send code” to receive a one-time code by SMS.</p>}
    </StepForm>
  );
}

function ChoiceCard({ selected, onClick, children, testId, multi }: { selected: boolean; onClick: () => void; children: React.ReactNode; testId?: string; multi?: boolean }) {
  return (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={selected}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        "flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors",
        selected ? "border-brand-600 bg-brand-50 font-medium text-brand-800 ring-1 ring-brand-600" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400",
      )}
    >
      <span>{children}</span>
      {selected && <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600" />}
    </button>
  );
}

function PrefsStep({ state, form, submit }: StepProps) {
  const p = state.data.shoppingPreferences ?? {};
  const [budget, setBudget] = useState(p.budget ?? "");
  const [frequency, setFrequency] = useState(p.frequency ?? "");
  const [interests, setInterests] = useState<string[]>(p.interests ?? []);
  return (
    <StepForm
      onSubmit={() => {
        const e: Record<string, string> = {};
        if (!budget) e.budget = "Choose a typical budget";
        if (!frequency) e.frequency = "Choose how often you shop";
        if (Object.keys(e).length) return form.setErrors(e);
        submit({ budget, frequency, interests });
      }}
    >
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700">Typical spend per order</legend>
        <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
          {BUDGETS.map((b) => (
            <ChoiceCard key={b.value} selected={budget === b.value} onClick={() => { setBudget(b.value); form.clearField("budget"); }} testId={`budget-${b.value}`}>
              {b.label}
            </ChoiceCard>
          ))}
        </div>
        {form.errors.budget && <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">{form.errors.budget}</p>}
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700">How often do you shop online?</legend>
        <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
          {FREQUENCIES.map((f) => (
            <ChoiceCard key={f.value} selected={frequency === f.value} onClick={() => { setFrequency(f.value); form.clearField("frequency"); }} testId={`frequency-${f.value}`}>
              {f.label}
            </ChoiceCard>
          ))}
        </div>
        {form.errors.frequency && <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">{form.errors.frequency}</p>}
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700">
          What matters to you? <span className="font-normal text-slate-400">(optional)</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {INTERESTS.map((i) => (
            <ChoiceCard key={i.value} multi selected={interests.includes(i.value)} onClick={() => setInterests((x) => (x.includes(i.value) ? x.filter((y) => y !== i.value) : [...x, i.value]))} testId={`interest-${i.value}`}>
              {i.label}
            </ChoiceCard>
          ))}
        </div>
      </fieldset>
    </StepForm>
  );
}

function CategoriesStep({ state, form, submit, categories }: StepProps & { categories: Category[] }) {
  const [ids, setIds] = useState<string[]>(state.data.preferredCategoryIds.filter((id) => categories.some((c) => c.id === id)));
  return (
    <StepForm
      onSubmit={() => {
        if (ids.length === 0) return form.setErrors({ categoryIds: "Pick at least one category" });
        submit({ categoryIds: ids });
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((c) => (
          <ChoiceCard
            key={c.id}
            multi
            selected={ids.includes(c.id)}
            onClick={() => {
              setIds((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id]));
              form.clearField("categoryIds");
            }}
            testId={`category-${c.slug}`}
          >
            <span className="block">{c.name}</span>
            <span className="block text-xs font-normal text-slate-500">{c.productCount} products</span>
          </ChoiceCard>
        ))}
      </div>
      <p className="text-xs text-slate-500">{ids.length} selected</p>
      {form.errors.categoryIds && <p role="alert" className="text-xs font-medium text-red-600">{form.errors.categoryIds}</p>}
    </StepForm>
  );
}

function AddressStep({ state, form, submit }: StepProps) {
  const saved = state.data.addresses;
  const [mode, setMode] = useState<"existing" | "new">(saved.length ? "existing" : "new");
  const [addr, setAddr] = useState<AddressInput>(emptyAddress({ recipientName: `${state.data.firstName} ${state.data.lastName}`.trim(), phone: localPhone(state.data.phone), isDefault: true }));
  const def = saved.find((a) => a.isDefault) ?? saved[0];
  return (
    <StepForm
      onSubmit={() => {
        if (mode === "existing") return void submit({ useExisting: true });
        const e = validateAddress(addr);
        if (Object.keys(e).length) return form.setErrors(e);
        submit(addressPayload({ ...addr, isDefault: true }));
      }}
    >
      {saved.length > 0 && (
        <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
          <ChoiceCard selected={mode === "existing"} onClick={() => setMode("existing")} testId="address-use-existing">
            <span className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 text-slate-400" />
              <span>
                <span className="block">Use my saved address</span>
                <span className="block text-xs font-normal text-slate-500">
                  {def.street}, {def.city}, {def.state}
                </span>
              </span>
            </span>
          </ChoiceCard>
          <ChoiceCard selected={mode === "new"} onClick={() => setMode("new")} testId="address-add-new">
            Add a new address
          </ChoiceCard>
        </div>
      )}
      {mode === "new" && <AddressFields value={addr} onChange={(v) => { setAddr(v); form.setErrors({}); }} errors={form.errors} showDefault={false} idPrefix="onb" />}
    </StepForm>
  );
}

function NotificationsStep({ state, submit }: StepProps) {
  const [prefs, setPrefs] = useState<NotificationPrefs>(state.data.notificationPrefs);
  return (
    <StepForm onSubmit={() => submit(prefs)}>
      <NotificationPrefsTable value={prefs} onChange={setPrefs} />
    </StepForm>
  );
}

function CompleteStep({ state, categories }: { state: OnboardingState; categories: Category[] }) {
  const d = state.data;
  const rows: [string, React.ReactNode, string][] = [
    ["Email", <>{d.email} {d.emailVerified ? <Badge tone="green">Verified</Badge> : <Badge tone="amber">Unverified</Badge>}</>, "verify_email"],
    ["Name", `${d.firstName} ${d.lastName}`, "personal_info"],
    ["Phone", <>{d.phone ?? "—"} {d.phoneVerified ? <Badge tone="green">Verified</Badge> : <Badge tone="slate">Not verified</Badge>}</>, "verify_phone"],
    ["Shopping preferences", d.shoppingPreferences?.budget ? `${BUDGETS.find((b) => b.value === d.shoppingPreferences?.budget)?.label ?? ""} · ${FREQUENCIES.find((f) => f.value === d.shoppingPreferences?.frequency)?.label ?? ""}` : "Not set", "shopping_preferences"],
    ["Favourite categories", d.preferredCategoryIds.length ? categories.filter((c) => d.preferredCategoryIds.includes(c.id)).map((c) => c.name).join(", ") : "None selected", "categories"],
    ["Delivery addresses", d.addresses.length ? `${d.addresses.length} saved` : "None yet", "address"],
  ];
  return (
    <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200" data-testid="onboarding-summary">
      {rows.map(([k, v, key]) => (
        <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-[180px_1fr]">
          <dt className="text-sm text-slate-500">{k}</dt>
          <dd className="flex flex-wrap items-center gap-2 text-sm text-slate-900">
            {v}
            {state.skipped.includes(key) && <Badge tone="slate">Skipped</Badge>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
