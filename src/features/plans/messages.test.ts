import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

// Regression: the subscription "Plans" strings once replaced the treatment-plan strings, and the
// plan tab showed raw keys like "Plans.newPlan". Every key the tab uses must exist in both languages.
const files = ["plans-tab.tsx", "plan-controls.tsx"].map((f) => readFileSync(join(__dirname, f), "utf8"));
const used = new Set(files.flatMap((src) => [...src.matchAll(/\bt\("([\w.]+)"/g)].map((m) => m[1])));

function has(tree: unknown, path: string): boolean {
  return (
    path.split(".").reduce<unknown>((node, k) => (node as Record<string, unknown>)?.[k], tree) !== undefined
  );
}

describe("treatment plan messages", () => {
  it.each([
    ["ar", ar],
    ["en", en],
  ])("%s has every key the plan tab uses", (_, messages) => {
    const ns = (messages as Record<string, unknown>).TreatmentPlans;
    const missing = [...used].filter((k) => !has(ns, k) && !has((ns as Record<string, unknown>)?.errors, k));
    expect(used.size).toBeGreaterThan(10);
    expect(missing).toEqual([]);
  });
});
