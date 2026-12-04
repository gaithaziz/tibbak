import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, originOf } from "./csp";
import { PUBLIC_PATH } from "./public-paths";

describe("public paths", () => {
  it.each([
    "/login",
    "/en/login",
    "/book",
    "/en/book",
    "/book/manage/abc_DEF-123",
    "/en/book/manage/x",
    "/offline",
    "/forgot-password",
    "/en/forgot-password",
    "/set-password/abc_DEF-123",
    "/en/set-password/xyz",
    "/support/enter",
    "/en/support/enter",
  ])("%s is open to signed-out visitors", (p) => expect(PUBLIC_PATH.test(p)).toBe(true));
  it.each([
    "/",
    "/calendar",
    "/patients",
    "/en/finance",
    "/settings/booking",
    "/bookings",
    "/booking",
    "/login/x",
    "/book-x",
    "/set-password",
    "/set-password/a/b",
    "/forgot-passwords",
    "/support",
    "/support/enter/x",
  ])("%s needs a session", (p) => expect(PUBLIC_PATH.test(p)).toBe(false));
});

describe("content security policy", () => {
  const csp = contentSecurityPolicy({ storageOrigin: "https://files.example.com" });
  it("allows scripts only from us and Turnstile (inline kept for Next's own bootstrap), never eval", () => {
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toBe("script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com");
    expect(script).not.toContain("unsafe-eval");
    expect(csp).toContain("default-src 'self'");
  });
  it("locks framing, forms, plugins and base URI, and names the storage host for images and uploads", () => {
    for (const d of ["frame-ancestors 'none'", "form-action 'self'", "object-src 'none'", "base-uri 'self'"])
      expect(csp).toContain(d);
    expect(csp).toContain("img-src 'self' data: blob: https://files.example.com");
    expect(csp).toContain("connect-src 'self' https://files.example.com");
  });
  it("only adds unsafe-eval in development", () => {
    expect(contentSecurityPolicy({ dev: true })).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy({})).not.toContain("'unsafe-eval'");
  });
  it("reads an origin out of a url and tolerates junk", () => {
    expect(originOf("http://localhost:9090/bucket")).toBe("http://localhost:9090");
    expect(originOf("nope")).toBeNull();
    expect(originOf(undefined)).toBeNull();
  });
});
