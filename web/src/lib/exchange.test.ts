import { describe, expect, it } from "vitest";
import { convertMinor, isValidRate, normalizeRateInput } from "./exchange";
import { MAX_AMOUNT_MINOR } from "./money";

describe("exchange helpers", () => {
  it("validates rates like the server", () => {
    for (const value of ["1", "0.2105", "31.5", "0.000000000001", "999999999.123456789012"])
      expect(isValidRate(value)).toBe(true);
    for (const value of [
      "",
      "0",
      "0.0",
      "-1",
      "01",
      "1.",
      ".5",
      "1e-5",
      "1000000000",
      "0.0000000000001",
    ])
      expect(isValidRate(value)).toBe(false);
  });

  it("converts with the same rounding as the server", () => {
    // These vectors mirror internal/domain/exchange_test.go.
    expect(convertMinor(1200, 0, "0.2105", 0)).toBe(253);
    expect(convertMinor(1000, 0, "0.2105", 0)).toBe(211);
    expect(convertMinor(1000, 0, "0.2104", 0)).toBe(210);
    expect(convertMinor(1234, 2, "32.5", 0)).toBe(401);
    expect(convertMinor(1000, 0, "0.0307", 2)).toBe(3070);
    expect(convertMinor(1500, 3, "105.6", 0)).toBe(158);
    expect(convertMinor(10000, 0, "0.00203", 3)).toBe(20300);
  });

  it("rejects conversions outside the amount range", () => {
    expect(convertMinor(1, 0, "0.2", 0)).toBeUndefined();
    expect(convertMinor(MAX_AMOUNT_MINOR, 0, "2", 0)).toBeUndefined();
    expect(convertMinor(100, 0, "abc", 0)).toBeUndefined();
  });

  it("normalizes typed rates", () => {
    expect(normalizeRateInput("0,21a05")).toBe("0.2105");
    expect(normalizeRateInput("1.2.3")).toBe("1.23");
  });
});
