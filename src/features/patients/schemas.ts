import { z } from "zod";
import { normalizePhone } from "@/lib/format";

/**
 * Patient input, validated at the server-action boundary. Error messages are translation keys
 * under `Patients.errors` (the client shows them next to the field).
 */
const tags = z
  .array(z.string().trim().min(1).max(60))
  .max(20)
  .transform((list) => [...new Set(list)]);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const patientFields = {
  nameAr: z.string().trim().min(2, "nameRequired").max(120),
  nameEn: optionalText(120),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const e164 = normalizePhone(v);
      if (!e164) ctx.addIssue({ code: "custom", message: "phoneInvalid" });
      return e164 ?? "";
    }),
  sex: z
    .enum(["male", "female"])
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  dob: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null)
    .refine(
      (v) => v === null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= new Date().toISOString().slice(0, 10)),
      {
        message: "dobInvalid",
      },
    ),
  allergies: tags.default([]),
  conditions: tags.default([]),
  medications: tags.default([]),
  insurance: optionalText(120),
  emergencyName: optionalText(120),
  /** Optional; a number given must be a valid Jordanian or international phone. */
  emergencyPhone: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const e164 = normalizePhone(v);
      if (!e164) ctx.addIssue({ code: "custom", message: "phoneInvalid" });
      return e164;
    }),
  emergencyRelation: optionalText(40),
  whatsappOptIn: z.boolean().default(false),
  /** The treating doctor; `undefined` leaves it as it is, `null` clears it. Checked to be a practitioner by the service. */
  treatingMemberId: z.uuid().nullable().optional(),
};

export const createPatientSchema = z.object({
  ...patientFields,
  dataConsent: z.literal(true, { error: "consentRequired" }),
});

export const updatePatientSchema = z.object({
  id: z.uuid(),
  ...patientFields,
});

export type CreatePatientInput = z.input<typeof createPatientSchema>;
export type UpdatePatientInput = z.input<typeof updatePatientSchema>;
export type ValidPatient = z.output<typeof createPatientSchema>;

/** First error code per field, for the form. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
