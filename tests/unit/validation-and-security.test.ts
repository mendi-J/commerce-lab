import { describe, expect, it } from "vitest";
import { emailSchema, passwordSchema, phoneSchema, parse, PASSWORD_RULES } from "@/lib/validation";
import { AppError } from "@/lib/errors";
import { can, isStaff, ROLE_PERMISSIONS, PERMISSIONS } from "@/lib/auth/rbac";
import { hashToken, newToken, safeEqual } from "@/lib/auth/tokens";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { newOrderRef, newPaymentRef, numericCode } from "@/lib/ids";

describe("validation", () => {
  it("normalises emails", () => {
    expect(emailSchema.parse("  Ada@Example.NG ")).toBe("ada@example.ng");
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });
  it.each([
    ["08012345678", "+2348012345678"],
    ["0901 234 5678", "+2349012345678"],
    ["2347012345678", "+2347012345678"],
    ["+2348112345678", "+2348112345678"],
  ])("normalises Nigerian phone %s", (input, out) => {
    expect(phoneSchema.parse(input)).toBe(out);
  });
  it.each(["12345", "+14155550100", "06012345678"])("rejects invalid phone %s", (p) => {
    expect(phoneSchema.safeParse(p).success).toBe(false);
  });
  it("enforces password rules", () => {
    expect(passwordSchema.safeParse("Demo@12345").success).toBe(true);
    for (const weak of ["short1!", "alllowercase1!", "ALLUPPER1!", "NoDigits!!", "NoSymbol123"]) {
      expect(passwordSchema.safeParse(weak).success, weak).toBe(false);
    }
    expect(PASSWORD_RULES.filter((r) => r.test("abc")).length).toBe(1);
  });
  it("parse() throws a 400 VALIDATION_ERROR with field errors", () => {
    try {
      parse(emailSchema, "nope");
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(AppError);
      expect((e as AppError).status).toBe(400);
      expect((e as AppError).code).toBe("VALIDATION_ERROR");
    }
  });
});

describe("RBAC", () => {
  it("gives admins every permission", () => {
    for (const p of PERMISSIONS) expect(can("ADMIN", p)).toBe(true);
  });
  it("limits support agents", () => {
    expect(can("SUPPORT", "support.write")).toBe(true);
    expect(can("SUPPORT", "orders.read")).toBe(true);
    expect(can("SUPPORT", "catalog.write")).toBe(false);
    expect(can("SUPPORT", "testlab.run")).toBe(false);
    expect(can("SUPPORT", "settings.write")).toBe(false);
  });
  it("gives customers no staff permissions", () => {
    expect(ROLE_PERMISSIONS.CUSTOMER.length).toBe(0);
    expect(isStaff("CUSTOMER")).toBe(false);
    expect(isStaff("SUPPORT")).toBe(true);
    expect(can(null, "orders.read")).toBe(false);
  });
});

describe("tokens and passwords", () => {
  it("generates unique random tokens and stable hashes", () => {
    const a = newToken();
    expect(a).not.toBe(newToken());
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toContain(a);
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
  it("hashes passwords with bcrypt", async () => {
    const h = await hashPassword("Demo@12345");
    expect(h).toMatch(/^\$2[aby]\$/);
    expect(await verifyPassword("Demo@12345", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
  });
  it("produces well-formed references", () => {
    expect(newOrderRef()).toMatch(/^CL-\d{6,8}-[A-Z0-9]{6}$/);
    expect(newPaymentRef()).toMatch(/^TXN-\d{6,8}-[A-Z0-9]{10}$/);
    expect(numericCode()).toMatch(/^\d{6}$/);
  });
});
