import { z } from "zod";
import { validationError, type FieldErrors } from "./errors";

export const emailSchema = z
  .string({ error: "Email is required" })
  .trim()
  .toLowerCase()
  .min(1, "Email is required")
  .max(254)
  .email("Enter a valid email address");

/** Nigerian phone numbers: 080xxxxxxxx / 070 / 081 / 090 / 091 or +234XXXXXXXXXX. */
export const phoneSchema = z
  .string({ error: "Phone number is required" })
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .refine((v) => /^(\+234|234|0)[789][01]\d{8}$/.test(v), "Enter a valid Nigerian phone number, e.g. 08012345678")
  .transform((v) => (v.startsWith("0") ? `+234${v.slice(1)}` : v.startsWith("234") ? `+${v}` : v));

export const PASSWORD_RULES = [
  { test: (p: string) => p.length >= 8, label: "At least 8 characters" },
  { test: (p: string) => /[a-z]/.test(p), label: "A lowercase letter" },
  { test: (p: string) => /[A-Z]/.test(p), label: "An uppercase letter" },
  { test: (p: string) => /\d/.test(p), label: "A number" },
  { test: (p: string) => /[^A-Za-z0-9]/.test(p), label: "A symbol" },
];

export const passwordSchema = z
  .string({ error: "Password is required" })
  .max(128, "Password is too long")
  .refine((p) => PASSWORD_RULES.every((r) => r.test(p)), {
    message: "Password must be 8+ characters with upper and lower case letters, a number and a symbol",
  });

export const nameSchema = (label: string) =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(60, `${label} is too long`);

export const idSchema = z.string().min(1).max(64);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export function zodFieldErrors(error: z.ZodError): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw validationError(zodFieldErrors(result.error));
  return result.data;
}

export function searchParamsObject(url: string | URL): Record<string, string> {
  const u = typeof url === "string" ? new URL(url) : url;
  const out: Record<string, string> = {};
  u.searchParams.forEach((v, k) => {
    if (v !== "") out[k] = v;
  });
  return out;
}
