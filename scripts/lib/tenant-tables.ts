import { sql } from "drizzle-orm";
import type { Db, Tx } from "../../src/server/db";

/**
 * Every table with a `clinic_id`, ordered so that a table comes before every table it points at: deleting in this
 * order never breaks a foreign key. Read from the live schema, so new tables are included without a code change.
 */
export async function tenantTablesInDeleteOrder(
  db: Db,
): Promise<{ order: string[]; parents: Map<string, Set<string>> }> {
  const tables = (
    await db.execute<{ t: string }>(
      sql`select distinct table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'clinic_id'`,
    )
  ).map((r) => r.t);
  const fks = await db.execute<{ child: string; parent: string }>(
    sql`select conrelid::regclass::text as child, confrelid::regclass::text as parent from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace`,
  );
  const set = new Set(tables);
  const parents = new Map(tables.map((t) => [t, new Set<string>()]));
  const bare = (x: string) => x.replace(/^public\./, "").replace(/"/g, "");
  for (const fk of fks)
    if (set.has(bare(fk.child)) && set.has(bare(fk.parent)) && fk.child !== fk.parent)
      parents.get(bare(fk.child))!.add(bare(fk.parent));
  const order: string[] = [];
  const left = new Set(tables);
  while (left.size) {
    const ready = [...left].filter((t) => ![...left].some((o) => o !== t && parents.get(o)!.has(t)));
    if (!ready.length) throw new Error("foreign-key cycle between tenant tables");
    for (const t of ready) {
      order.push(t);
      left.delete(t);
    }
  }
  return { order, parents };
}

/**
 * Deletes the clinics' rows from the given tables (already in delete order). Signed notes and forms are locked by
 * triggers, so each table's user triggers are switched off around its delete; that needs only the owner role (Neon has
 * no superuser) and is undone in the same transaction.
 */
export async function deleteClinicRows(
  tx: Tx,
  tables: string[],
  clinicIds: string[],
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const t of tables) {
    await tx.execute(sql`alter table ${sql.identifier(t)} disable trigger user`);
    const res = await tx.execute(sql`delete from ${sql.identifier(t)} where clinic_id in ${clinicIds}`);
    await tx.execute(sql`alter table ${sql.identifier(t)} enable trigger user`);
    counts[t] = (res as unknown as { count?: number }).count ?? 0;
  }
  return counts;
}
