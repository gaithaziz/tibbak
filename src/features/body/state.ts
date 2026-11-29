import type { FindingKind } from "@/server/db/schema";

export type FindingEntry = {
  id: string;
  region: string;
  kind: FindingKind;
  status: "active" | "resolved";
  note: string | null;
  createdAt: Date;
};

/** The latest entry per region and kind wins; resolved ones drop out. Returns the active findings per region. */
export function activeFindings(entries: FindingEntry[]): Map<string, FindingEntry[]> {
  const latest = new Map<string, FindingEntry>();
  for (const e of [...entries].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()))
    latest.set(`${e.region}:${e.kind}`, e);
  const out = new Map<string, FindingEntry[]>();
  for (const e of latest.values()) {
    if (e.status !== "active") continue;
    out.set(e.region, [...(out.get(e.region) ?? []), e]);
  }
  return out;
}
