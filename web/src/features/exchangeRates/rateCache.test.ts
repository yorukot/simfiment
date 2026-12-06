import { describe, expect, it } from "vitest";
import type { ExchangeRate } from "../../api/types";
import { readCachedRate, writeCachedRate } from "./rateCache";

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
}

const rate: ExchangeRate = {
  from: "JPY",
  to: "TWD",
  rate: "0.2105",
  asOf: "2026-12-06T00:02:31Z",
  fetchedAt: "2026-12-06T01:00:00Z",
  stale: false,
  provider: "ExchangeRate-API",
};

describe("rate cache", () => {
  it("stores and reads a rate per currency pair", () => {
    const storage = memoryStorage();
    writeCachedRate(rate, storage);
    expect(readCachedRate("JPY", "TWD", storage)).toEqual(rate);
    expect(readCachedRate("JPY", "USD", storage)).toBeUndefined();
  });

  it("ignores corrupt or invalid entries", () => {
    const storage = memoryStorage();
    storage.setItem("simfiment.exchange-rates.v1", "{not json");
    expect(readCachedRate("JPY", "TWD", storage)).toBeUndefined();
    storage.setItem(
      "simfiment.exchange-rates.v1",
      JSON.stringify({ version: 1, rates: { "JPY-TWD": { ...rate, rate: "1e-3" } } }),
    );
    expect(readCachedRate("JPY", "TWD", storage)).toBeUndefined();
    writeCachedRate(rate, storage);
    expect(readCachedRate("JPY", "TWD", storage)?.rate).toBe("0.2105");
  });
});
