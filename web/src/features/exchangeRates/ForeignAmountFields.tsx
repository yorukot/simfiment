import { useMemo } from "react";
import type { CurrencyDefinition, Settings } from "../../api/types";
import { Icon, SearchSelectButton, SearchSelectField, TextField } from "../../components/ui";
import { currencyDisplayName, currencySymbol, formatMoneyMinor } from "../../lib/money";
import { useI18n, type SupportedLocale } from "../../i18n";
import styles from "../../styles/ui.module.css";
import type { ForeignAmountState } from "./useForeignAmount";

/** Ledger currency first, then the travel currency, then the rest of the catalog. */
export function useCurrencyOptions(currencies: CurrencyDefinition[], settings: Settings) {
  const { locale } = useI18n();
  return useMemo(() => {
    const pinned = [settings.currencyCode, settings.travelCurrencyCode].filter(
      (code): code is string => Boolean(code),
    );
    const codes = [...new Set([...pinned, ...currencies.map((currency) => currency.code)])];
    return codes.map((code) => {
      const localizedName = currencyDisplayName(locale, code);
      return {
        value: code,
        label: `${localizedName} (${code})`,
        keywords: `${code} ${localizedName} ${currencyDisplayName("en", code)}`,
      };
    });
  }, [currencies, locale, settings.currencyCode, settings.travelCurrencyCode]);
}

export function formatRateDate(value: string | undefined, locale: SupportedLocale) {
  if (!value) return "";
  return new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric" }).format(
    new Date(value),
  );
}

/** The pressable currency in front of the entry amount. */
export function CurrencyPill({
  settings,
  currency,
  onCurrencyChange,
  foreign,
  disabled,
}: {
  settings: Settings;
  currency: string;
  onCurrencyChange: (code: string) => void;
  foreign: ForeignAmountState;
  disabled?: boolean;
}) {
  const { locale, messages } = useI18n();
  const options = useCurrencyOptions(foreign.currencies, settings);
  const name = `${currencyDisplayName(locale, currency)} (${currency})`;
  return (
    <SearchSelectButton
      label={messages.travel.currencyPicker(name)}
      value={currency}
      onValueChange={onCurrencyChange}
      options={options}
      searchLabel={messages.travel.searchLabel}
      searchPlaceholder={messages.travel.searchPlaceholder}
      emptyText={messages.travel.noResults}
      className={styles.currencyPill}
      disabled={disabled}
    >
      <span aria-hidden="true">{currencySymbol(locale, currency)}</span>
      {foreign.isForeign ? <span className={styles.currencyPillCode}>{currency}</span> : null}
      <Icon name="chevronDown" size={18} />
    </SearchSelectButton>
  );
}

/** A labelled currency picker for forms, such as editing a transaction. */
export function CurrencySelectField({
  settings,
  currency,
  onCurrencyChange,
  foreign,
}: {
  settings: Settings;
  currency: string;
  onCurrencyChange: (code: string) => void;
  foreign: ForeignAmountState;
}) {
  const { messages } = useI18n();
  const options = useCurrencyOptions(foreign.currencies, settings);
  return (
    <SearchSelectField
      label={messages.travel.currency}
      value={currency}
      onValueChange={onCurrencyChange}
      options={options}
      searchLabel={messages.travel.searchLabel}
      searchPlaceholder={messages.travel.searchPlaceholder}
      emptyText={messages.travel.noResults}
    />
  );
}

/**
 * "≈ NT$ 253 · 1 JPY = 0.2105 TWD · updated 12/6": the converted amount and the rate that
 * will be locked in. The rate is a quiet button that opens the manual rate field.
 */
export function RateLine({
  settings,
  currency,
  foreign,
  ledgerMinor,
  rateOpen,
  onToggleRate,
}: {
  settings: Settings;
  currency: string;
  foreign: ForeignAmountState;
  ledgerMinor: number | undefined;
  rateOpen: boolean;
  onToggleRate: () => void;
}) {
  const { locale, messages } = useI18n();
  if (!foreign.isForeign) return null;
  if (!foreign.rate) {
    return (
      <p className={styles.rateLine} aria-live="polite">
        {foreign.live.loading ? messages.travel.loading : messages.travel.unavailable}
      </p>
    );
  }
  const equation = messages.travel.rateEquation(currency, foreign.rate, settings.currencyCode);
  const date = formatRateDate(foreign.rateAsOf, locale);
  const status =
    foreign.rateSource === "manual"
      ? messages.travel.manual
      : foreign.live.outdated && !foreign.rateOverridden
        ? messages.travel.outdated(date)
        : date
          ? messages.travel.asOf(date)
          : "";
  return (
    <p className={styles.rateLine} aria-live="polite">
      {ledgerMinor !== undefined ? (
        <strong>
          ≈{" "}
          {formatMoneyMinor(ledgerMinor, settings.currencyCode, settings.currencyExponent, locale)}
        </strong>
      ) : null}
      <button
        type="button"
        className={styles.rateButton}
        aria-expanded={rateOpen}
        aria-label={messages.travel.editRate(equation)}
        onClick={onToggleRate}
      >
        {equation}
      </button>
      {status ? <span>{status}</span> : null}
    </p>
  );
}

/** The manual exchange-rate field; it opens by itself when no live rate is available. */
export function RateField({
  settings,
  currency,
  foreign,
  error,
}: {
  settings: Settings;
  currency: string;
  foreign: ForeignAmountState;
  error?: string;
}) {
  const { messages } = useI18n();
  const invalid = foreign.rate !== undefined && foreign.rate !== "" && !foreign.rateValid;
  const canUseLive = foreign.rateOverridden && Boolean(foreign.live.rate);
  return (
    <div className={styles.reveal}>
      <TextField
        label={messages.travel.rateLabel(currency, settings.currencyCode)}
        value={foreign.rate ?? ""}
        onChange={(event) => foreign.setManualRate(event.target.value)}
        inputMode="decimal"
        autoComplete="off"
        error={error || (invalid ? messages.travel.invalidRate : undefined)}
        supportingText={
          canUseLive ? (
            <button type="button" className={styles.rateButton} onClick={foreign.resetRate}>
              {messages.travel.useLiveRate}
            </button>
          ) : undefined
        }
      />
    </div>
  );
}
