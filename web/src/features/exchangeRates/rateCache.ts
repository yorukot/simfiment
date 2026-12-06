import type { ExchangeRate } from "../../api/types";
import { isValidRate } from "../../lib/exchange";

const STORAGE_KEY = "simfiment.exchange-rates.v1";
const MAX_ENTRIES = 20;

type RateCacheV1 = { version: 1; rates: Record<string, ExchangeRate> };

function defaultStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function isExchangeRate(value: unknown): value is ExchangeRate {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.from === "string" &&
    typeof item.to === "string" &&
    typeof item.rate === "string" &&
    isValidRate(item.rate) &&
    typeof item.asOf === "string" &&
    !Number.isNaN(Date.parse(item.asOf)) &&
    typeof item.fetchedAt === "string" &&
    !Number.isNaN(Date.parse(item.fetchedAt)) &&
    typeof item.stale === "boolean" &&
    typeof item.provider === "string"
  );
}

function readCache(storage: Storage | undefined): RateCacheV1 {
  const empty: RateCacheV1 = { version: 1, rates: {} };
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return empty;
    const { version, rates } = parsed as { version?: unknown; rates?: unknown };
    if (version !== 1 || typeof rates !== "object" || rates === null) return empty;
    const valid: Record<string, ExchangeRate> = {};
    for (const [key, value] of Object.entries(rates)) if (isExchangeRate(value)) valid[key] = value;
    return { version: 1, rates: valid };
  } catch {
    return empty;
  }
}

const cacheKey = (from: string, to: string) => `${from}-${to}`;

/** The last rate fetched on this device for a currency pair, for use while offline. */
export function readCachedRate(
  from: string,
  to: string,
  storage: Storage | undefined = defaultStorage(),
): ExchangeRate | undefined {
  return readCache(storage).rates[cacheKey(from, to)];
}

export function writeCachedRate(
  rate: ExchangeRate,
  storage: Storage | undefined = defaultStorage(),
): void {
  if (!storage) return;
  const cache = readCache(storage);
  cache.rates[cacheKey(rate.from, rate.to)] = rate;
  const entries = Object.entries(cache.rates)
    .sort(([, left], [, right]) => Date.parse(right.fetchedAt) - Date.parse(left.fetchedAt))
    .slice(0, MAX_ENTRIES);
  try {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, rates: Object.fromEntries(entries) }),
    );
  } catch {
    /* Storage may be full or disabled; the rate is still used for this session. */
  }
}
