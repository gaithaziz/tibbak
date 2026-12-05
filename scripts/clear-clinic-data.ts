/**
 * Clears one clinic's working data and keeps its setup and logins (docs/RUNBOOK.md › Clearing a clinic's data).
 * For a test clinic that should start clean: patients and everything recorded about them, appointments, bills,
 * payments, cash boxes, expenses, debts, messages, files and the audit log are DELETED for good. Kept: the clinic and
 * its settings, branches, staff (members, accounts, passwords, two-step), roles, services, rooms, dental conditions,
 * the exercise library, file folders, share rates, recurring bills, subscription payments, support grants and the
 * WhatsApp connection. One audit row records the clear.
 *
 * Uploaded files stay in object storage (this script has no storage access); with their rows gone nothing links to
 * them and the clinic's storage use counts from zero.
 *
 *   pnpm exec tsx scripts/clear-clinic-data.ts <slug>        (local; CLEAR_CLINIC_CONFIRM=<slug> is required)
 *
 * Production runs only through the "Clear clinic data" GitHub workflow (CLEAR_CLINIC_PRODUCTION=1).
 */
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { createDb } from "../src/server/db";
import { uuidv7 } from "../src/server/db/uuid";
import { deleteClinicRows, tenantTablesInDeleteOrder } from "./lib/tenant-tables";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

/** Setup and platform tables that are kept. Every other table with a clinic_id is emptied for the clinic. */
const KEEP = new Set([
  "branches",
  "clinic_roles",
  "members",
  "services",
  "rooms",
  "dental_conditions",
  "exercises",
  "file_folders",
  "practitioner_shares",
  "recurring_expenses",
  "subscription_payments",
  "support_grants",
  "whatsapp_connections",
]);

async function main() {
  const slug = process.argv[2]?.trim().toLowerCase();
  if (!slug || !/^[a-z0-9-]{1,40}$/.test(slug)) throw new Error("usage: clear-clinic-data.ts <slug>");
  if (process.env.CLEAR_CLINIC_CONFIRM !== slug)
    throw new Error(`refusing: set CLEAR_CLINIC_CONFIRM=${slug} to confirm`);
  const url = process.env.DATABASE_URL_MIGRATOR;
  if (!url) throw new Error("DATABASE_URL_MIGRATOR is not set");
  const local = ["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname);
  if (!local && process.env.CLEAR_CLINIC_PRODUCTION !== "1")
    throw new Error("refusing: not a local database (production uses the GitHub workflow)");

  const db = createDb(url, { max: 1 });
  try {
    const [clinic] = await db.execute<{ id: string }>(sql`select id from clinics where slug = ${slug}`);
    if (!clinic) throw new Error(`no clinic with the address ${slug}`);
    const { order, parents } = await tenantTablesInDeleteOrder(db);
    const clear = order.filter((t) => !KEEP.has(t));
    // A kept table may not point at a cleared one, or its rows would block (or lose) the delete.
    for (const t of KEEP)
      for (const p of parents.get(t) ?? [])
        if (!KEEP.has(p)) throw new Error(`kept table ${t} points at cleared table ${p}: update KEEP first`);

    const counts = await db.transaction(async (tx) => {
      const c = await deleteClinicRows(tx, clear, [clinic.id]);
      const total = Object.values(c).reduce((s, n) => s + n, 0);
      await tx.execute(sql`
        insert into audit_log (id, clinic_id, actor_user_id, actor_role, action, entity, entity_id, reason)
        values (${uuidv7()}, ${clinic.id}, 'system', 'platform_admin', 'clinic.data_cleared', 'clinic', ${clinic.id},
                ${`${total} rows from ${clear.length} tables; setup and logins kept`})`);
      return c;
    });
    // Table names and counts only: nothing about any patient.
    for (const [t, n] of Object.entries(counts)) if (n) console.log(`${t}: ${n}`);
    console.log(`cleared ${slug}`);
  } finally {
    await db.$client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
