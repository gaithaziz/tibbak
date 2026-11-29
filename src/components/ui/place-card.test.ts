import { describe, expect, it } from "vitest";
import { placeCard } from "./place-card";

const viewport = { width: 1000, height: 700 };
const card = { width: 320, height: 200 };

describe("placeCard", () => {
  it("centres under the trigger when there is room", () => {
    expect(placeCard({ top: 100, left: 400, width: 100, height: 40 }, card, viewport)).toEqual({
      top: 148,
      left: 290,
    });
  });
  it("flips above near the bottom edge", () => {
    expect(placeCard({ top: 600, left: 400, width: 100, height: 40 }, card, viewport).top).toBe(392);
  });
  it("stays below when there is no room above either", () => {
    const { top } = placeCard(
      { top: 150, left: 400, width: 100, height: 40 },
      { width: 320, height: 600 },
      { width: 1000, height: 700 },
    );
    expect(top).toBe(198);
  });
  it("is clamped inside the viewport on both sides", () => {
    expect(placeCard({ top: 100, left: 0, width: 40, height: 40 }, card, viewport).left).toBe(8);
    expect(placeCard({ top: 100, left: 980, width: 40, height: 40 }, card, viewport).left).toBe(672);
  });
  it("fits a card wider than a phone screen by hugging the margin", () => {
    expect(
      placeCard(
        { top: 100, left: 100, width: 40, height: 40 },
        { width: 400, height: 100 },
        { width: 375, height: 800 },
      ).left,
    ).toBe(8);
  });
});
