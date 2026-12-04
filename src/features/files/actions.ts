"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { FolderRuleError, moveFile, moveFolder, saveFolder, setFolderHidden } from "./folders";

const invalid = { ok: false as const, error: "invalid" as const };

/** Settings › File folders: add (no id) or rename. Owner only (checked in the service). */
export async function saveFolderAction(input: unknown) {
  const p = z.object({ id: z.uuid().optional(), name: z.string().max(80) }).safeParse(input);
  if (!p.success) return invalid;
  return runStaff("files", (a) => withTenant(a.clinicId, (tx) => saveFolder(tx, a, p.data)));
}

export async function setFolderHiddenAction(input: unknown) {
  const p = z.object({ id: z.uuid(), hidden: z.boolean() }).safeParse(input);
  if (!p.success) return invalid;
  return runStaff("files", async (a) => {
    try {
      return await withTenant(a.clinicId, (tx) => setFolderHidden(tx, a, p.data.id, p.data.hidden));
    } catch (e) {
      if (e instanceof FolderRuleError) return { ok: false as const, error: "last_folder" as const };
      throw e;
    }
  });
}

export async function moveFolderAction(input: unknown) {
  const p = z.object({ id: z.uuid(), dir: z.enum(["up", "down"]) }).safeParse(input);
  if (!p.success) return invalid;
  return runStaff("files", (a) => withTenant(a.clinicId, (tx) => moveFolder(tx, a, p.data.id, p.data.dir)));
}

/** Files tab: put a patient's file in another folder. */
export async function moveFileAction(input: unknown) {
  const p = z.object({ fileId: z.uuid(), folderId: z.uuid() }).safeParse(input);
  if (!p.success) return invalid;
  return runStaff("files", (a) =>
    withTenant(a.clinicId, (tx) => moveFile(tx, a, p.data.fileId, p.data.folderId)),
  );
}
