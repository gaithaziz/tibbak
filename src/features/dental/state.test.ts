import { describe, expect, it } from "vitest";
import { isPrimary, isValidTooth } from "./fdi";
import { currentChart, headline, type ChartEntry } from "./state";

let n = 0;
const e = (
  tooth: number,
  surface: string | null,
  condition: ChartEntry["condition"],
  status: ChartEntry["status"] = "existing",
): ChartEntry => ({
  id: String(n),
  tooth,
  surface,
  condition,
  status,
  createdAt: new Date(2030, 0, 1, 0, 0, n++),
});

describe("FDI", () => {
  it("knows permanent and primary teeth and nothing else", () => {
    for (const t of [11, 18, 21, 28, 31, 38, 41, 48, 51, 55, 61, 65, 71, 75, 81, 85])
      expect(isValidTooth(t)).toBe(true);
    for (const t of [0, 10, 19, 29, 39, 49, 56, 66, 76, 86, 99, 111]) expect(isValidTooth(t)).toBe(false);
    expect(isPrimary(55)).toBe(true);
    expect(isPrimary(16)).toBe(false);
  });
});

describe("currentChart", () => {
  it("the latest entry per tooth and surface wins, and healthy clears it", () => {
    const view = currentChart([
      e(16, "o", "decay", "existing"),
      e(16, "o", "filling", "done"),
      e(26, null, "missing"),
      e(36, "m", "decay"),
      e(36, "m", "healthy"),
    ]);
    expect(view.get(16)?.surfaces).toEqual([{ surface: "o", condition: "filling", status: "done" }]);
    expect(view.get(26)?.whole).toEqual({ condition: "missing", status: "existing" });
    expect(view.has(36)).toBe(false);
  });
  it("headline prefers the whole-tooth finding", () => {
    const view = currentChart([e(16, "o", "decay"), e(16, null, "crown", "planned")]);
    expect(headline(view.get(16))).toEqual({ condition: "crown", status: "planned" });
    expect(headline(undefined)).toBeNull();
  });
});
