import { describe, expect, it } from "vitest";
import { completeCategory, parseQuickEntry } from "./quickEntry";

const categories = [
  { id: 1, name: "飲食" },
  { id: 2, name: "交通" },
  { id: 3, name: "Coffee" },
  { id: 4, name: "Coworking" },
];

describe("parseQuickEntry", () => {
  it("reads title, amount and category in any order", () => {
    expect(parseQuickEntry("牛肉麵 180 #飲食", 0, categories)).toMatchObject({
      title: "牛肉麵",
      amountMinor: 180,
      category: { id: 1 },
    });
    expect(parseQuickEntry("#交通 15", 0, categories)).toMatchObject({
      title: "",
      amountMinor: 15,
      category: { id: 2 },
    });
  });

  it("accepts a calculation and the currency's decimals", () => {
    expect(parseQuickEntry("lunch 120+60", 0, categories).amountMinor).toBe(180);
    expect(parseQuickEntry("latte 4.50 #coffee", 2, categories)).toMatchObject({
      amountMinor: 450,
      category: { id: 3 },
    });
  });

  it("matches a category by unique prefix and lists ambiguous ones", () => {
    expect(parseQuickEntry("x 1 #cof", 0, categories).category?.id).toBe(3);
    const ambiguous = parseQuickEntry("x 1 #co", 0, categories);
    expect(ambiguous.category).toBeUndefined();
    expect(ambiguous.suggestions.map((item) => item.id)).toEqual([3, 4]);
  });

  it("uses the last number as the amount and keeps earlier numbers in the title", () => {
    expect(parseQuickEntry("7-11 85", 0, categories)).toMatchObject({
      title: "7-11",
      amountMinor: 85,
    });
  });

  it("leaves the amount empty when there is none", () => {
    expect(parseQuickEntry("今天", 0, categories).amountMinor).toBeUndefined();
  });
});

describe("completeCategory", () => {
  it("replaces the typed prefix with the full name", () => {
    expect(completeCategory("latte 4.5 #cof", "Coffee")).toBe("latte 4.5 #Coffee");
    expect(completeCategory("latte 4.5", "Coffee")).toBe("latte 4.5 #Coffee");
  });
});
