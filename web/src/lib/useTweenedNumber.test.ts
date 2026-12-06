import { describe, expect, it } from "vitest";
import { easeOutCubic, tweenValue } from "./useTweenedNumber";

describe("tweenValue", () => {
  it("starts at the old value and lands exactly on the new one", () => {
    expect(tweenValue(100, 580, 0)).toBe(100);
    expect(tweenValue(100, 580, 1)).toBe(580);
    expect(tweenValue(580, -120, 1)).toBe(-120);
  });

  it("eases out, covering most of the distance early", () => {
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875);
    expect(tweenValue(0, 1000, 0.5)).toBe(875);
  });

  it("clamps progress outside 0–1", () => {
    expect(tweenValue(0, 10, -1)).toBe(0);
    expect(tweenValue(0, 10, 2)).toBe(10);
  });
});
