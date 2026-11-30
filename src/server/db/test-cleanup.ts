import { sql } from "drizzle-orm";
import type { Db } from "./index";

/**
 * Test teardown: removes clinics and everything that belongs to them, children first, so a test never has to
 * list every table (new tenant tables are picked up automatically). Uses the owner connection; never for app code.
 */
export async function purgeClinics(owner: Db, clinicIds: string[]): Promise<void> {
  if (clinicIds.length === 0) return;
  const tables = (
    await owner.execute<{ table_name: string }>(
      sql`select distinct table_name from information_schema.columns where table_schema = 'public' and column_name = 'clinic_id' and table_name <> 'clinics'`,
    )
  ).map((r) => r.table_name);
  const fks = await owner.execute<{ child: string; parent: string }>(
    sql`select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent
        from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace`,
  );
  const clean = (n: string) => n.replace(/^public\./, "").replace(/"/g, "");
  const set = new Set(tables);
  const parents = new Map<string, Set<string>>(tables.map((t) => [t, new Set()]));
  for (const fk of fks) {
    const child = clean(fk.child);
    const parent = clean(fk.parent);
    if (set.has(child) && set.has(parent) && child !== parent) parents.get(child)!.add(parent);
  }
  const left = new Set(tables);
  const ids = sql.join(
    clinicIds.map((id) => sql`${id}`),
    sql`, `,
  );
  while (left.size > 0) {
    const ready = [...left].filter((t) => ![...left].some((o) => o !== t && parents.get(o)!.has(t)));
    if (ready.length === 0) throw new Error("foreign-key cycle between tenant tables");
    for (const t of ready) {
      await owner.execute(sql`delete from ${sql.identifier(t)} where clinic_id in (${ids})`);
      left.delete(t);
    }
  }
  await owner.execute(sql`delete from clinics where id in (${ids})`);
}
