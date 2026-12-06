import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../../api/client";
import { Link } from "react-router-dom";
import type { Category, Kind, RecurringRule, Settings } from "../../api/types";
import { MoneyText } from "../../components/MoneyText";
import { EmptyState, ErrorState, PageLoading } from "../../components/States";
import { useToast } from "../../components/Toast/ToastProvider";
import { PageHeader } from "../../components/PageHeader";
import {
  ActionMenu,
  AdaptiveModal,
  Button,
  CategoryIcon,
  Icon,
  NumericField,
  SegmentedControl,
  SelectField,
  TextField,
} from "../../components/ui";
import { todayInTimezone } from "../../lib/date";
import { usePendingOccurrences } from "../inbox/useInbox";
import { refreshRecurring } from "./OccurrenceActions";
import { currencySymbol, majorToMinor, minorToMajorInput, moneyInputBounds } from "../../lib/money";
import { useI18n } from "../../i18n";
import styles from "../../styles/ui.module.css";

type Frequency = "weekly" | "monthly" | "yearly";
type RuleForm = {
  kind: Kind;
  amount: string;
  categoryId?: number;
  title: string;
  frequency: Frequency;
  interval: string;
  startOn: string;
};

export function RecurringPage({ settings }: { settings: Settings }) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { locale, messages } = useI18n();
  const frequencyOptions = [
    { value: "weekly", label: messages.common.week },
    { value: "monthly", label: messages.common.month },
    { value: "yearly", label: messages.common.year },
  ] satisfies Array<{ value: Frequency; label: string }>;
  const today = todayInTimezone(settings.timezone);
  const emptyRule = (): RuleForm => ({
    kind: "expense",
    amount: "",
    title: "",
    frequency: "monthly",
    interval: "1",
    startOn: today,
  });
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<RecurringRule>();
  const [form, setForm] = useState<RuleForm>(emptyRule);
  const rules = useQuery({
    queryKey: ["recurring-rules"],
    queryFn: ({ signal }) =>
      api.get<RecurringRule[]>("/api/v1/recurring-rules?includeArchived=false", signal),
  });
  const categories = useQuery({
    queryKey: ["categories", form.kind],
    queryFn: ({ signal }) =>
      api.get<Category[]>(`/api/v1/categories?kind=${form.kind}&includeArchived=false`, signal),
    enabled: showForm,
  });
  const pending = usePendingOccurrences();
  const refresh = () => refreshRecurring(queryClient);
  const saveRule = useMutation({
    mutationFn: () => {
      const body = {
        clientRequestId: crypto.randomUUID(),
        kind: form.kind,
        amountMinor: majorToMinor(form.amount, settings.currencyExponent) ?? 0,
        categoryId: form.categoryId,
        title: form.title,
        frequency: form.frequency,
        intervalCount: Number(form.interval),
        startOn: form.startOn,
      };
      return editing
        ? api.patch(`/api/v1/recurring-rules/${editing.id}`, body)
        : api.post("/api/v1/recurring-rules", body);
    },
    onSuccess: async () => {
      const wasEditing = Boolean(editing);
      await refresh();
      setShowForm(false);
      setEditing(undefined);
      showToast({
        message: wasEditing ? messages.recurring.ruleUpdated : messages.recurring.ruleCreated,
      });
    },
  });
  const stateRule = useMutation({
    mutationFn: ({ id, action }: { id: number; action: "enable" | "disable" | "archive" }) =>
      api.post(`/api/v1/recurring-rules/${id}/${action}`, {}),
    onSuccess: refresh,
  });

  function beginNewRule() {
    setEditing(undefined);
    setForm(emptyRule());
    setShowForm(true);
  }

  function beginEdit(rule: RecurringRule) {
    setEditing(rule);
    setForm({
      kind: rule.kind,
      amount: minorToMajorInput(rule.amountMinor, settings.currencyExponent),
      categoryId: rule.category.id,
      title: rule.title,
      frequency: rule.frequency,
      interval: String(rule.intervalCount),
      startOn: rule.startOn,
    });
    setShowForm(true);
  }

  if (rules.isPending) return <PageLoading />;
  if (rules.isError) return <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />;

  const categoryOptions = (categories.data ?? []).map((item) => ({
    value: String(item.id),
    label: item.name,
  }));
  const amountBounds = moneyInputBounds(settings.currencyExponent);
  const ruleAmountMinor = majorToMinor(form.amount, settings.currencyExponent);
  const amountError = (value: string, minor: number | undefined) =>
    value && minor === undefined
      ? messages.common.invalidAmountForCurrency(settings.currencyCode, settings.currencyExponent)
      : undefined;

  return (
    <>
      <PageHeader
        title={messages.nav.recurringRules}
        description={messages.recurring.ruleDescription}
        record={false}
        actions={
          <Button type="button" size="small" onClick={beginNewRule}>
            <Icon name="add" size={18} />
            {messages.recurring.newRule}
          </Button>
        }
      />
      {pending.data?.length ? (
        <p className={styles.notice}>
          <Link to="/inbox">
            {messages.command.confirmRecurring(pending.data.length)} → {messages.nav.inbox}
          </Link>
        </p>
      ) : null}
      {stateRule.error ? <p className={styles.formError}>{errorMessage(stateRule.error)}</p> : null}

      <AdaptiveModal
        open={showForm}
        onOpenChange={(open) => {
          setShowForm(open);
          if (!open) setEditing(undefined);
        }}
        title={editing ? messages.recurring.editRule : messages.recurring.createRule}
        description={messages.recurring.ruleDescription}
      >
        <form
          className={styles.form}
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (ruleAmountMinor) saveRule.mutate();
          }}
        >
          <SegmentedControl
            label={messages.common.transactionType}
            value={form.kind}
            onValueChange={(kind) =>
              setForm((value) => ({ ...value, kind, categoryId: undefined }))
            }
            options={[
              { value: "expense", label: messages.common.expense },
              { value: "income", label: messages.common.income },
            ]}
          />
          <NumericField
            label={messages.common.amount}
            value={form.amount}
            onValueChange={(amount) => setForm((value) => ({ ...value, amount }))}
            prefix={currencySymbol(locale, settings.currencyCode)}
            min={amountBounds.min}
            max={amountBounds.max}
            step={amountBounds.step}
            fractionDigits={settings.currencyExponent}
            required
            error={amountError(form.amount, ruleAmountMinor)}
            amount
          />
          <SelectField
            label={messages.common.category}
            value={form.categoryId ? String(form.categoryId) : ""}
            onValueChange={(value) =>
              setForm((current) => ({ ...current, categoryId: Number(value) || undefined }))
            }
            options={categoryOptions}
            required
            disabled={categories.isPending}
          />
          <TextField
            label={messages.common.optionalTitle}
            maxLength={80}
            value={form.title}
            onChange={(event) => setForm((value) => ({ ...value, title: event.target.value }))}
          />
          <div className={styles.twoColumnFields}>
            <NumericField
              label={messages.recurring.every}
              value={form.interval}
              onValueChange={(interval) => setForm((value) => ({ ...value, interval }))}
              min={1}
              max={100}
              required
            />
            <SelectField
              label={messages.recurring.frequency}
              value={form.frequency}
              onValueChange={(frequency) =>
                setForm((value) => ({ ...value, frequency: frequency as Frequency }))
              }
              options={frequencyOptions}
              required
            />
          </div>
          <TextField
            label={messages.recurring.startDate}
            type="date"
            value={form.startOn}
            onChange={(event) => setForm((value) => ({ ...value, startOn: event.target.value }))}
            required
          />
          {saveRule.error ? (
            <p className={styles.formError}>{errorMessage(saveRule.error)}</p>
          ) : null}
          <div className={styles.stickyAction}>
            <Button
              fullWidth
              type="submit"
              loading={saveRule.isPending}
              disabled={!form.categoryId || ruleAmountMinor === undefined}
            >
              {messages.recurring.saveRule}
            </Button>
          </div>
        </form>
      </AdaptiveModal>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>
          <h2>{messages.recurring.rules}</h2>
        </div>
        {rules.data.length ? (
          <div className={styles.list}>
            {rules.data.map((rule) => (
              <div key={rule.id} className={styles.ruleRow}>
                <span className={styles.rowCategoryIcon}>
                  <CategoryIcon iconKey={rule.category.iconKey} width={22} height={22} />
                </span>
                <div className={styles.rowGrow}>
                  <strong>{rule.title || rule.category.name}</strong>
                  <small>
                    {messages.recurring.ruleSummary(
                      rule.intervalCount,
                      rule.frequency === "weekly"
                        ? messages.common.week
                        : rule.frequency === "monthly"
                          ? messages.common.month
                          : messages.common.year,
                      rule.nextDueOn,
                      rule.enabled,
                    )}
                  </small>
                </div>
                <MoneyText
                  amount={rule.amountMinor}
                  currency={rule.currencyCode}
                  exponent={settings.currencyExponent}
                  kind={rule.kind}
                />
                <ActionMenu
                  items={[
                    {
                      label: messages.recurring.editRuleAction,
                      icon: "edit",
                      onSelect: () => beginEdit(rule),
                    },
                    {
                      label: rule.enabled
                        ? messages.recurring.disableRule
                        : messages.recurring.enableRule,
                      icon: rule.enabled ? "close" : "check",
                      onSelect: () =>
                        stateRule.mutate({
                          id: rule.id,
                          action: rule.enabled ? "disable" : "enable",
                        }),
                    },
                    {
                      label: messages.recurring.archiveRule,
                      icon: "archive",
                      danger: true,
                      separatorBefore: true,
                      onSelect: () => stateRule.mutate({ id: rule.id, action: "archive" }),
                    },
                  ]}
                />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title={messages.recurring.emptyRulesTitle}
            action={
              <Button variant="outlined" onClick={beginNewRule}>
                <Icon name="add" size={20} />
                {messages.recurring.createFirstRule}
              </Button>
            }
          >
            {messages.recurring.emptyRulesBody}
          </EmptyState>
        )}
      </section>
    </>
  );
}
