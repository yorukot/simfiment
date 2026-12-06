import { describe, expect, it } from "vitest";
import type { MonthlyDashboard } from "../../api/types";
import { activityBarHeight, activityScale, heatLevel } from "./MonthPage";

type DailySeriesPoint = MonthlyDashboard["dailySeries"][number];

function point(incomeMinor: number, expenseMinor: number): DailySeriesPoint {
  return {
    date: "2026-08-01",
    incomeMinor,
    expenseMinor,
    netMinor: incomeMinor - expenseMinor,
  };
}

describe("monthly activity scale", () => {
  it("keeps a linear scale when the values are in a comparable range", () => {
    const scale = activityScale([point(100, 50), point(20, 0)]);

    expect(scale).toEqual({ ceiling: 100, isTruncated: false });
    expect(activityBarHeight(50, scale)).toBe(50);
    expect(activityBarHeight(0, scale)).toBe(2);
  });

  it("truncates an extreme maximum so the other values remain distinguishable", () => {
    const scale = activityScale([point(10_000, 500), point(100, 0)]);

    expect(scale.isTruncated).toBe(true);
    expect(activityBarHeight(10_000, scale)).toBe(100);
    expect(activityBarHeight(500, scale)).toBeCloseTo(70);
    expect(activityBarHeight(100, scale)).toBeCloseTo(14);
  });
});

describe("heatLevel", () => {
  it("steps against the daily allowance at 60, 90, 120 and 160 percent", () => {
    expect(heatLevel(0, 500, true)).toBe(0);
    expect(heatLevel(290, 500, true)).toBe(0);
    expect(heatLevel(420, 500, true)).toBe(1);
    expect(heatLevel(520, 500, true)).toBe(2);
    expect(heatLevel(690, 500, true)).toBe(3);
    expect(heatLevel(960, 500, true)).toBe(4);
  });

  it("splits the largest day into quarters without a budget", () => {
    expect(heatLevel(0, 1000, false)).toBe(0);
    expect(heatLevel(10, 1000, false)).toBe(1);
    expect(heatLevel(600, 1000, false)).toBe(3);
    expect(heatLevel(1000, 1000, false)).toBe(4);
  });
});
