import type { ToothCondition, ToothStatus } from "@/server/db/schema";

/** How a tooth is drawn: treated = ink fill, planned = amber outline, a problem (decay) = red outline, missing = faded. */
export function toothClass(f: { condition: ToothCondition; status: ToothStatus } | null): string {
  if (!f) return "border-line bg-surface text-ink";
  if (f.condition === "missing") return "border-line-strong bg-surface-2 text-faint";
  if (f.status === "planned") return "border-amber-segment bg-amber-bg text-amber-text";
  if (f.condition === "decay") return "border-red-fill bg-red-bg text-red-text";
  return "border-ink bg-ink text-white";
}
