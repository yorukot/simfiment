import { useState } from "react";
import type { ForeignAmount, ForeignAmountInput, RateSource, Settings } from "../../api/types";
import { convertMinor, isValidRate, normalizeRateInput } from "../../lib/exchange";
import { currencyExponent, useCurrencyCatalog, useExchangeRate } from "./useExchangeRate";

type RateOverride = { currency: string; rate: string; source: RateSource; asOf?: string };

/**
 * State shared by the entry and edit forms for an amount typed in any currency. A foreign
 * amount is converted with the live rate unless a rate was typed or kept from the original
 * entry; the rate in use is locked into the saved transaction.
 */
export function useForeignAmount(settings: Settings, currency: string) {
  const currencies = useCurrencyCatalog();
  const isForeign = currency !== settings.currencyCode;
  const exponent = isForeign ? currencyExponent(currencies, currency) : settings.currencyExponent;
  const live = useExchangeRate(isForeign ? currency : undefined, settings.currencyCode);
  const [override, setOverride] = useState<RateOverride>();
  const active = override?.currency === currency ? override : undefined;
  const rate = isForeign ? (active?.rate ?? live.rate?.rate) : undefined;
  const source: RateSource = active?.source ?? "live";
  const asOf = active ? active.asOf : live.rate?.asOf;
  const rateValid = rate !== undefined && isValidRate(rate);

  return {
    currencies,
    isForeign,
    /** Decimal places of the currency the amount is typed in. */
    exponent,
    live,
    rate,
    rateSource: source,
    rateAsOf: asOf,
    rateValid,
    /** True while the form uses a rate other than the current live one. */
    rateOverridden: Boolean(active),
    toLedgerMinor(entryMinor: number | undefined): number | undefined {
      if (entryMinor === undefined) return undefined;
      if (!isForeign) return entryMinor;
      return rate && rateValid
        ? convertMinor(entryMinor, exponent, rate, settings.currencyExponent)
        : undefined;
    },
    payload(entryMinor: number): ForeignAmountInput | undefined {
      if (!isForeign || !rate) return undefined;
      return {
        amountMinor: entryMinor,
        currencyCode: currency,
        rate,
        rateSource: source,
        ...(asOf ? { rateAsOf: asOf } : {}),
      };
    },
    setManualRate(value: string) {
      setOverride({ currency, rate: normalizeRateInput(value), source: "manual" });
    },
    /** Keep a stored transaction's locked rate while it is edited in the same currency. */
    keepStoredRate(foreign: ForeignAmount) {
      setOverride({
        currency: foreign.currencyCode,
        rate: foreign.rate,
        source: foreign.rateSource,
        asOf: foreign.rateAsOf,
      });
    },
    resetRate() {
      setOverride(undefined);
    },
  };
}

export type ForeignAmountState = ReturnType<typeof useForeignAmount>;
