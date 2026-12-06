"use client";

export type FieldErrors = Record<string, string>;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: FieldErrors = {},
    public details: Record<string, unknown> = {},
    public requestId?: string,
  ) {
    super(message);
  }
}

type Options = { method?: string; body?: unknown; formData?: FormData; signal?: AbortSignal; headers?: Record<string, string> };

/** Calls the CommerceLab REST API and unwraps `{ data }`. Throws ApiError with field errors on failure. */
export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const init: RequestInit = { method: opts.method ?? (opts.body || opts.formData ? "POST" : "GET"), credentials: "same-origin", signal: opts.signal, headers: { ...(opts.headers ?? {}) } };
  if (opts.formData) init.body = opts.formData;
  else if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    (init.headers as Record<string, string>)["content-type"] = "application/json";
  }
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK_ERROR", "We couldn't reach the server. Check your connection and try again.");
  }
  const text = await res.text();
  let payload: { data?: T; error?: { code: string; message: string; details?: { fields?: FieldErrors } & Record<string, unknown>; requestId?: string } } = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(res.status, "BAD_RESPONSE", res.ok ? "Unexpected response from the server" : `Request failed (${res.status})`);
  }
  if (!res.ok || payload.error) {
    const e = payload.error;
    if (res.status === 401 && typeof window !== "undefined" && e?.message?.includes("expired")) {
      window.dispatchEvent(new CustomEvent("cl:session-expired"));
    }
    throw new ApiError(res.status, e?.code ?? "ERROR", e?.message ?? `Request failed (${res.status})`, e?.details?.fields ?? {}, e?.details ?? {}, e?.requestId);
  }
  return payload.data as T;
}

export const newIdempotencyKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const formatNaira = (n: number | null | undefined) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(Math.round(n ?? 0));

/** Lets server-rendered UI (header cart badge, bell) refresh after client mutations. */
export const emitCartChanged = (count?: number) => window.dispatchEvent(new CustomEvent("cl:cart-changed", { detail: count }));
