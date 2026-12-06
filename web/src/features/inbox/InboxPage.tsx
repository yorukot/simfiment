import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../../api/client";
import type { Settings, Transaction } from "../../api/types";
import { MoneyText } from "../../components/MoneyText";
import { PageHeader } from "../../components/PageHeader";
import { EmptyState, ErrorState, PageLoading } from "../../components/States";
import { Button, CategoryIcon, StrokeIcon } from "../../components/ui";
import { cssVars } from "../../lib/cssVars";
import { todayInTimezone } from "../../lib/date";
import { formatMinorBare } from "../../lib/money";
import { useI18n } from "../../i18n";
import { OccurrenceAdjustDialog, useOccurrenceActions } from "../recurring/OccurrenceActions";
import { invalidateTransactionQueries } from "../transactions/TransactionEntry";
import { usePendingOccurrences, usePendingSettlements, useUpcoming } from "./useInbox";
import styles from "../../styles/ui.module.css";

function shortDate(date: string) {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

/** Everything that waits for a decision, in one place. */
export function InboxPage({ settings }: { settings: Settings }) {
  const { locale, messages } = useI18n();
  const m = messages.inbox;
  const queryClient = useQueryClient();
  const today = todayInTimezone(settings.timezone);
  const pending = usePendingOccurrences();
  const settlements = usePendingSettlements();
  const upcoming = useUpcoming(today);
  const { confirm, skip, adjusting, setAdjusting } = useOccurrenceActions();
  const settle = useMutation({
    mutationFn: (item: Transaction) => api.post(`/api/v1/transactions/${item.id}/complete`, {}),
    onSuccess: () => invalidateTransactionQueries(queryClient),
  });
  if (pending.isPending || settlements.isPending || upcoming.isPending) return <PageLoading />;
  if (pending.isError)
    return <ErrorState error={pending.error} onRetry={() => void pending.refetch()} />;
  if (settlements.isError)
    return <ErrorState error={settlements.error} onRetry={() => void settlements.refetch()} />;
  if (upcoming.isError)
    return <ErrorState error={upcoming.error} onRetry={() => void upcoming.refetch()} />;
  const exponent = settings.currencyExponent;
  const count = pending.data.length + settlements.data.length;
  const sum = (kind: "income" | "expense") =>
    settlements.data
      .filter((item) => item.kind === kind)
      .reduce((total, item) => total + item.amountMinor, 0);
  const actionError = confirm.error || skip.error || settle.error;
  const ownedUpcoming = upcoming.data.filter((item) => item.scheduledOn > today);
  return (
    <>
      <PageHeader title={m.title} meta={m.count(count)} />
      <div className={styles.pageBody}>
        {actionError ? (
          <p className={styles.formError} role="alert">
            {errorMessage(actionError)}
          </p>
        ) : null}
        {count === 0 && ownedUpcoming.length === 0 ? (
          <EmptyState title={m.emptyTitle}>{m.emptyBody}</EmptyState>
        ) : null}

        {pending.data.length ? (
          <section className={styles.section}>
            <div className={styles.sectionTitle}>
              <h2>{m.recurring}</h2>
            </div>
            <div className={styles.list}>
              {pending.data.map((item, index) => (
                <div
                  key={item.id}
                  role="group"
                  aria-label={item.title || item.category.name}
                  className={`${styles.listItem} ${styles.inboxRow}`}
                  style={cssVars({ "--i": index })}
                >
                  <span className={styles.rowCategoryIcon}>
                    <CategoryIcon iconKey={item.category.iconKey} width={19} height={19} />
                  </span>
                  <div className={styles.inboxBody}>
                    <div className={styles.inboxHead}>
                      <span className={styles.rowTitle}>{item.title || item.category.name}</span>
                      <MoneyText
                        className={styles.rowAmount}
                        amount={item.amountMinor}
                        currency={item.currencyCode}
                        exponent={exponent}
                        kind={item.kind}
                        bare
                      />
                    </div>
                    <span className={styles.rowMeta}>
                      {m.recurringMeta(item.category.name, shortDate(item.scheduledOn))}
                    </span>
                    <div className={styles.inboxActions}>
                      <Button
                        size="small"
                        type="button"
                        loading={confirm.isPending && confirm.variables?.id === item.id}
                        disabled={confirm.isPending}
                        onClick={() => confirm.mutate({ id: item.id, override: {} })}
                      >
                        {m.confirm}
                      </Button>
                      <Button
                        size="small"
                        variant="tonal"
                        type="button"
                        onClick={() => setAdjusting(item)}
                      >
                        {m.adjust}
                      </Button>
                      <Button
                        size="small"
                        variant="text"
                        type="button"
                        disabled={skip.isPending}
                        onClick={() => skip.mutate(item.id)}
                      >
                        {m.skip}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {settlements.data.length ? (
          <section className={styles.section}>
            <div className={styles.sectionTitle}>
              <h2>{m.settlements}</h2>
              <span className={styles.sectionCount}>
                {m.settlementSummary(
                  formatMinorBare(sum("income"), exponent, locale),
                  formatMinorBare(sum("expense"), exponent, locale),
                )}
              </span>
            </div>
            <div className={styles.list}>
              {settlements.data.map((item, index) => {
                const name = item.settlement?.counterparty ?? "";
                const label = item.kind === "income" ? m.owesMe(name) : m.iOwe(name);
                const due = item.settlement?.dueOn;
                const left = due ? daysBetween(today, due) : undefined;
                const dueText =
                  due === undefined || left === undefined
                    ? `${item.title || item.category.name} · ${shortDate(item.occurredLocalDate)}`
                    : `${item.title || item.category.name} · ${m.dueOn(shortDate(due))} · ${
                        left < 0 ? m.overdue : left === 0 ? m.dueToday : m.daysLeft(left)
                      }`;
                const tone =
                  left === undefined
                    ? ""
                    : left < 0
                      ? styles.overText
                      : left <= 7
                        ? styles.warnText
                        : "";
                return (
                  <div
                    key={item.id}
                    className={`${styles.listItem} ${styles.inboxRow} ${styles.inboxRowCenter}`}
                    style={cssVars({ "--i": index })}
                  >
                    <span className={styles.avatar} aria-hidden="true">
                      {Array.from(name)[0] ?? "?"}
                    </span>
                    <Link className={styles.inboxBody} to={`/transactions/${item.id}`}>
                      <span className={styles.rowTitle}>{label}</span>
                      <span className={`${styles.rowMeta} ${tone}`}>{dueText}</span>
                    </Link>
                    <MoneyText
                      className={styles.rowAmount}
                      amount={item.amountMinor}
                      currency={item.currencyCode}
                      exponent={exponent}
                      kind={item.kind}
                      showSign={false}
                      bare
                    />
                    <button
                      type="button"
                      className={styles.checkButton}
                      aria-label={m.markDone(label)}
                      disabled={settle.isPending}
                      onClick={() => settle.mutate(item)}
                    >
                      <StrokeIcon name="check" size={18} strokeWidth={2.2} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {ownedUpcoming.length ? (
          <section className={styles.section}>
            <div className={styles.sectionTitle}>
              <h2>{m.upcoming}</h2>
            </div>
            <div className={styles.compactList}>
              {ownedUpcoming.map((item, index) => (
                <div
                  key={`${item.ruleId}-${item.scheduledOn}-${index}`}
                  className={styles.compactRow}
                >
                  <span className={styles.compactDay}>{shortDate(item.scheduledOn)}</span>
                  <span className={styles.compactTitle}>{item.title || item.category.name}</span>
                  <MoneyText
                    className={styles.rowAmount}
                    amount={item.amountMinor}
                    currency={item.currencyCode}
                    exponent={exponent}
                    kind={item.kind}
                    bare
                  />
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
      <OccurrenceAdjustDialog
        occurrence={adjusting}
        settings={settings}
        onClose={() => setAdjusting(undefined)}
        confirm={confirm}
      />
    </>
  );
}
