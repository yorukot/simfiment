import { describe, expect, it } from "vitest";
import { chipRowsFor, chipRowsWidth, wrapChips } from "./useChipRows";

describe("category chip rows", () => {
  it("uses as many rows as the spare height allows, from one to three", () => {
    expect(chipRowsFor(-20, 48)).toBe(1);
    expect(chipRowsFor(40, 48)).toBe(1);
    expect(chipRowsFor(50, 48)).toBe(2);
    expect(chipRowsFor(160, 48)).toBe(3);
    expect(chipRowsFor(400, 48)).toBe(3);
  });

  it("wraps chips left to right", () => {
    expect(wrapChips([80, 80, 80], 170, 8)).toEqual({ rows: 2, widest: 168 });
    expect(wrapChips([80, 80, 80], 300, 8)).toEqual({ rows: 1, widest: 256 });
  });

  it("keeps one row when the chips fit or only one row has room", () => {
    expect(chipRowsWidth([80, 80, 80], 350, 3, 8)).toBeUndefined();
    expect(chipRowsWidth([80, 80, 80, 80, 80], 350, 1, 8)).toBeUndefined();
  });

  it("wraps within the visible width when the rows are enough", () => {
    const width = chipRowsWidth([80, 80, 80, 80, 80, 80], 350, 3, 8);
    expect(width).toBeLessThanOrEqual(350);
    expect(wrapChips([80, 80, 80, 80, 80, 80], width!, 8).rows).toBe(2);
  });

  it("scrolls sideways when even three rows are not enough", () => {
    const widths = Array.from({ length: 16 }, () => 90);
    const width = chipRowsWidth(widths, 350, 3, 8)!;
    expect(width).toBeGreaterThan(350);
    expect(wrapChips(widths, width, 8).rows).toBe(3);
  });
});
