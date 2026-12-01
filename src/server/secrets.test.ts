import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./secrets";

const key = () => randomBytes(32).toString("base64");

describe("secrets", () => {
  it("round-trips, with a different ciphertext each time and no plain text inside", () => {
    const k = key();
    const a = encryptSecret("EAAB-token-123", k);
    const b = encryptSecret("EAAB-token-123", k);
    expect(a).not.toBe(b);
    expect(a).not.toContain("EAAB");
    expect(decryptSecret(a, k)).toBe("EAAB-token-123");
    expect(decryptSecret(b, k)).toBe("EAAB-token-123");
  });

  it("refuses the wrong key, a changed value and a bad key length", () => {
    const k = key();
    const stored = encryptSecret("secret", k);
    expect(() => decryptSecret(stored, key())).toThrow();
    const [v, n, t, d] = stored.split(".");
    expect(() =>
      decryptSecret([v, n, t, d.slice(0, -2) + (d.endsWith("AA") ? "BB" : "AA")].join("."), k),
    ).toThrow();
    expect(() => decryptSecret("nonsense", k)).toThrow();
    expect(() => encryptSecret("x", "c2hvcnQ=")).toThrow();
  });
});
