"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Camera, Mail, Phone, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Alert, Badge, Card, CardHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { CodeInput, DevCodeHint, PasswordInput } from "@/components/auth/fields";
import { useCooldown } from "@/components/auth/use-cooldown";
import { AVATAR_MAX_BYTES, AVATAR_TYPES, GENDERS } from "./constants";

export type ProfileAccount = {
  email: string;
  emailVerifiedAt: string | null;
  firstName: string;
  lastName: string;
  phone: string | null;
  phoneVerifiedAt: string | null;
  profile: { avatarUrl: string | null; dateOfBirth: string | null; gender: string | null; bio: string | null } | null;
};

export function AvatarCard({ account }: { account: ProfileAccount }) {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const { formError, setFormError, submitting, run, errors } = useApiForm();
  const [url, setUrl] = useState(account.profile?.avatarUrl ?? null);
  const initials = `${account.firstName.charAt(0)}${account.lastName.charAt(0)}`.toUpperCase();

  const upload = async (file: File) => {
    if (!AVATAR_TYPES.includes(file.type)) return setFormError("Use a PNG, JPEG, WebP or GIF image");
    if (file.size > AVATAR_MAX_BYTES) return setFormError("Image must be 400 KB or smaller");
    const fd = new FormData();
    fd.append("avatar", file);
    const res = await run(() => api<{ avatarUrl: string }>("/api/v1/account/avatar", { formData: fd }));
    if (res) {
      setUrl(res.avatarUrl);
      toast({ tone: "success", title: "Profile photo updated" });
      router.refresh();
    }
  };
  const remove = async () => {
    const res = await run(() => api("/api/v1/account/avatar", { method: "DELETE" }));
    if (res) {
      setUrl(null);
      toast({ tone: "success", title: "Profile photo removed" });
      router.refresh();
    }
  };

  return (
    <Card>
      <CardHeader title="Profile photo" description="PNG, JPEG, WebP or GIF, up to 400 KB." />
      <div className="flex flex-wrap items-center gap-5 p-5">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- avatar is a data URL
          <img src={url} alt="Your profile photo" className="h-20 w-20 rounded-full object-cover ring-2 ring-slate-100" data-testid="avatar-image" />
        ) : (
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-100 text-2xl font-semibold text-brand-800" data-testid="avatar-initials">
            {initials}
          </span>
        )}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => input.current?.click()} loading={submitting} data-testid="avatar-upload">
              <Camera className="h-4 w-4" /> {url ? "Change photo" : "Upload photo"}
            </Button>
            {url && (
              <Button variant="ghost" size="sm" onClick={remove} disabled={submitting} data-testid="avatar-remove">
                <Trash2 className="h-4 w-4" /> Remove
              </Button>
            )}
          </div>
          {(formError || errors.avatar) && <p role="alert" className="text-xs font-medium text-red-600">{errors.avatar || formError}</p>}
        </div>
        <input
          ref={input}
          type="file"
          accept={AVATAR_TYPES.join(",")}
          className="sr-only"
          aria-label="Choose profile photo"
          data-testid="avatar-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) upload(f);
          }}
        />
      </div>
    </Card>
  );
}

