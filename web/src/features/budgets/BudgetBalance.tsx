import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import type { BudgetDay, BudgetSummary, Kind, MonthlyBudgets, Settings } from "../../api/types";
import { useI18n } from "../../i18n";
import { formatMinorBare } from "../../lib/money";
import { useLocalDate } from "../../lib/useLocalDate";
import styles from "../../styles/ui.module.css";

export function useBudgets(month: string, enabled = true) {
  return useQuery({
    queryKey: ["budgets", month],
    queryFn: ({ signal }) => api.get<MonthlyBudgets>(`/api/v1/budgets?month=${month}`, signal),
    enabled,
    refetchOnWindowFocus: true,
  });
}

/** The budget that governs a date: the category's own when it has one, else the total. */
export function budgetForDay(
  items: BudgetSummary[],
  date: string,
  categoryId?: number,
): { item: BudgetSummary; day: BudgetDay } | undefined {
  const candidates = [
    categoryId ? items.find((item) => item.categoryId === categoryId) : undefined,
    items.find((item) => item.categoryId === 0),
  ];
  for (const item of candidates) {
    const day = item?.days.find((entry) => entry.date === date);
    if (item && day) return { item, day };
  }
  return undefined;
}

/**
 * One quiet line under the amount: what is left today and what will be left after this entry.
 */
export function BudgetLine({
  settings,
  kind,
  amountMinor,
  categoryId,
  categoryName,
  enabled = true,
}: {
  settings: Settings;
  kind: Kind;
  amountMinor?: number;
  categoryId?: number;
  categoryName?: string;
  enabled?: boolean;
}) {
  const { locale, messages } = useI18n();
  const m = messages.entry;
  const date = useLocalDate(settings.timezone);
  const budgets = useBudgets(date.slice(0, 7), enabled);
  if (!enabled || budgets.isPending || budgets.isError) return <p className={styles.budgetLine} />;
  if (!budgets.data.items.length)
    return (
      <p className={styles.budgetLine}>
        <Link to="/budgets">
          {m.noBudget} · {messages.budget.edit}
        </Link>
      </p>
    );
  const match = budgetForDay(budgets.data.items, date, kind === "expense" ? categoryId : undefined);
  if (!match) return <p className={styles.budgetLine} />;
  const format = (value: number) =>
    formatMinorBare(Math.abs(value), settings.currencyExponent, locale);
  const available = match.day.availableMinor;
  const named = match.item.categoryId !== 0 && categoryName;
  if (available < 0)
    return (
      <p className={`${styles.budgetLine} ${styles.overText}`} aria-live="polite">
        {named ? `${categoryName} · ` : ""}
        {m.budgetOver(format(available))}
      </p>
    );
  if (kind !== "expense" || !amountMinor)
    return (
      <p className={styles.budgetLine} aria-live="polite">
        {named
          ? m.budgetLineCategoryIdle(categoryName, format(available))
          : m.budgetLineIdle(format(available))}
      </p>
    );
  const after = available - amountMinor;
  const afterText = `${after < 0 ? "−" : ""}${format(after)}`;
  const text = named
    ? m.budgetLineCategory(categoryName, format(available), afterText)
    : m.budgetLine(format(available), afterText);
  const split = text.lastIndexOf(afterText);
  return (
    <p className={styles.budgetLine} aria-live="polite">
      {text.slice(0, split)}
      <strong className={after < 0 ? styles.overText : undefined}>{afterText}</strong>
      {text.slice(split + afterText.length)}
    </p>
  );
}
