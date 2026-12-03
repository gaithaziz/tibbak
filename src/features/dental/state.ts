import { toAsciiDigits } from "@/lib/format";
import type { ToothCondition, ToothStatus } from "@/server/db/schema";

/** The conditions every clinic starts with, and their colours (meaning only: red decay, grey missing…). */
export const PRESETS: { preset: ToothCondition; colour: string }[] = [
  { preset: "decay", colour: "#C0362C" },
  { preset: "filling", colour: "#10303F" },
  { preset: "crown", colour: "#9A6B12" },
  { preset: "root_canal", colour: "#7A3E9D" },
  { preset: "implant", colour: "#2F6FB0" },
  { preset: "missing", colour: "#8A8F98" },
  { preset: "healthy", colour: "#2E7D5B" },
];
const PRESET_KEYS = new Set<string>(PRESETS.map((p) => p.preset));
export const isPreset = (key: string): key is ToothCondition => PRESET_KEYS.has(key);
const FALLBACK_COLOUR = "#8A8F98";

export type ChartEntry = {
  id: string;
  /** The tooth or area as the doctor wrote it. */
  tooth: string;
  /** Old entries only. */
  surface: string | null;
  /** A starting condition's key, or "custom". */
  condition: string;
  conditionLabel: string | null;
  colour: string | null;
  status: ToothStatus;
  note: string | null;
  createdAt: Date;
};

/** A condition's name: the name written on it, else the starting condition's translated name. */
export function conditionName(
  c: { condition?: string; preset?: string | null; conditionLabel?: string | null; name?: string | null },
  translate: (key: ToothCondition) => string,
): string {
  const label = c.conditionLabel ?? c.name;
  if (label) return label;
  const key = c.preset ?? c.condition ?? "";
  return isPreset(key) ? translate(key) : key;
}

export const entryColour = (e: { condition: string; colour: string | null }) =>
  e.colour ?? PRESETS.find((p) => p.preset === e.condition)?.colour ?? FALLBACK_COLOUR;

/** "Upper Right 6 " and "upper right 6", "١٦" and "16" are the same tooth. */
export const toothKey = (tooth: string) => toAsciiDigits(tooth).trim().replace(/\s+/g, " ").toLowerCase();

export type ToothGroup = { key: string; tooth: string; entries: ChartEntry[] };

/** The log grouped by tooth, each group newest first, the most recently touched tooth first. */
export function groupByTooth(entries: ChartEntry[]): ToothGroup[] {
  const sorted = [...entries].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const groups = new Map<string, ToothGroup>();
  for (const e of sorted) {
    const key = toothKey(e.tooth);
    const g = groups.get(key) ?? { key, tooth: e.tooth, entries: [] };
    g.entries.push(e);
    groups.set(key, g);
  }
  return [...groups.values()];
}
