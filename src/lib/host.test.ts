import { describe, expect, it } from "vitest";
import { isValidClinicSlug, parseHost } from "./host";

describe("parseHost", () => {
  const base = "tebbak.online";

  it("resolves clinic subdomains", () => {
    expect(parseHost("smile.tebbak.online", base)).toEqual({ kind: "clinic", slug: "smile" });
    expect(parseHost("Smile.Tebbak.Online", base)).toEqual({ kind: "clinic", slug: "smile" });
    expect(parseHost("al-shifa.tebbak.online:443", base)).toEqual({ kind: "clinic", slug: "al-shifa" });
  });

  it("resolves admin and root", () => {
    expect(parseHost("admin.tebbak.online", base)).toEqual({ kind: "admin" });
    expect(parseHost("tebbak.online", base)).toEqual({ kind: "root" });
    expect(parseHost("www.tebbak.online", base)).toEqual({ kind: "root" });
  });

  it("rejects other hosts, nested and reserved subdomains", () => {
    expect(parseHost("evil.com", base)).toEqual({ kind: "unknown" });
    expect(parseHost("smile.tebbak.online.evil.com", base)).toEqual({ kind: "unknown" });
    expect(parseHost("a.b.tebbak.online", base)).toEqual({ kind: "unknown" });
    expect(parseHost("api.tebbak.online", base)).toEqual({ kind: "unknown" });
    expect(parseHost(null, base)).toEqual({ kind: "unknown" });
  });

  it("works on localhost with a port", () => {
    expect(parseHost("smile.localhost:3000", "localhost:3000")).toEqual({ kind: "clinic", slug: "smile" });
    expect(parseHost("localhost:3000", "localhost:3000")).toEqual({ kind: "root" });
  });
});

describe("isValidClinicSlug", () => {
  it("accepts short lowercase slugs with hyphens", () => {
    expect(isValidClinicSlug("smile")).toBe(true);
    expect(isValidClinicSlug("dr-heba-2")).toBe(true);
  });

  it("rejects bad shapes and reserved words", () => {
    expect(isValidClinicSlug("-smile")).toBe(false);
    expect(isValidClinicSlug("smile_clinic")).toBe(false);
    expect(isValidClinicSlug("admin")).toBe(false);
  });
});

describe("clinicOrigin", () => {
  it("uses http on localhost and https elsewhere", async () => {
    const { clinicOrigin } = await import("./host");
    expect(clinicOrigin("smile", "localhost:3000")).toBe("http://smile.localhost:3000");
    expect(clinicOrigin("smile", "tebbak.online")).toBe("https://smile.tebbak.online");
    expect(clinicOrigin("al-shifa", "Staging.Tebbak.Online")).toBe("https://al-shifa.staging.tebbak.online");
  });
});
