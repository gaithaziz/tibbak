import { describe, expect, it } from "vitest";
import { paletteFromPixels } from "./logo-palette";

/** n pixels of one RGBA colour. */
const px = (n: number, r: number, g: number, b: number, a = 255) =>
  Array.from({ length: n }, () => [r, g, b, a]).flat();

describe("paletteFromPixels", () => {
  it("returns the logo's colours, biggest first, ignoring white, transparent and black", () => {
    const data = [
      ...px(500, 255, 255, 255), // background
      ...px(300, 0, 0, 0, 0), // transparent
      ...px(80, 5, 5, 5), // outline
      ...px(200, 15, 94, 88), // teal
      ...px(60, 220, 120, 30), // orange
    ];
    expect(paletteFromPixels(data)).toEqual(["#0F5E58", "#DC781E"]);
  });

  it("skips a colour too close to one already chosen", () => {
    const data = [...px(100, 30, 90, 200), ...px(90, 34, 94, 206), ...px(50, 200, 40, 40)];
    expect(paletteFromPixels(data)).toHaveLength(2);
  });

  it("offers the darkest grey for a logo without colour, and nothing for a blank one", () => {
    expect(
      paletteFromPixels([...px(100, 255, 255, 255), ...px(50, 60, 60, 60), ...px(50, 150, 150, 150)]),
    ).toEqual(["#3C3C3C"]);
    expect(paletteFromPixels(px(100, 255, 255, 255))).toEqual([]);
  });

  it("stops at the requested count", () => {
    const data = [...px(10, 200, 0, 0), ...px(9, 0, 200, 0), ...px(8, 0, 0, 200), ...px(7, 200, 200, 0)];
    expect(paletteFromPixels(data, 2)).toHaveLength(2);
  });

  it("drops the blended edge shades of a shape", () => {
    const data = [
      ...px(1000, 255, 255, 255),
      ...px(500, 192, 57, 43),
      ...px(12, 224, 150, 140),
      ...px(10, 210, 110, 100),
    ];
    expect(paletteFromPixels(data)).toEqual(["#C0392B"]);
  });
});
