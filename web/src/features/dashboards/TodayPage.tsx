import { useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { BudgetDay, DailyDashboard, Meta, Session, Transaction } from "../../api/types";
import { saveTodayStartupSnapshot } from "../../app/startupSnapshot";
import { useShell } from "../../app/shellContext";
import { HeroMoney } from "../../components/MoneyText";
import { PageHeader } from "../../components/PageHeader";
import { EmptyState, ErrorState, PageLoading } from "../../components/States";
import { addDays, todayInTimezone } from "../../lib/date";
import { cssVars } from "../../lib/cssVars";
import { formatMinorBare } from "../../lib/money";
import { TransactionRow } from "../transactions/TransactionRow";
import { budgetForDay, useBudgets } from "../budgets/BudgetBalance";
import { CategoryBars, Summary } from "./DashboardParts";
import { Button, Icon } from "../../components/ui";
import { useI18n } from "../../i18n";
import styles from "../../styles/ui.module.css";

/** Which way the last step went, so the new day slides in from that side. */
export type Step = "previous" | "next";

export function TodayPage({ session, meta }: { session: Session; meta: Meta }) {
  const { locale, messages } = useI18n();
  const shell = useShell();
  const params = useParams();
  const navigate = useNavigate();
  const step = (useLocation().state as { step?: Step } | null)?.step;
  const settings = session.settings;
  const today = todayInTimezone(settings.timezone);
  const date = params.date ?? today;
  const isToday = date === today;
  const day = new Date(`${date}T12:00:00Z`);
  const shortDate = new Intl.DateTimeFormat(locale, {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(day);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(
    day,
  );
  const fullDate = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
    timeZone: "UTC",
  }).format(day);
  const dashboard = useQuery({
    queryKey: ["dashboard", "day", date],
    queryFn: ({ signal }) => api.get<DailyDashboard>(`/api/v1/dashboards/day?date=${date}`, signal),
    placeholderData: keepPreviousData,
  });
  const transactions = useQuery({
    queryKey: ["transactions", { from: date, to: addDays(date, 1) }],
    queryFn: ({ signal }) =>
      api.get<Transaction[]>(
        `/api/v1/transactions?from=${date}&to=${addDays(date, 1)}&limit=200`,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  const budgets = useBudgets(date.slice(0, 7), Boolean(session.csrfToken));
  useEffect(() => {
    if (!dashboard.data || !transactions.data || dashboard.isPlaceholderData) return;
    saveTodayStartupSnapshot({
      meta,
      session,
      date,
      dashboard: dashboard.data,
      transactions: transactions.data,
    });
  }, [dashboard.data, dashboard.isPlaceholderData, date, meta, session, transactions.data]);
  const go = (value: string, direction: Step) =>
    navigate(value === today ? "/today" : `/day/${value}`, { state: { step: direction } });
  if (dashboard.isPending || transactions.isPending) return <PageLoading />;
  if (dashboard.isError && !dashboard.data)
    return <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />;
  if (transactions.isError && !transactions.data)
    return <ErrorState error={transactions.error} onRetry={() => void transactions.refetch()} />;
  if (!dashboard.data || !transactions.data) return <PageLoading />;
  const backgroundError = session.csrfToken ? dashboard.error || transactions.error : undefined;
  const stale = dashboard.isPlaceholderData || transactions.isPlaceholderData;
  const currency = dashboard.data.currencyCode;
  const exponent = settings.currencyExponent;
  const budget = budgets.data ? budgetForDay(budgets.data.items, date) : undefined;
  return (
    <>
      {backgroundError ? (
        <div className={`${styles.syncBanner} ${styles.syncBannerError}`} role="status">
          <Icon name="warning" size={18} />
          <span>{messages.states.cachedUpdateFailed}</span>
          <Button
            variant="outlined"
            type="button"
            onClick={() => void Promise.all([dashboard.refetch(), transactions.refetch()])}
          >
            {messages.states.retry}
          </Button>
        </div>
      ) : null}
      <PageHeader
        title={isToday ? messages.nav.today : shortDate}
        titleLabel={isToday ? undefined : fullDate}
        meta={isToday ? `${shortDate} ${weekday}` : weekday}
        previous={{
          label: messages.dashboard.previousDay,
          onClick: () => go(addDays(date, -1), "previous"),
        }}
        next={{
          label: messages.dashboard.nextDay,
          onClick: () => go(addDays(date, 1), "next"),
          disabled: isToday,
        }}
        actions={
          !isToday ? (
            <Link className={styles.quietLink} to="/today">
              {messages.dashboard.backToToday}
            </Link>
          ) : null
        }
      />
      <div
        className={`${styles.pageBody} ${stale ? styles.stale : ""}`}
        key={date}
        data-step={step}
      >
        <div className={styles.heroRow}>
          <section
            className={styles.hero}
            aria-label={budget ? messages.dashboard.canSpendToday : messages.dashboard.spentToday}
          >
            {budget ? (
              <DailyBudget day={budget.day} currency={currency} exponent={exponent} />
            ) : (
              <>
                <span className={styles.heroLabel}>
                  {isToday ? messages.dashboard.spentToday : messages.dashboard.spentOnDay}
                </span>
                <HeroMoney
                  amount={dashboard.data.totals.expenseMinor}
                  currency={currency}
                  exponent={exponent}
                />
                {budgets.data && !budgets.data.items.length ? (
                  <Link className={styles.heroNote} to="/budgets">
                    {messages.dashboard.setBudgetHint}
                  </Link>
                ) : null}
              </>
            )}
          </section>
          <Summary totals={dashboard.data.totals} currency={currency} exponent={exponent} />
        </div>
        <section className={styles.section}>
          <div className={styles.sectionTitle}>
            <h2>{messages.dashboard.transactions}</h2>
            <span className={styles.sectionCount}>
              {messages.common.transactionCount(dashboard.data.totals.transactionCount)}
            </span>
          </div>
          {transactions.data.length ? (
            <div className={styles.list}>
              {transactions.data.map((item, index) => (
                <div
                  className={styles.listItem}
                  key={item.id}
                  style={cssVars({ "--i": Math.min(index, 12) })}
                >
                  <TransactionRow
                    transaction={item}
                    timezone={settings.timezone}
                    currencyExponent={exponent}
                  />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title={messages.dashboard.emptyDayTitle}
              action={
                shell.readOnly ? null : (
                  <Button type="button" onClick={shell.openEntry}>
                    <Icon name="add" size={20} />
                    {messages.nav.recordTransaction}
                  </Button>
                )
              }
            >
              {messages.dashboard.emptyDayBody}
            </EmptyState>
          )}
        </section>
        {dashboard.data.expenseCategories.length ? (
          <section className={styles.section}>
            <div className={styles.sectionTitle}>
              <h2>{messages.dashboard.expenseDistributionToday}</h2>
            </div>
            <CategoryBars
              items={dashboard.data.expenseCategories}
              currency={currency}
              exponent={exponent}
              kind="expense"
            />
          </section>
        ) : null}
      </div>
    </>
  );
}

/** “Left to spend today”: the day's allowance plus what carried over, minus what is spent. */
export function DailyBudget({
  day,
  currency,
  exponent,
}: {
  day: BudgetDay;
  currency: string;
  exponent: number;
}) {
  const { locale, messages } = useI18n();
  const m = messages.dashboard;
  const available = day.availableMinor;
  const base = available + day.expenseMinor;
  const carry = available - day.allocationMinor + day.expenseMinor;
  const usedPercent =
    base > 0
      ? Math.min(100, Math.round((day.expenseMinor / base) * 100))
      : day.expenseMinor
        ? 100
        : 0;
  const leftPercent = 100 - usedPercent;
  const format = (value: number) => formatMinorBare(Math.abs(value), exponent, locale);
  const tone = available < 0 ? styles.overText : leftPercent <= 20 ? styles.warnText : "";
  return (
    <>
      <span className={styles.heroLabel}>{available < 0 ? m.overToday : m.canSpendToday}</span>
      <div className={styles.heroFigure}>
        <HeroMoney amount={available} currency={currency} exponent={exponent} />
        <span className={`${styles.heroBadge} ${tone}`}>
          {available < 0 ? m.overBy(format(available)) : m.leftPercent(leftPercent)}
        </span>
      </div>
      <div
        className={styles.progress}
        role="img"
        aria-label={m.usedShare(usedPercent)}
        style={cssVars({ "--value": `${usedPercent}%` })}
      >
        <span className={available < 0 ? styles.progressOver : undefined} />
      </div>
      <span className={styles.heroNote}>
        {m.budgetFormula(
          format(day.allocationMinor),
          format(carry),
          format(day.expenseMinor),
          carry >= 0,
        )}
      </span>
    </>
  );
}
