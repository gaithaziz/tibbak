import { describe, expect, it } from "vitest";
import { conditionName, entryColour, groupByTooth, toothKey, type ChartEntry } from "./state";

let n = 0;
const e = (tooth: string, condition = "decay", extra: Partial<ChartEntry> = {}): ChartEntry => ({
  id: String(n),
  tooth,
  surface: null,
  condition,
  conditionLabel: null,
  colour: null,
  status: "existing",
  note: null,
  createdAt: new Date(2030, 0, 1, 0, 0, n++),
  ...extra,
});

describe("dental record", () => {
  it("one tooth however it is typed", () => {
    expect(toothKey("  Upper  Right 6 ")).toBe("upper right 6");
    expect(toothKey("١٦")).toBe("16");
  });

  it("groups by tooth, newest tooth and newest entry first", () => {
    const log = [e("16"), e("26"), e("١٦", "filling")];
    const groups = groupByTooth(log);
    expect(groups.map((g) => g.key)).toEqual(["16", "26"]);
    expect(groups[0].tooth).toBe("١٦");
    expect(groups[0].entries.map((x) => x.condition)).toEqual(["filling", "decay"]);
  });

  it("names and colours: the written name wins, else the starting condition's", () => {
    const t = (k: string) => `t:${k}`;
    expect(conditionName(e("1"), t)).toBe("t:decay");
    expect(conditionName(e("1", "custom", { conditionLabel: "Veneer" }), t)).toBe("Veneer");
    expect(conditionName({ preset: "crown", name: null }, t)).toBe("t:crown");
    expect(entryColour(e("1"))).toBe("#C0362C");
    expect(entryColour(e("1", "custom", { colour: "#112233" }))).toBe("#112233");
  });
});
