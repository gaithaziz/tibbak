import { describe, expect, it } from "vitest";
import { extensionFor, patientFileKey } from "./index";

describe("storage keys", () => {
  it("builds the documented key from ids and a safe extension", () => {
    expect(patientFileKey("c1", "p1", "xray", "f1", "image/jpeg")).toBe("clinics/c1/patients/p1/xray/f1.jpg");
    expect(patientFileKey("c1", "p1", "consent", "f1", "application/pdf")).toBe(
      "clinics/c1/patients/p1/consent/f1.pdf",
    );
    expect(patientFileKey("c1", "p1", "../x", "f1", "image/png")).toBe("clinics/c1/patients/p1/other/f1.png");
  });
  it("refuses types outside the allow-list", () => {
    expect(() => extensionFor("text/html")).toThrow();
    expect(() => extensionFor("image/svg+xml")).toThrow();
  });
});
