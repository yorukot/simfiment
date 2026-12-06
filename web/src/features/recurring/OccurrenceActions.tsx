import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../../api/client";
import type { Category, RecurringOccurrence, Settings } from "../../api/types";
import { useToast } from "../../components/Toast/ToastProvider";
import { AdaptiveModal, Button, NumericField, SelectField, TextField } from "../../components/ui";
import { zonedLocalToISO } from "../../lib/date";
import { currencySymbol, majorToMinor, minorToMajorInput, moneyInputBounds } from "../../lib/money";
import { useI18n } from "../../i18n";
import styles from "../../styles/ui.module.css";

export async function refreshRecurring(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["recurring-rules"] }),
    queryClient.invalidateQueries({ queryKey: ["recurring-occurrences"] }),
    queryClient.invalidateQueries({ queryKey: ["recurring-preview"] }),
    queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    queryClient.invalidateQueries({ queryKey: ["budgets"] }),
    queryClient.invalidateQueries({ queryKey: ["transactions"] }),
  ]);
}

/** Confirm, adjust-and-confirm, or skip a recurring occurrence. */
export function useOccurrenceActions() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { messages } = useI18n();
  const [adjusting, setAdjusting] = useState<RecurringOccurrence>();
  const confirm = useMutation({
    mutationFn: ({ id, override }: { id: number; override: Record<string, unknown> }) =>
      api.post(`/api/v1/recurring-occurrences/${id}/confirm`, override),
    onSuccess: async () => {
      await refreshRecurring(queryClient);
      setAdjusting(undefined);
      showToast({ message: messages.recurring.occurrenceConfirmed });
    },
  });
  const skip = useMutation({
    mutationFn: (id: number) => api.post(`/api/v1/recurring-occurrences/${id}/skip`, {}),
    onSuccess: async () => {
      await refreshRecurring(queryClient);
      showToast({ message: messages.recurring.occurrenceSkipped });
    },
  });
  return { confirm, skip, adjusting, setAdjusting };
}

type OccurrenceForm = { amount: string; categoryId?: number; title: string; occurredAt: string };

export function OccurrenceAdjustDialog({
  occurrence,
  settings,
  onClose,
  confirm,
}: {
  occurrence?: RecurringOccurrence;
  settings: Settings;
  onClose: () => void;
  confirm: ReturnType<typeof useOccurrenceActions>["confirm"];
}) {
  const { locale, messages } = useI18n();
  return (
    <AdaptiveModal
      open={Boolean(occurrence)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={messages.recurring.adjustOccurrence}
      description={messages.recurring.adjustDescription}
    >
      {occurrence ? (
        <AdjustForm
          key={occurrence.id}
          occurrence={occurrence}
          settings={settings}
          confirm={confirm}
          symbol={currencySymbol(locale, settings.currencyCode)}
        />
      ) : null}
    </AdaptiveModal>
  );
}

function AdjustForm({
  occurrence,
  settings,
  confirm,
  symbol,
}: {
  occurrence: RecurringOccurrence;
  settings: Settings;
  confirm: ReturnType<typeof useOccurrenceActions>["confirm"];
  symbol: string;
}) {
  const { messages } = useI18n();
  const [form, setForm] = useState<OccurrenceForm>({
    amount: minorToMajorInput(occurrence.amountMinor, settings.currencyExponent),
    categoryId: occurrence.category.id,
    title: occurrence.title,
    occurredAt: `${occurrence.scheduledOn}T12:00`,
  });
  const categories = useQuery({
    queryKey: ["categories", occurrence.kind],
    queryFn: ({ signal }) =>
      api.get<Category[]>(
        `/api/v1/categories?kind=${occurrence.kind}&includeArchived=false`,
        signal,
      ),
  });
  const amountMinor = majorToMinor(form.amount, settings.currencyExponent);
  const bounds = moneyInputBounds(settings.currencyExponent);
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!amountMinor) return;
        confirm.mutate({
          id: occurrence.id,
          override: {
            clientRequestId: crypto.randomUUID(),
            amountMinor,
            categoryId: form.categoryId,
            title: form.title,
            occurredAt: zonedLocalToISO(form.occurredAt, settings.timezone),
          },
        });
      }}
    >
      <NumericField
        label={messages.common.amount}
        value={form.amount}
        onValueChange={(amount) => setForm((value) => ({ ...value, amount }))}
        prefix={symbol}
        min={bounds.min}
        max={bounds.max}
        step={bounds.step}
        fractionDigits={settings.currencyExponent}
        required
        error={
          form.amount && amountMinor === undefined
            ? messages.common.invalidAmountForCurrency(
                settings.currencyCode,
                settings.currencyExponent,
              )
            : undefined
        }
        amount
      />
      <SelectField
        label={messages.common.category}
        value={form.categoryId ? String(form.categoryId) : ""}
        onValueChange={(value) =>
          setForm((current) => ({ ...current, categoryId: Number(value) || undefined }))
        }
        options={(categories.data ?? []).map((item) => ({
          value: String(item.id),
          label: item.name,
        }))}
        required
        disabled={categories.isPending}
      />
      <TextField
        label={messages.common.optionalTitle}
        value={form.title}
        maxLength={80}
        onChange={(event) => setForm((value) => ({ ...value, title: event.target.value }))}
      />
      <TextField
        label={messages.recurring.occurredAt}
        type="datetime-local"
        value={form.occurredAt}
        onChange={(event) => setForm((value) => ({ ...value, occurredAt: event.target.value }))}
        required
      />
      {confirm.error ? <p className={styles.formError}>{errorMessage(confirm.error)}</p> : null}
      <div className={styles.stickyAction}>
        <Button
          fullWidth
          type="submit"
          loading={confirm.isPending}
          disabled={!form.categoryId || amountMinor === undefined}
        >
          {messages.recurring.adjustAndConfirm}
        </Button>
      </div>
    </form>
  );
}
