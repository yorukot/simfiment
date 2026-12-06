import type { ReactNode } from "react";
import type { CategoryTotal, Totals } from "../../api/types";
import { MoneyText } from "../../components/MoneyText";
import { useI18n } from "../../i18n";
import { cssVars } from "../../lib/cssVars";
import styles from "../../styles/ui.module.css";

export function Stat({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <span className={styles.statValue}>{children}</span>
    </div>
  );
}

/** Income, expense and net as three quiet figures; big numbers sit on the page, not in boxes. */
export function Summary({
  totals,
  currency,
  exponent = 0,
  extra,
}: {
  totals: Totals;
  currency: string;
  exponent?: number;
  extra?: ReactNode;
}) {
  const { messages } = useI18n();
  return (
    <div className={styles.stats}>
      <Stat label={messages.common.income}>
        <MoneyText
          amount={totals.incomeMinor}
          currency={currency}
          exponent={exponent}
          kind="income"
          bare
        />
      </Stat>
      <Stat label={messages.common.expense}>
        <MoneyText
          amount={totals.expenseMinor}
          currency={currency}
          exponent={exponent}
          kind="expense"
          bare
        />
      </Stat>
      <Stat label={messages.common.net}>
        <MoneyText
          className={styles.inkMoney}
          amount={totals.netMinor}
          currency={currency}
          exponent={exponent}
          kind="net"
          bare
        />
      </Stat>
      {extra}
    </div>
  );
}

/**
 * One row per category: name, a thin bar scaled to the largest category, the amount and its
 * share of the period total.
 */
export function CategoryBars({
  items,
  currency,
  exponent = 0,
  kind,
}: {
  items: CategoryTotal[];
  currency: string;
  exponent?: number;
  kind: "income" | "expense";
}) {
  const total = items.reduce((sum, item) => sum + item.amountMinor, 0);
  const largest = Math.max(0, ...items.map((item) => item.amountMinor));
  return (
    <div className={styles.bars}>
      {items.map((item, index) => {
        const share = categoryShare(item.amountMinor, total);
        const width = categoryShare(item.amountMinor, largest).percentage;
        return (
          <div className={styles.barRow} key={item.categoryId}>
            <span className={styles.barName}>{item.name}</span>
            <span className={styles.barPlot} aria-hidden="true">
              <span
                className={`${styles.barFill} ${kind === "income" ? styles.barFillIncome : ""}`}
                style={{
                  width: `${width}%`,
                  minWidth: width > 0 ? 3 : 0,
                  ...cssVars({ "--i": Math.min(index, 10) }),
                }}
              />
            </span>
            <MoneyText
              className={styles.barValue}
              amount={item.amountMinor}
              currency={currency}
              exponent={exponent}
              kind={kind}
              showSign={false}
              bare
            />
            <span className={styles.barPercent}>{share.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function categoryShare(amount: number, total: number) {
  if (amount <= 0 || total <= 0) return { percentage: 0, label: "0%" };
  const rawPercentage = Math.min(100, (amount / total) * 100);
  return {
    percentage: Math.round(rawPercentage * 100) / 100,
    label: rawPercentage < 1 ? "<1%" : `${Math.round(rawPercentage)}%`,
  };
}
