import { Link } from "react-router-dom";
import type { Transaction } from "../../api/types";
import { MoneyText } from "../../components/MoneyText";
import { CategoryIcon, StrokeIcon } from "../../components/ui";
import { useI18n } from "../../i18n";
import { formatMoneyMinor } from "../../lib/money";
import styles from "../../styles/ui.module.css";

export function TransactionRow({
  transaction,
  timezone = "Asia/Taipei",
  currencyExponent = 0,
  showDate = false,
}: {
  transaction: Transaction;
  timezone?: string;
  currencyExponent?: number;
  showDate?: boolean;
}) {
  const { locale, messages } = useI18n();
  const time = new Intl.DateTimeFormat(locale, {
    ...(showDate ? { month: "numeric", day: "numeric" } : {}),
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: timezone,
  }).format(new Date(transaction.occurredAt));
  return (
    <Link className={styles.transactionRow} to={`/transactions/${transaction.id}`}>
      <span className={styles.rowCategoryIcon}>
        <CategoryIcon iconKey={transaction.category.iconKey} width={19} height={19} />
      </span>
      <span className={styles.rowBody}>
        <span className={styles.rowMain}>
          <span className={styles.rowTitle}>{transaction.title || transaction.category.name}</span>
          <span className={styles.rowMeta}>
            <span>
              {transaction.title ? `${transaction.category.name} · ` : ""}
              {time}
              {transaction.foreign
                ? ` · ${formatMoneyMinor(
                    transaction.foreign.amountMinor,
                    transaction.foreign.currencyCode,
                    transaction.foreign.exponent,
                    locale,
                  )}`
                : ""}
            </span>
            {transaction.locationStatus === "attached" ? (
              <span
                className={styles.rowLocation}
                role="img"
                aria-label={messages.transactionRow.attachedLocation}
                title={messages.transactionRow.attachedLocation}
              >
                <StrokeIcon name="pin" size={13} strokeWidth={2.2} />
              </span>
            ) : null}
            {transaction.settlement && (
              <span className={styles.rowSettlement}>
                · {transaction.settlement.counterparty}{" "}
                {transaction.settlement.status === "completed"
                  ? messages.settlement.completed
                  : transaction.kind === "income"
                    ? messages.settlement.receivable
                    : messages.settlement.payable}
              </span>
            )}
          </span>
        </span>
        <MoneyText
          className={styles.rowAmount}
          amount={transaction.amountMinor}
          currency={transaction.currencyCode}
          exponent={currencyExponent}
          kind={transaction.kind}
          bare
        />
      </span>
    </Link>
  );
}
