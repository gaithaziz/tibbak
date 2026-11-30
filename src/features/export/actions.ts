"use server";

import { z } from "zod";
import { startJobs, QUEUES } from "@/server/jobs";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { dataExports } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { isStorageConfigured, signedAttachmentUrl } from "@/server/storage";
import { authorizeExportPart, requestExport } from "./service";

export async function requestExportAction() {
  if (!isStorageConfigured()) return { ok: false as const, error: "unavailable" as const };
  return runStaff(
    "export",
    async (a) => {
      const res = await withTenant(a.clinicId, (tx) => requestExport(tx, a));
      if (!res.ok) return res;
      try {
        const boss = await startJobs();
        await boss.send(QUEUES.dataExport, { clinicId: a.clinicId, exportId: res.id });
      } catch {
        await withTenant(a.clinicId, (tx) =>
          tx
            .update(dataExports)
            .set({ status: "failed", error: "queue_failed" })
            .where(eq(dataExports.id, res.id)),
        );
        return { ok: false as const, error: "unknown" as const };
      }
      return res;
    },
    { write: false, noSupport: true },
  );
}

/** A signed download link (5 minutes) for one part, after the permission check, expiry check and audit row. */
export async function exportUrlAction(raw: unknown) {
  const p = z.object({ id: z.uuid(), part: z.number().int().min(1).max(500) }).safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  if (!isStorageConfigured()) return { ok: false as const, error: "unavailable" as const };
  return runStaff(
    "export",
    async (a) => {
      const auth = await withTenant(a.clinicId, (tx) => authorizeExportPart(tx, a, p.data.id, p.data.part));
      if (!auth.ok) return auth;
      return { ok: true as const, url: await signedAttachmentUrl(auth.key, auth.filename) };
    },
    { write: false, noSupport: true },
  );
}
