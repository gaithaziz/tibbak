import { captureError } from "@/server/monitoring";
import PgBoss from "pg-boss";
import { buildExport } from "@/features/export/job";
import { runClinicLifecycle } from "@/features/admin/lifecycle-job";
import { buildRemindersForAllClinics } from "@/features/reminders/service";
import { addDays, dateKeyOf } from "@/lib/tz";
import { db } from "@/server/db";
import { getEnv } from "@/server/env";

/**
 * Background jobs run inside the web process (docs/ARCHITECTURE.md › Jobs): pg-boss on the same
 * Postgres. Its tables are created by a migration (0012_pgboss.sql), so the app role needs no
 * schema-creation rights. Jobs carry no patient data, only clinic or record ids.
 */

export const QUEUES = {
  dailyReminders: "reminders.daily",
  lifecycle: "clinic.lifecycle",
  dataExport: "clinic.export",
} as const;

const g = globalThis as unknown as { __tebbakBoss?: Promise<PgBoss> };

/** Starts pg-boss once per process (dev reloads reuse it). Failures are logged, never thrown into the web app. */
export function startJobs(): Promise<PgBoss> {
  g.__tebbakBoss ??= (async () => {
    const boss = new PgBoss({
      connectionString: getEnv().DATABASE_URL,
      schema: "pgboss",
      migrate: false, // schema comes from drizzle/0012_pgboss.sql
      max: 2,
    });
    boss.on("error", (error) => {
      console.error("pg-boss error:", error.name);
      captureError(error, "jobs.pgboss");
    });
    await boss.start();

    await boss.createQueue(QUEUES.dailyReminders);
    // Tomorrow's reminder list is built every day at 16:00 Amman time.
    await boss.schedule(QUEUES.dailyReminders, "0 16 * * *", {}, { tz: "Asia/Amman" });
    await boss.work(QUEUES.dailyReminders, async () => {
      const tomorrow = addDays(dateKeyOf(new Date()), 1);
      await buildRemindersForAllClinics(db(), tomorrow);
    });

    await boss.createQueue(QUEUES.lifecycle);
    // Clinic statuses follow their dates every night at 03:00 Amman time.
    await boss.schedule(QUEUES.lifecycle, "0 3 * * *", {}, { tz: "Asia/Amman" });
    await boss.work(QUEUES.lifecycle, async () => {
      await runClinicLifecycle();
    });

    // A clinic asked for its data: build the ZIP parts. The job carries ids only.
    await boss.createQueue(QUEUES.dataExport);
    await boss.work(QUEUES.dataExport, async (jobs) => {
      for (const job of jobs) {
        const { clinicId, exportId } = job.data as { clinicId: string; exportId: string };
        await buildExport(db(), clinicId, exportId);
      }
    });
    return boss;
  })().catch((error) => {
    g.__tebbakBoss = undefined;
    throw error;
  });
  return g.__tebbakBoss;
}
