import { describe, expect, it } from "vitest";
import { createPatientSchema, fieldErrors } from "./schemas";

const base = { nameAr: "مريض", phone: "٠٧٩١٢٣٤٥٦٧", dataConsent: true };

describe("createPatientSchema", () => {
  it("normalises Arabic-Indic phone digits to E.164", () => {
    expect(createPatientSchema.parse(base).phone).toBe("+962791234567");
  });

  it("requires consent, a valid phone and a name", () => {
    const r = createPatientSchema.safeParse({ nameAr: "م", phone: "123", dataConsent: false });
    expect(r.success).toBe(false);
    if (!r.success)
      expect(Object.keys(fieldErrors(r.error)).sort()).toEqual(["dataConsent", "nameAr", "phone"]);
  });

  it("rejects a future date of birth and dedupes tags", () => {
    expect(createPatientSchema.safeParse({ ...base, dob: "2999-01-01" }).success).toBe(false);
    expect(createPatientSchema.parse({ ...base, allergies: ["أ", "أ", " ب "] }).allergies).toEqual([
      "أ",
      "ب",
    ]);
  });
});
