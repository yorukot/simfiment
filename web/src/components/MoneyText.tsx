import styles from "../styles/ui.module.css";
import { useI18n } from "../i18n";
import { currencySymbol, formatMinorBare, formatMoneyMinor } from "../lib/money";
import { useTweenedNumber } from "../lib/useTweenedNumber";

type Props = {
  amount: number;
  currency?: string;
  exponent?: number;
  kind?: "income" | "expense" | "net";
  showSign?: boolean;
  /** Drop the currency symbol: for lists and secondary figures in a single-currency ledger. */
  bare?: boolean;
  className?: string;
};

/**
 * Income is teal and signed +; expenses are written in ink and signed −. Colour never
 * carries the meaning alone.
 */
export function MoneyText({
  amount,
  currency = "TWD",
  exponent,
  kind = "net",
  showSign = true,
  bare = false,
  className = "",
}: Props) {
  const { locale } = useI18n();
  const absolute = Math.abs(amount);
  const resolvedExponent =
    exponent ??
    (currency === "TWD"
      ? 0
      : (new Intl.NumberFormat(locale, { style: "currency", currency }).resolvedOptions()
          .maximumFractionDigits ?? 0));
  const formatted = bare
    ? formatMinorBare(absolute, resolvedExponent, locale)
    : formatMoneyMinor(absolute, currency, resolvedExponent, locale);
  const direction =
    kind === "income" || (kind === "net" && amount > 0)
      ? "income"
      : kind === "expense" || amount < 0
        ? "expense"
        : "neutral";
  const sign =
    showSign && direction === "income" ? "+" : showSign && direction === "expense" ? "−" : "";
  return (
    <span className={`${styles.money} ${styles[direction]} ${className}`}>
      {sign}
      {formatted}
    </span>
  );
}

/** A headline figure: the currency small and quiet in front of a large number. */
export function HeroMoney({
  amount,
  currency,
  exponent,
  className = "",
}: {
  amount: number;
  currency: string;
  exponent: number;
  className?: string;
}) {
  const { locale } = useI18n();
  const symbol = currencySymbol(locale, currency);
  const shown = useTweenedNumber(amount);
  return (
    <span className={`${styles.heroMoney} ${className}`}>
      <span className={styles.heroCurrency}>{shown < 0 ? `−${symbol} ` : `${symbol} `}</span>
      {formatMinorBare(Math.abs(shown), exponent, locale)}
    </span>
  );
}
