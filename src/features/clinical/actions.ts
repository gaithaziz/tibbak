"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/server/db";
import { files } from "@/server/db/schema";
import { getStaffContext } from "@/server/session";
import { isStorageConfigured, objectSize, signedDownloadUrl, signedUploadUrl } from "@/server/storage";
import {
  addNote,
  amendNote,
  authorizeDownload,
  confirmUpload,
  createOrder,
  ForbiddenError,
  requestUpload,
  reviewOrder,
  signNote,
  updateNote,
  type Actor,
} from "./service";

type Failure = { ok: false; error: "forbidden" | "signed_out" | "invalid" | "unavailable" | "unknown" };

async function run<T>(fn: (a: Actor) => Promise<T>): Promise<T | Failure> {
  const ctx = await getStaffContext();
  if (ctx.kind !== "ok") return { ok: false, error: "signed_out" };
  const a: Actor = {
    clinicId: ctx.clinic.id,
    userId: ctx.user.id,
    memberId: ctx.member.id,
    role: ctx.member.role,
  };
  try {
    return await fn(a);
  } catch (error) {
    if (error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    // No patient data in logs: only the error type.
    console.error("clinical action failed:", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "unknown" };
  }
}

const invalid = { ok: false as const, error: "invalid" as const };
const body = z.string().trim().min(1).max(10_000);

export async function addNoteAction(input: unknown) {
  const p = z.object({ patientId: z.uuid(), body }).safeParse(input);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => addNote(tx, a, p.data.patientId, p.data.body)));
}

export async function updateNoteAction(input: unknown) {
  const p = z.object({ id: z.uuid(), body }).safeParse(input);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => updateNote(tx, a, p.data.id, p.data.body)));
}

export async function signNoteAction(id: unknown) {
  const p = z.uuid().safeParse(id);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => signNote(tx, a, p.data)));
}

export async function amendNoteAction(input: unknown) {
  const p = z.object({ id: z.uuid(), body }).safeParse(input);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => amendNote(tx, a, p.data.id, p.data.body)));
}

export async function createOrderAction(input: unknown) {
  const p = z
    .object({
      patientId: z.uuid(),
      type: z.enum(["lab", "imaging", "other"]),
      name: z.string().trim().min(1).max(120),
      /** Local date `YYYY-MM-DD` or empty. */
      dueDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .or(z.literal("")),
    })
    .safeParse(input);
  if (!p.success) return invalid;
  // A due date means "by the end of that day" in Amman time.
  const dueAt = p.data.dueDate ? new Date(`${p.data.dueDate}T23:59:59+03:00`) : null;
  return run((a) =>
    withTenant(a.clinicId, (tx) =>
      createOrder(tx, a, { patientId: p.data.patientId, type: p.data.type, name: p.data.name, dueAt }),
    ),
  );
}

export async function reviewOrderAction(id: unknown) {
  const p = z.uuid().safeParse(id);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => reviewOrder(tx, a, p.data)));
}

const uploadInput = z.object({
  patientId: z.uuid(),
  orderId: z.uuid().nullish(),
  kind: z.enum(["xray", "photo", "pdf", "consent", "other"]),
  mime: z.string().max(100),
  sizeBytes: z.number().int().positive(),
  originalName: z.string().max(200).nullish(),
});

/** Step 1: permission + limits, then a short-lived signed PUT URL. */
export async function requestUploadAction(input: unknown) {
  const p = uploadInput.safeParse(input);
  if (!p.success) return invalid;
  if (!isStorageConfigured()) return { ok: false as const, error: "unavailable" as const };
  return run(async (a) => {
    const res = await withTenant(a.clinicId, (tx) => requestUpload(tx, a, p.data));
    if (!res.ok) return res;
    return {
      ok: true as const,
      fileId: res.fileId,
      uploadUrl: await signedUploadUrl(res.storageKey, p.data.mime, p.data.sizeBytes),
    };
  });
}

/** Step 2: the browser finished the PUT; verify the object really is in storage with the declared size. */
export async function confirmUploadAction(fileId: unknown) {
  const p = z.uuid().safeParse(fileId);
  if (!p.success) return invalid;
  return run(async (a) => {
    const key = await withTenant(a.clinicId, async (tx) => {
      const [row] = await tx.select({ key: files.storageKey }).from(files).where(eq(files.id, p.data));
      return row?.key ?? null;
    });
    const size = key ? await objectSize(key) : null;
    return withTenant(a.clinicId, (tx) => confirmUpload(tx, a, p.data, size));
  });
}

/** A signed GET URL (5 minutes), only after the permission check and its audit row. */
export async function downloadUrlAction(fileId: unknown) {
  const p = z.uuid().safeParse(fileId);
  if (!p.success) return invalid;
  if (!isStorageConfigured()) return { ok: false as const, error: "unavailable" as const };
  return run(async (a) => {
    const auth = await withTenant(a.clinicId, (tx) => authorizeDownload(tx, a, p.data));
    if (!auth.ok) return auth;
    return { ok: true as const, url: await signedDownloadUrl(auth.storageKey, auth.mime) };
  });
}
