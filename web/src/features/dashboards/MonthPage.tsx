import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { BudgetSummary, MonthlyDashboard, Settings, Transaction } from "../../api/types";
import { HeroMoney, MoneyText } from "../../components/MoneyText";
import { PageHeader } from "../../components/PageHeader";
import { EmptyState, ErrorState, PageLoading } from "../../components/States";
import { addMonths, formatMonth, monthInTimezone, todayInTimezone } from "../../lib/date";
import { cssVars } from "../../lib/cssVars";
import { formatMinorBare, formatMoneyMinor } from "../../lib/money";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { TransactionRow } from "../transactions/TransactionRow";
import { useBudgets } from "../budgets/BudgetBalance";
import { CategoryBars, Stat } from "./DashboardParts";
import type { Step } from "./TodayPage";
import { useI18n } from "../../i18n";
import styles from "../../styles/ui.module.css";

type DailySeriesPoint = MonthlyDashboard["dailySeries"][number];

export type ActivityScale = {
  ceiling: number;
  isTruncated: boolean;
};

const TRUNCATION_THRESHOLD = 4;
const REFERENCE_HEIGHT = 0.7;

export function activityScale(points: DailySeriesPoint[]): ActivityScale {
  const values = points
    .flatMap((point) => [point.expenseMinor, point.incomeMinor])
    .filter((value) => value > 0)
    .sort((left, right) => right - left);
  const maximum = values[0] ?? 1;
  const nextLowerValue = values.find((value) => value < maximum);

  if (nextLowerValue && maximum >= nextLowerValue * TRUNCATION_THRESHOLD) {
    return {
      ceiling: nextLowerValue / REFERENCE_HEIGHT,
      isTruncated: true,
    };
  }

  return { ceiling: maximum, isTruncated: false };
}

export function activityBarHeight(value: number, scale: ActivityScale): number {
  if (value === 0) return 2;
  return Math.min(100, Math.max(3, (value / scale.ceiling) * 100));
}

/**
 * Heat level 0–4 for a day's spending. Against a daily allowance the steps are 60 %, 90 %,
 * 120 % and 160 % of it; without a budget they split the month's largest day into quarters.
 */
export function heatLevel(expense: number, reference: number, hasAllowance: boolean): number {
  if (expense <= 0 || reference <= 0) return 0;
  const ratio = expense / reference;
  if (hasAllowance)
    return ratio < 0.6 ? 0 : ratio < 0.9 ? 1 : ratio < 1.2 ? 2 : ratio < 1.6 ? 3 : 4;
  return Math.min(4, Math.max(1, Math.ceil(ratio * 4)));
}

