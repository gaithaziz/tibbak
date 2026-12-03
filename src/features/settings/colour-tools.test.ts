import { describe, expect, it } from "vitest";
import { normaliseHex } from "./colour-tools";

describe("normaliseHex", () => {
  it("accepts 3 or 6 hex digits with or without #, and upper-cases them", () => {
    expect(normaliseHex("#1f5fbf")).toBe("#1F5FBF");
    expect(normaliseHex("1F5FBF")).toBe("#1F5FBF");
    expect(normaliseHex(" #abc ")).toBe("#AABBCC");
  });
  it("refuses anything else", () => {
    expect(normaliseHex("#1F5FB")).toBeNull();
    expect(normaliseHex("blue")).toBeNull();
    expect(normaliseHex("")).toBeNull();
  });
});
