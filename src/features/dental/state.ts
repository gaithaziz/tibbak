import type { ToothCondition, ToothStatus } from "@/server/db/schema";

export type ChartEntry = {
  id: string;
  tooth: number;
  surface: string | null;
  condition: ToothCondition;
  status: ToothStatus;
  createdAt: Date;
};

export type ToothView = {
  /** The tooth-wide finding, if any (a surface-less entry that isn't "healthy"). */
  whole: { condition: ToothCondition; status: ToothStatus } | null;
  /** Findings on single surfaces (latest per surface, "healthy" removed). */
  surfaces: { surface: string; condition: ToothCondition; status: ToothStatus }[];
};

/** Collapses the log into what each tooth looks like now: the latest entry per tooth and surface wins; healthy clears. */
export function currentChart(entries: ChartEntry[]): Map<number, ToothView> {
  const latest = new Map<string, ChartEntry>();
  const sorted = [...entries].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  for (const e of sorted) latest.set(`${e.tooth}:${e.surface ?? ""}`, e);
  const out = new Map<number, ToothView>();
  for (const e of latest.values()) {
    if (e.condition === "healthy") continue;
    const v = out.get(e.tooth) ?? { whole: null, surfaces: [] };
    if (e.surface === null) v.whole = { condition: e.condition, status: e.status };
    else v.surfaces.push({ surface: e.surface, condition: e.condition, status: e.status });
    out.set(e.tooth, v);
  }
  return out;
}

/** The tooth's headline finding for colouring: the whole-tooth one, else the first surface finding. */
export function headline(
  v: ToothView | undefined,
): { condition: ToothCondition; status: ToothStatus } | null {
  return v?.whole ?? v?.surfaces[0] ?? null;
}