export function MonthPage({ settings }: { settings: Settings }) {
  const { locale, messages } = useI18n();
  const params = useParams();
  const navigate = useNavigate();
  const step = (useLocation().state as { step?: Step } | null)?.step;
  const wide = useMediaQuery("(min-width: 900px)");
  const current = monthInTimezone(settings.timezone);
  const month = params.month ?? current;
  const nextMonth = addMonths(month, 1);
  const dashboard = useQuery({
    queryKey: ["dashboard", "month", month],
    queryFn: ({ signal }) =>
      api.get<MonthlyDashboard>(`/api/v1/dashboards/month?month=${month}`, signal),
    placeholderData: keepPreviousData,
  });
  const transactions = useQuery({
    queryKey: ["transactions", { from: `${month}-01`, to: `${nextMonth}-01` }],
    queryFn: ({ signal }) =>
      api.get<Transaction[]>(
        `/api/v1/transactions?from=${month}-01&to=${nextMonth}-01&limit=200`,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  const budgets = useBudgets(month);
  const go = (value: string, direction: Step) =>
    navigate(value === current ? "/month" : `/month/${value}`, { state: { step: direction } });
  if (dashboard.isPending || transactions.isPending) return <PageLoading />;
  if (dashboard.isError)
    return <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />;
  if (transactions.isError)
    return <ErrorState error={transactions.error} onRetry={() => void transactions.refetch()} />;
  const data = dashboard.data;
  const exponent = settings.currencyExponent;
  const currency = data.currencyCode;
  const stale = dashboard.isPlaceholderData || transactions.isPlaceholderData;
  const total = budgets.data?.items.find((item) => item.categoryId === 0);
  const allowanceFor = (date: string) =>
    total?.days.find((day) => day.date === date)?.allocationMinor;
  const overDays = total
    ? data.dailySeries.filter((point) => {
        const allowance = allowanceFor(point.date);
        return allowance !== undefined && point.expenseMinor > allowance;
      }).length
    : 0;
  const monthDate = new Date(`${month}-01T12:00:00Z`);
  const monthName = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(
    monthDate,
  );
  const largest = transactions.data
    .filter((item) => item.kind === "expense")
    .sort((left, right) => right.amountMinor - left.amountMinor)
    .slice(0, 5);
  const format = (value: number) => formatMinorBare(Math.abs(value), exponent, locale);
  return (
    <>
      <PageHeader
        title={monthName}
        titleLabel={formatMonth(month, locale)}
        meta={String(monthDate.getUTCFullYear())}
        previous={{
          label: messages.dashboard.previousMonth,
          onClick: () => go(addMonths(month, -1), "previous"),
        }}
        next={{ label: messages.dashboard.nextMonth, onClick: () => go(nextMonth, "next") }}
        actions={
          month !== current ? (
            <Link className={styles.quietLink} to="/month">
              {messages.dashboard.currentMonth}
            </Link>
          ) : null
        }
      />
      <div
        className={`${styles.pageBody} ${stale ? styles.stale : ""}`}
        key={month}
        data-step={step}
      >
        <div className={styles.heroRow}>
          <section className={styles.hero} aria-label={messages.common.expense}>
            <span className={styles.heroLabel}>{messages.common.expense}</span>
            <HeroMoney amount={data.totals.expenseMinor} currency={currency} exponent={exponent} />
            {total ? <MonthBudgetNote budget={total} format={format} /> : null}
          </section>
          <div className={styles.stats}>
            <Stat label={messages.common.income}>
              <MoneyText
                amount={data.totals.incomeMinor}
                currency={currency}
                exponent={exponent}
                kind="income"
                bare
              />
            </Stat>
            <Stat label={messages.common.net}>
              <MoneyText
                className={styles.inkMoney}
                amount={data.totals.netMinor}
                currency={currency}
                exponent={exponent}
                kind="net"
                bare
              />
            </Stat>
            <Stat label={messages.dashboard.entries}>
              {data.totals.transactionCount.toLocaleString(locale)}
            </Stat>
            {total ? (
              <Stat label={messages.dashboard.daysOver}>
                {messages.dashboard.dayCount(overDays)}
              </Stat>
            ) : null}
          </div>
        </div>

        <section className={styles.section}>
          <div className={styles.sectionTitle}>
            <h2>
              {total && wide
                ? messages.dashboard.dailySpendingWithLimit(
                    format(total.days[0]?.allocationMinor ?? 0),
                  )
                : messages.dashboard.dailySpending}
            </h2>
          </div>
          {wide ? (
            <DailyBars
              points={data.dailySeries}
              month={month}
              currency={currency}
              exponent={exponent}
              allowanceFor={total ? allowanceFor : undefined}
            />
          ) : (
            <MonthCalendar
              points={data.dailySeries}
              month={month}
              today={todayInTimezone(settings.timezone)}
              currency={currency}
              exponent={exponent}
              allowanceFor={total ? allowanceFor : undefined}
              overDays={overDays}
            />
          )}
        </section>

        {data.expenseCategories.length ? (
          <div className={styles.twoUp}>
            <section className={styles.section}>
              <div className={styles.sectionTitle}>
                <h2>{messages.dashboard.expenseDistribution}</h2>
              </div>
              <CategoryBars
                items={data.expenseCategories}
                currency={currency}
                exponent={exponent}
                kind="expense"
              />
            </section>
            <section className={styles.section}>
              <div className={styles.sectionTitle}>
                <h2>{messages.dashboard.largest}</h2>
              </div>
              <div className={styles.compactList}>
                {largest.map((item) => (
                  <Link key={item.id} className={styles.compactRow} to={`/transactions/${item.id}`}>
                    <span className={styles.compactDay}>
                      {Number(item.occurredLocalDate.slice(5, 7))}/
                      {Number(item.occurredLocalDate.slice(8, 10))}
                    </span>
                    <span className={styles.compactTitle}>{item.title || item.category.name}</span>
                    {item.title ? (
                      <span className={styles.compactMeta}>{item.category.name}</span>
                    ) : null}
                    <MoneyText
                      className={styles.rowAmount}
                      amount={item.amountMinor}
                      currency={currency}
                      exponent={exponent}
                      kind="expense"
                      bare
                    />
                  </Link>
                ))}
              </div>
            </section>
          </div>
        ) : null}

        {data.incomeCategories.length ? (
          <section className={styles.section}>
            <div className={styles.sectionTitle}>
              <h2>{messages.dashboard.incomeDistribution}</h2>
            </div>
            <CategoryBars
              items={data.incomeCategories}
              currency={currency}
              exponent={exponent}
              kind="income"
            />
          </section>
        ) : null}

        <section className={styles.section}>
          <div className={styles.sectionTitle}>
            <h2>{messages.dashboard.monthlyTransactions}</h2>
            <span className={styles.sectionCount}>
              {messages.common.transactionCount(data.totals.transactionCount)}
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
                    showDate
                  />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title={messages.dashboard.emptyMonthTitle}>
              {messages.dashboard.emptyMonthBody}
            </EmptyState>
          )}
        </section>
      </div>
    </>
  );
}

function MonthBudgetNote({
  budget,
  format,
}: {
  budget: BudgetSummary;
  format: (value: number) => string;
}) {
  const { messages } = useI18n();
  const remaining = budget.remainingMinor;
  return (
    <span className={styles.heroNote}>
      {remaining >= 0
        ? messages.dashboard.monthBudgetSaved(format(budget.amountMinor))
        : messages.dashboard.monthBudgetOver(format(budget.amountMinor))}
      <strong className={remaining >= 0 ? styles.incomeText : styles.overText}>
        {format(remaining)}
      </strong>
    </span>
  );
}

function MonthCalendar({
  points,
  month,
  today,
  currency,
  exponent,
  allowanceFor,
  overDays,
}: {
  points: DailySeriesPoint[];
  month: string;
  today: string;
  currency: string;
  exponent: number;
  allowanceFor?: (date: string) => number | undefined;
  overDays: number;
}) {
  const { locale, messages } = useI18n();
  const firstWeekday = new Date(`${month}-01T12:00:00Z`).getUTCDay();
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" }).format(
      new Date(Date.UTC(2023, 0, 1 + index, 12)),
    ),
  );
  const largest = Math.max(0, ...points.map((point) => point.expenseMinor));
  const typicalAllowance = allowanceFor ? (allowanceFor(points[0]?.date ?? "") ?? 0) : 0;
  return (
    <div className={styles.calendar}>
      <div className={styles.calendarWeekdays} aria-hidden="true">
        {weekdays.map((name, index) => (
          <span key={index}>{name}</span>
        ))}
      </div>
      <div
        className={styles.calendarGrid}
        role="group"
        aria-label={messages.dashboard.calendarLabel(formatMonth(month, locale), overDays)}
      >
        {Array.from({ length: firstWeekday }, (_, index) => (
          <span key={`blank-${index}`} aria-hidden="true" />
        ))}
        {points.map((point, index) => {
          const allowance = allowanceFor?.(point.date);
          const level = heatLevel(
            point.expenseMinor,
            allowance ?? largest,
            allowance !== undefined,
          );
          const over = allowance !== undefined && point.expenseMinor > allowance;
          const label = `${Number(point.date.slice(5, 7))}/${Number(point.date.slice(8, 10))} ${messages.common.expense} ${formatMoneyMinor(point.expenseMinor, currency, exponent, locale)}`;
          const content = (
            <>
              {Number(point.date.slice(8, 10))}
              <span className={styles.heatDot} data-on={over || undefined} aria-hidden="true" />
            </>
          );
          return point.date > today ? (
            <span
              key={point.date}
              className={`${styles.heatCell} ${styles.heatFuture}`}
              aria-hidden="true"
            >
              {content}
            </span>
          ) : (
            <Link
              key={point.date}
              to={point.date === today ? "/today" : `/day/${point.date}`}
              className={styles.heatCell}
              data-level={level}
              aria-label={label}
              title={label}
              style={cssVars({ "--i": index })}
            >
              {content}
            </Link>
          );
        })}
      </div>
      <div className={styles.calendarLegend}>
        <span>{messages.dashboard.heatFew}</span>
        {[0, 1, 2, 3, 4].map((level) => (
          <span key={level} className={styles.legendSwatch} data-level={level} aria-hidden="true" />
        ))}
        <span>{messages.dashboard.heatMany}</span>
        {allowanceFor ? (
          <span className={styles.legendOver}>
            <span className={styles.heatDot} data-on aria-hidden="true" />
            {messages.dashboard.overLimitLegend(
              formatMinorBare(typicalAllowance, exponent, locale),
            )}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function DailyBars({
  points,
  month,
  currency,
  exponent,
  allowanceFor,
}: {
  points: DailySeriesPoint[];
  month: string;
  currency: string;
  exponent: number;
  allowanceFor?: (date: string) => number | undefined;
}) {
  const { locale, messages } = useI18n();
  const expenses = points.map((point) => ({ ...point, incomeMinor: 0 }));
  const allowance = allowanceFor?.(points[0]?.date ?? "");
  const scale = activityScale(expenses);
  const ceiling = Math.max(scale.ceiling, allowance ? allowance * 1.6 : 0, 1);
  const chartScale = { ...scale, ceiling };
  const ticks = [
    1,
    Math.ceil(points.length / 4),
    Math.ceil(points.length / 2),
    Math.ceil((points.length * 3) / 4),
    points.length,
  ];
  const pointLabel = (point: DailySeriesPoint) =>
    messages.dashboard.dailyChartPoint(
      point.date,
      formatMoneyMinor(point.incomeMinor, currency, exponent, locale),
      formatMoneyMinor(point.expenseMinor, currency, exponent, locale),
    );
  return (
    <>
      <div
        className={styles.dailyChart}
        role="img"
        aria-label={messages.dashboard.dailyChartLabel(formatMonth(month, locale))}
      >
        <div className={styles.dailyPlot}>
          {allowance ? (
            <span
              className={styles.allowanceLine}
              style={cssVars({ "--y": `${Math.min(100, (allowance / ceiling) * 100)}%` })}
            >
              <span>{formatMinorBare(allowance, exponent, locale)}</span>
            </span>
          ) : null}
          {points.map((point, index) => {
            const limit = allowanceFor?.(point.date);
            const over = limit === undefined || point.expenseMinor > limit;
            return (
              <span
                key={point.date}
                title={pointLabel(point)}
                className={`${styles.dailyBar} ${over ? styles.dailyBarOver : ""} ${
                  point.expenseMinor > ceiling ? styles.activityBarTruncated : ""
                }`}
                style={cssVars({
                  "--h": `${activityBarHeight(point.expenseMinor, chartScale)}%`,
                  "--i": index,
                })}
              />
            );
          })}
        </div>
        <div className={styles.dailyAxis} aria-hidden="true">
          {[...new Set(ticks)].map((day) => (
            <span key={day}>
              {Number(month.slice(5))}/{day}
            </span>
          ))}
        </div>
      </div>
      <ul className={styles.srOnly}>
        {points.map((point) => (
          <li key={point.date}>{pointLabel(point)}</li>
        ))}
      </ul>
    </>
  );
}