export function PersonalInfoForm({ account }: { account: ProfileAccount }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const p = account.profile;
  const [v, setV] = useState({ firstName: account.firstName, lastName: account.lastName, dateOfBirth: p?.dateOfBirth?.slice(0, 10) ?? "", gender: p?.gender ?? "", bio: p?.bio ?? "" });
  const [saved, setSaved] = useState(false);
  const set = (k: keyof typeof v, val: string) => {
    setV((x) => ({ ...x, [k]: val }));
    clearField(k);
    setSaved(false);
  };
  const [maxDob] = useState(() => new Date(Date.now() - 13 * 365.25 * 86400_000).toISOString().slice(0, 10));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!v.firstName.trim()) local.firstName = "First name is required";
    if (!v.lastName.trim()) local.lastName = "Last name is required";
    if (v.dateOfBirth && v.dateOfBirth > maxDob) local.dateOfBirth = "You must be at least 13 years old";
    if (v.bio.length > 280) local.bio = "Keep your bio under 280 characters";
    if (Object.keys(local).length) return setErrors(local);
    const res = await run(() => api("/api/v1/account", { method: "PATCH", body: { ...v, dateOfBirth: v.dateOfBirth || null, gender: v.gender || null, bio: v.bio || null } }));
    if (res) {
      setSaved(true);
      toast({ tone: "success", title: "Profile saved" });
      router.refresh();
    }
  };

  return (
    <Card>
      <CardHeader title="Personal information" />
      <form onSubmit={submit} noValidate className="space-y-4 p-5" data-testid="profile-form">
        {formError && <Alert tone="error">{formError}</Alert>}
        {saved && <Alert tone="success">Your changes have been saved.</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="First name" required value={v.firstName} onChange={(e) => set("firstName", e.target.value)} error={errors.firstName} autoComplete="given-name" data-testid="profile-firstName" />
          <Input label="Last name" required value={v.lastName} onChange={(e) => set("lastName", e.target.value)} error={errors.lastName} autoComplete="family-name" data-testid="profile-lastName" />
          <Input label="Date of birth" type="date" max={maxDob} value={v.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} error={errors.dateOfBirth} data-testid="profile-dob" />
          <Select label="Gender" value={v.gender} onChange={(e) => set("gender", e.target.value)} error={errors.gender} data-testid="profile-gender">
            <option value="">Prefer not to say</option>
            {GENDERS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </Select>
          <Textarea className="sm:col-span-2" label="Bio" rows={3} maxLength={280} value={v.bio} onChange={(e) => set("bio", e.target.value)} error={errors.bio} hint={`${v.bio.length}/280`} data-testid="profile-bio" />
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={submitting} data-testid="profile-save">
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function ContactCard({ account }: { account: ProfileAccount }) {
  const [emailOpen, setEmailOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState<null | "change" | "verify">(null);
  return (
    <Card>
      <CardHeader title="Contact details" description="Used to sign in and to send order and delivery updates." />
      <ul className="divide-y divide-slate-100">
        <li className="flex flex-wrap items-center gap-3 px-5 py-4">
          <Mail className="h-5 w-5 text-slate-400" />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-500">Email</p>
            <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900" data-testid="profile-email">
              <span className="min-w-0 break-all">{account.email}</span> {account.emailVerifiedAt ? <Badge tone="green">Verified</Badge> : <Badge tone="amber">Unverified</Badge>}
            </p>
          </div>
          {!account.emailVerifiedAt && (
            <a href="/verify-email" className="text-sm font-medium text-brand-700 hover:underline">
              Verify
            </a>
          )}
          <Button variant="outline" size="sm" onClick={() => setEmailOpen(true)} data-testid="email-change-open">
            Change
          </Button>
        </li>
        <li className="flex flex-wrap items-center gap-3 px-5 py-4">
          <Phone className="h-5 w-5 text-slate-400" />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-500">Phone</p>
            <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900" data-testid="profile-phone">
              {account.phone ?? "Not set"} {account.phone && (account.phoneVerifiedAt ? <Badge tone="green">Verified</Badge> : <Badge tone="amber">Unverified</Badge>)}
            </p>
          </div>
          {account.phone && !account.phoneVerifiedAt && (
            <Button variant="ghost" size="sm" onClick={() => setPhoneOpen("verify")} data-testid="phone-verify-open">
              Verify
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setPhoneOpen("change")} data-testid="phone-change-open">
            {account.phone ? "Change" : "Add"}
          </Button>
        </li>
      </ul>
      {emailOpen && <EmailChangeDialog onClose={() => setEmailOpen(false)} />}
      {phoneOpen && <PhoneDialog mode={phoneOpen} current={account.phone} onClose={() => setPhoneOpen(null)} />}
    </Card>
  );
}

function EmailChangeDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const [stage, setStage] = useState<"request" | "confirm">("request");
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);

  const request = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) local.newEmail = "Enter a valid email address";
    if (!password) local.password = "Enter your password";
    if (Object.keys(local).length) return setErrors(local);
    const res = await run(() => api<{ devCode?: string }>("/api/v1/account/email", { body: { newEmail: newEmail.trim(), password } }));
    if (res) {
      setDevCode(res.devCode ?? null);
      setStage("confirm");
    }
  };
  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setErrors({ code: "Enter the 6-digit code" });
    const res = await run(() => api<{ email: string }>("/api/v1/account/email/confirm", { body: { code } }));
    if (res) {
      toast({ tone: "success", title: "Email updated", description: `You'll now sign in with ${res.email}` });
      onClose();
      router.refresh();
    }
  };

  return (
    <Dialog open onClose={onClose} title="Change email address" description={stage === "request" ? "We'll send a confirmation code to your new address." : `Enter the code sent to ${newEmail.trim()}.`}>
      {stage === "request" ? (
        <form onSubmit={request} noValidate className="space-y-4" data-testid="email-change-form">
          {formError && <Alert tone="error">{formError}</Alert>}
          <Input label="New email address" type="email" autoComplete="email" value={newEmail} onChange={(e) => { setNewEmail(e.target.value); clearField("newEmail"); }} error={errors.newEmail} data-testid="email-change-new" required />
          <PasswordInput label="Current password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); clearField("password"); }} error={errors.password} data-testid="email-change-password" required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={submitting} data-testid="email-change-submit">Send code</Button>
          </div>
        </form>
      ) : (
        <form onSubmit={confirm} noValidate className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          <CodeInput value={code} onChange={(v) => { setCode(v); clearField("code"); }} error={errors.code} autoFocus data-testid="email-change-code" />
          <DevCodeHint code={devCode} />
          <div className="flex justify-between gap-2">
            <Button type="button" variant="ghost" onClick={() => setStage("request")}>Back</Button>
            <Button type="submit" loading={submitting} data-testid="email-change-confirm">Confirm new email</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

const NG_PHONE = /^(\+234|234|0)[789][01]\d{8}$/;

function PhoneDialog({ mode, current, onClose }: { mode: "change" | "verify"; current: string | null; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const [stage, setStage] = useState<"enter" | "code">(mode === "verify" ? "code" : "enter");
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const cooldown = useCooldown(0);

  const sendExisting = async () => {
    const res = await run(() => api<{ devCode?: string; phone: string }>("/api/v1/account/phone/verify", { body: { action: "send" } }));
    if (res) {
      setDevCode(res.devCode ?? null);
      setSentTo(res.phone);
      cooldown.start(60);
    }
  };
  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!NG_PHONE.test(phone.replace(/[\s-]/g, ""))) return setErrors({ phone: "Enter a valid Nigerian phone number, e.g. 08012345678" });
    const res = await run(() => api<{ devCode?: string; phone: string }>("/api/v1/account/phone", { body: { phone } }));
    if (res) {
      setDevCode(res.devCode ?? null);
      setSentTo(res.phone);
      setStage("code");
      cooldown.start(60);
      router.refresh();
    }
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setErrors({ code: "Enter the 6-digit code" });
    const res = await run(() => api("/api/v1/account/phone/verify", { body: { action: "verify", code } }));
    if (res) {
      toast({ tone: "success", title: "Phone number verified" });
      onClose();
      router.refresh();
    }
  };

  return (
    <Dialog open onClose={onClose} title={mode === "change" ? (current ? "Change phone number" : "Add phone number") : "Verify phone number"} description={stage === "enter" ? "We'll text a code to confirm the new number." : sentTo ? `Enter the code we texted to ${sentTo}.` : `Send a one-time code to ${current}.`}>
      {stage === "enter" ? (
        <form onSubmit={change} noValidate className="space-y-4" data-testid="phone-change-form">
          {formError && <Alert tone="error">{formError}</Alert>}
          <Input label="New phone number" type="tel" autoComplete="tel" placeholder="08012345678" value={phone} onChange={(e) => { setPhone(e.target.value); clearField("phone"); }} error={errors.phone} data-testid="phone-change-input" required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={submitting} data-testid="phone-change-submit">Save and send code</Button>
          </div>
        </form>
      ) : (
        <form onSubmit={verify} noValidate className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          {sentTo ? (
            <>
              <CodeInput label="SMS code" value={code} onChange={(v) => { setCode(v); clearField("code"); }} error={errors.code} autoFocus data-testid="phone-verify-code" />
              <DevCodeHint code={devCode} />
            </>
          ) : (
            <p className="text-sm text-slate-600">We&apos;ll send a 6-digit code by SMS.</p>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" variant="ghost" onClick={sendExisting} disabled={cooldown.active || submitting} data-testid="phone-verify-send">
              {cooldown.active ? `Resend in ${cooldown.left}s` : sentTo ? "Resend code" : "Send code"}
            </Button>
            {sentTo && (
              <Button type="submit" loading={submitting} data-testid="phone-verify-submit">
                Verify
              </Button>
            )}
          </div>
        </form>
      )}
    </Dialog>
  );
}
