import { describe, expect, it } from "vitest";
import { evaluateAmount, isExpression, normalizeAmountInput } from "./expression";

describe("evaluateAmount", () => {
  it("reads a plain amount with the currency's decimals", () => {
    expect(evaluateAmount("180", 0)).toBe(180);
    expect(evaluateAmount("12.34", 2)).toBe(1234);
    expect(evaluateAmount("12.345", 2)).toBeUndefined();
    expect(evaluateAmount("0", 0)).toBeUndefined();
    expect(evaluateAmount("", 0)).toBeUndefined();
  });

  it("adds and subtracts money terms", () => {
    expect(evaluateAmount("120 + 60", 0)).toBe(180);
    expect(evaluateAmount("120+60−30", 0)).toBe(150);
    expect(evaluateAmount("10.5 + 0.25", 2)).toBe(1075);
  });

  it("treats the right side of × and ÷ as a factor, before + and −", () => {
    expect(evaluateAmount("65 × 2 + 15", 0)).toBe(145);
    expect(evaluateAmount("350 ÷ 3", 0)).toBe(117);
    expect(evaluateAmount("9.99 * 3", 2)).toBe(2997);
  });

  it("ignores a trailing operator while typing", () => {
    expect(evaluateAmount("120 +", 0)).toBe(120);
  });

  it("rejects results that are not a positive amount", () => {
    expect(evaluateAmount("60 − 120", 0)).toBeUndefined();
    expect(evaluateAmount("5 ÷ 0", 0)).toBeUndefined();
    expect(evaluateAmount("× 5", 0)).toBeUndefined();
    expect(evaluateAmount("1.234 + 1", 2)).toBeUndefined();
  });
});

describe("amount input helpers", () => {
  it("writes ASCII operators as keypad symbols and drops other characters", () => {
    expect(normalizeAmountInput("12*3/2-1,000a")).toBe("12×3÷2−1000");
  });

  it("detects expressions", () => {
    expect(isExpression("180")).toBe(false);
    expect(isExpression("120 + 60")).toBe(true);
  });
});
