/**
 * Wipes the demo clinic «عيادة سمايل» (slug `smile`) and everything in it, then seeds it again from scripts/seed.ts.
 * For a staging service or a local machine only: it refuses anything that looks like production, and it needs
 * ALLOW_DEMO_RESET=1. It deletes by dependency order (children first), so no database privileges beyond the owner's are used.
 */
import { spawnSync } from "node:child_process";
import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const SLUG = "smile";

async function main() {
  const url = process.env.DATABASE_URL_MIGRATOR;
  if (!url) throw new Error("DATABASE_URL_MIGRATOR is not set");
  if (process.env.ALLOW_DEMO_RESET !== "1") throw new Error("set ALLOW_DEMO_RESET=1 to confirm");
  const host = new URL(url).hostname;
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(host);
  if (!isLocal && !process.env.RESET_DEMO_STAGING) throw new Error("refusing: not a local database (set RESET_DEMO_STAGING=1 only for staging)");

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [clinic] = await sql`select id from clinics where slug = ${SLUG}`;
    if (!clinic) {
      console.log("no demo clinic to delete");
    } else {
      const tables = (await sql`select distinct table_name from information_schema.columns where table_schema = 'public' and column_name = 'clinic_id'`).map((r) => r.table_name as string);
      // Foreign keys between those tables: child → parent.
      const fks = await sql`
        select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent
        from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace`;
      const set = new Set(tables);
      const parents = new Map<string, Set<string>>(tables.map((t) => [t, new Set()]));
      for (const fk of fks) {
        const child = String(fk.child).replace(/^public\./, "").replace(/"/g, "");
        const parent = String(fk.parent).replace(/^public\./, "").replace(/"/g, "");
        if (set.has(child) && set.has(parent) && child !== parent) parents.get(child)!.add(parent);
      }
      // Delete order: a table only after every table that points at it.
      const order: string[] = [];
      const left = new Set(tables);
      while (left.size > 0) {
        const ready = [...left].filter((t) => ![...left].some((o) => o !== t && parents.get(o)!.has(t)));
        if (ready.length === 0) throw new Error("foreign-key cycle between tenant tables");
        for (const t of ready) {
          order.push(t);
          left.delete(t);
        }
      }
      await sql.begin(async (tx) => {
        for (const t of order) await tx.unsafe(`delete from "${t}" where clinic_id = $1`, [clinic.id]);
        await tx`delete from clinics where id = ${clinic.id}`;
        // Demo accounts that belong to no other clinic.
        const gone = tx`select id from users where email like '%@smile.test' and id not in (select user_id from members)`;
        await tx`delete from two_factors where user_id in (${gone})`;
        await tx`delete from sessions where user_id in (${gone})`;
        await tx`delete from accounts where user_id in (${gone})`;
        await tx`delete from users where id in (${gone})`;
      });
      console.log(`deleted the demo clinic (${tables.length} tables)`);
    }
  } finally {
    await sql.end();
  }
  const seed = spawnSync("pnpm", ["db:seed"], { stdio: "inherit" });
  if (seed.status !== 0) process.exit(seed.status ?? 1);
}

main().catch((error) => {
  console.error("reset failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
