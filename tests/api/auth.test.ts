import { describe, expect, it } from "vitest";
import { BASE, Client, DEMO_PASSWORD, PASSWORD, uniqueEmail, uniquePhone } from "./helpers";

const regBody = (over: Record<string, unknown> = {}) => ({
  firstName: "Ngozi",
  lastName: "Eze",
  email: uniqueEmail("auth"),
  phone: uniquePhone(),
  password: PASSWORD,
  confirmPassword: PASSWORD,
  acceptTerms: true,
  ...over,
});

describe("health", () => {
  it("reports the app and database as healthy", async () => {
    const r = await fetch(`${BASE}/api/health`);
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(JSON.stringify(j)).toMatch(/ok|up|healthy/i);
  });
});

describe("registration", () => {
  it("returns field errors for invalid input", async () => {
    const c = new Client();
    const r = await c.post("/api/v1/auth/register", regBody({ email: "bad", phone: "123", password: "weak", confirmPassword: "nope", acceptTerms: false }));
    expect(r.status).toBe(400);
    expect(r.error?.code).toBe("VALIDATION_ERROR");
    const f = r.error!.details!.fields!;
    for (const k of ["email", "phone", "password", "acceptTerms"]) expect(f[k], k).toBeTruthy();
    expect(r.error?.requestId).toMatch(/^req_/);
    expect(r.headers.get("x-request-id")).toBe(r.error?.requestId);
  });

  it("registers, signs in, verifies email and rejects duplicates", async () => {
    const c = new Client();
    const body = regBody();
    const r = await c.post("/api/v1/auth/register", body);
    expect(r.status).toBe(201);
    expect(r.data.next).toBe("/onboarding");
    expect(c.cookies.has("cl_session")).toBe(true);

    const s = await c.get("/api/v1/auth/session");
    expect(s.data.user.email).toBe(body.email);

    const bad = await c.post("/api/v1/auth/verify-email", { code: "000000" });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    const ok = await c.post("/api/v1/auth/verify-email", { code: r.data.verification.devCode });
    expect(ok.status).toBe(200);

    const dup = await new Client().post("/api/v1/auth/register", { ...body, phone: uniquePhone() });
    expect(dup.status).toBe(409);
    expect(dup.error?.code).toBe("EMAIL_TAKEN");
  });
});

describe("login and sessions", () => {
  it("logs in demo customer and logs out", async () => {
    const c = new Client();
    const r = await c.login("customer@commercelab.demo");
    expect(r.data.user.role).toBe("CUSTOMER");
    expect((await c.get("/api/v1/account")).status).toBe(200);
    expect((await c.post("/api/v1/auth/logout")).status).toBe(200);
    expect((await c.get("/api/v1/account")).status).toBe(401);
  });

  it("does not reveal whether an email exists", async () => {
    const a = await new Client().post("/api/v1/auth/login", { email: "customer@commercelab.demo", password: "Wrong@1234" });
    const b = await new Client().post("/api/v1/auth/login", { email: uniqueEmail("nobody"), password: "Wrong@1234" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.error?.message).toBe(b.error?.message);
  });

  it("sets a persistent cookie only with remember me", async () => {
    const short = await new Client().raw("POST", "/api/v1/auth/login", {
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ email: "customer@commercelab.demo", password: DEMO_PASSWORD }),
    });
    const long = await new Client().raw("POST", "/api/v1/auth/login", {
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ email: "customer@commercelab.demo", password: DEMO_PASSWORD, rememberMe: true }),
    });
    const sc = (r: Response) => r.headers.getSetCookie().find((c) => c.startsWith("cl_session="))!;
    expect(sc(short)).toMatch(/HttpOnly/i);
    expect(sc(short)).not.toMatch(/Expires|Max-Age/i);
    expect(sc(long)).toMatch(/Expires|Max-Age/i);
  });

  it("locks an account after repeated failures", async () => {
    const c = new Client();
    const body = regBody();
    await c.post("/api/v1/auth/register", body);
    const attacker = new Client();
    for (let i = 0; i < 5; i++) await attacker.post("/api/v1/auth/login", { email: body.email, password: "Wrong@1234" });
    const r = await attacker.post("/api/v1/auth/login", { email: body.email, password: PASSWORD });
    expect(r.status).toBe(423);
  });

  it("issues mobile bearer tokens on request", async () => {
    const c = new Client();
    const r = await c.call("POST", "/api/v1/auth/login", { email: "customer@commercelab.demo", password: DEMO_PASSWORD }, { "x-client-type": "mobile" });
    expect(r.data.token).toBeTruthy();
    const bare = new Client();
    bare.origin = null;
    const me = await bare.call("GET", "/api/v1/account", undefined, { authorization: `Bearer ${r.data.token}` });
    expect(me.status).toBe(200);
  });

  it("keeps customers out of the admin portal login", async () => {
    const r = await new Client().post("/api/v1/auth/login", { email: "customer@commercelab.demo", password: DEMO_PASSWORD, portal: "admin" });
    expect(r.status).toBe(403);
  });
});

describe("password recovery and change", () => {
  it("resets a password with the emailed token and revokes old sessions", async () => {
    const owner = new Client();
    const body = regBody();
    await owner.post("/api/v1/auth/register", body);

    const f = await new Client().post("/api/v1/auth/forgot-password", { email: body.email });
    expect(f.status).toBe(200);
    const token = new URL(f.data.devResetUrl, BASE).searchParams.get("token");
    expect(token).toBeTruthy();

    const weak = await new Client().post("/api/v1/auth/reset-password", { token, password: "weak", confirmPassword: "weak" });
    expect(weak.status).toBe(400);
    const r = await new Client().post("/api/v1/auth/reset-password", { token, password: "Newpass@123", confirmPassword: "Newpass@123" });
    expect(r.status).toBe(200);
    const reuse = await new Client().post("/api/v1/auth/reset-password", { token, password: "Other@1234", confirmPassword: "Other@1234" });
    expect(reuse.status).toBeGreaterThanOrEqual(400);

    expect((await owner.get("/api/v1/account")).status).toBe(401);
    await new Client().login(body.email, "Newpass@123");
  });

  it("changes password only with the current password", async () => {
    const c = new Client();
    const body = regBody();
    await c.post("/api/v1/auth/register", body);
    const bad = await c.post("/api/v1/auth/change-password", { currentPassword: "Wrong@1234", newPassword: "Changed@123", confirmPassword: "Changed@123" });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    const ok = await c.post("/api/v1/auth/change-password", { currentPassword: PASSWORD, newPassword: "Changed@123", confirmPassword: "Changed@123" });
    expect(ok.status).toBe(200);
    await new Client().login(body.email, "Changed@123");
  });
});
