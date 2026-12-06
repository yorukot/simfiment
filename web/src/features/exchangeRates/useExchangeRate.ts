import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { CurrencyDefinition, ExchangeRate, Meta } from "../../api/types";
import { readCachedRate, writeCachedRate } from "./rateCache";

/**
 * The live rate for one unit of `from` in the ledger currency `to`. The server fetches and
 * caches it; this device also keeps the last rate so entries still work while offline.
 */
export function useExchangeRate(from: string | undefined, to: string) {
  const query = useQuery({
    queryKey: ["exchange-rate", from, to],
    queryFn: async ({ signal }) => {
      const rate = await api.get<ExchangeRate>(
        `/api/v1/exchange-rates?from=${encodeURIComponent(from ?? "")}`,
        signal,
      );
      writeCachedRate(rate);
      return rate;
    },
    enabled: Boolean(from),
    initialData: () => (from ? readCachedRate(from, to) : undefined),
    initialDataUpdatedAt: () => {
      const cached = from ? readCachedRate(from, to) : undefined;
      return cached ? Date.parse(cached.fetchedAt) : undefined;
    },
    staleTime: 30 * 60_000,
    retry: false,
  });
  return {
    rate: query.data,
    /** The rate shown is older than the provider's latest, or the refresh failed. */
    outdated: Boolean(query.data && (query.data.stale || query.isError)),
    unavailable: Boolean(from) && !query.data && !query.isFetching,
    loading: Boolean(from) && !query.data && query.isFetching,
  };
}

/** The server's supported-currency catalog. App loads it at startup; this only reads the cache. */
export function useCurrencyCatalog(): CurrencyDefinition[] {
  const meta = useQuery({
    queryKey: ["meta"],
    queryFn: ({ signal }) => api.get<Meta>("/api/v1/meta", signal),
    enabled: false,
  });
  return meta.data?.currencies ?? [];
}

export function currencyExponent(currencies: CurrencyDefinition[], code: string): number {
  const known = currencies.find((currency) => currency.code === code);
  if (known) return known.exponent;
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions()
        .maximumFractionDigits ?? 0
    );
  } catch {
    return 0;
  }
}
