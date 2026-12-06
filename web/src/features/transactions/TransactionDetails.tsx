import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { api, ApiError, errorMessage } from "../../api/client";
import type { Category, Kind, Settings, Transaction } from "../../api/types";
import { MoneyText } from "../../components/MoneyText";
import { ErrorState, PageLoading } from "../../components/States";
import { useToast } from "../../components/Toast/ToastProvider";
import {
  Button,
  Card,
  Icon,
  NumericField,
  SegmentedControl,
  SelectField,
  TextField,
} from "../../components/ui";
import { dateTimeInputInTimezone, zonedLocalToISO } from "../../lib/date";
import {
  currencySymbol,
  formatMoneyMinor,
  majorToMinor,
  minorToMajorInput,
  moneyInputBounds,
} from "../../lib/money";
import { useI18n } from "../../i18n";
import { PageHeader } from "../../components/PageHeader";
import styles from "../../styles/ui.module.css";
import { SettlementFields } from "../settlements/SettlementFields";
import {
  CurrencySelectField,
  RateField,
  formatRateDate,
} from "../exchangeRates/ForeignAmountFields";
import { useForeignAmount } from "../exchangeRates/useForeignAmount";
import { OpenStreetMapLocation } from "./OpenStreetMapLocation";
import { invalidateTransactionQueries } from "./TransactionEntry";

export function TransactionDetails({ settings }: { settings: Settings }) {
  const timezone = settings.timezone;
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { locale, messages } = useI18n();
  const transaction = useQuery({
    queryKey: ["transaction", id],
    queryFn: ({ signal }) => api.get<Transaction>(`/api/v1/transactions/${id}`, signal),
    enabled: /^\d+$/.test(id),
  });
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<Kind>("expense");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(settings.currencyCode);
  const foreign = useForeignAmount(settings, currency);
  const { keepStoredRate } = foreign;
  const [categoryId, setCategoryId] = useState<number>();
  const [settlementEnabled, setSettlementEnabled] = useState(false);
  const [counterparty, setCounterparty] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [title, setTitle] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const categories = useQuery({
    queryKey: ["categories", kind],
    queryFn: ({ signal }) =>
      api.get<Category[]>(`/api/v1/categories?kind=${kind}&includeArchived=false`, signal),
    enabled: editing,
  });
  useEffect(() => {
    if (!transaction.data) return;
    setKind(transaction.data.kind);
    const stored = transaction.data.foreign;
    if (stored) {
      // Editing keeps the rate locked in when the transaction was entered.
      setCurrency(stored.currencyCode);
      setAmount(minorToMajorInput(stored.amountMinor, stored.exponent));
      keepStoredRate(stored);
    } else {
      setCurrency(settings.currencyCode);
      setAmount(minorToMajorInput(transaction.data.amountMinor, settings.currencyExponent));
    }
    setCategoryId(transaction.data.category.id);
    setTitle(transaction.data.title);
    setSettlementEnabled(Boolean(transaction.data.settlement));
    setCounterparty(transaction.data.settlement?.counterparty ?? "");
    setDueOn(transaction.data.settlement?.dueOn ?? "");
    setOccurredAt(dateTimeInputInTimezone(new Date(transaction.data.occurredAt), timezone));
    // keepStoredRate only sets state; re-run when the loaded transaction changes.
  }, [settings.currencyCode, settings.currencyExponent, timezone, transaction.data]);
  const entryMinor = majorToMinor(amount, foreign.exponent);
  const amountMinor = foreign.toLedgerMinor(entryMinor);
  const edit = useMutation({
    mutationFn: () =>
      api.patch(`/api/v1/transactions/${id}`, {
        kind,
        amountMinor: amountMinor ?? 0,
        // Always explicit: a foreign amount with its rate, or an empty code to clear it.
        foreign: (entryMinor && foreign.payload(entryMinor)) || { currencyCode: "" },
        categoryId,
        title,
        occurredAt: zonedLocalToISO(occurredAt, timezone),
        settlement: {
          counterparty: settlementEnabled ? counterparty : "",
          dueOn: settlementEnabled ? dueOn : "",
        },
      }),
    onSuccess: async (item: unknown) => {
      queryClient.setQueryData(["transaction", id], item);
      await invalidateTransactionQueries(queryClient);
      setEditing(false);
      showToast({ message: messages.transactionDetails.updated });
    },
  });
  const complete = useMutation({
    mutationFn: () =>
      api.post<Record<string, never>, Transaction>(
        `/api/v1/transactions/${id}/${transaction.data?.settlement?.status === "pending" ? "complete" : "reopen"}`,
        {},
      ),
    onSuccess: async (item) => {
      queryClient.setQueryData(["transaction", id], item);
      await invalidateTransactionQueries(queryClient);
    },
  });
  const remove = useMutation({
    mutationFn: () => api.delete<Transaction>(`/api/v1/transactions/${id}`),
    onSuccess: async (item) => {
      queryClient.setQueryData(["transaction", id], item);
      await invalidateTransactionQueries(queryClient);
      showToast({
        message: messages.transactionDetails.deleted,
        actionLabel: messages.common.restore,
        onAction: async () => {
          const restored = await api.post(`/api/v1/transactions/${id}/restore`, {});
          queryClient.setQueryData(["transaction", id], restored);
          await invalidateTransactionQueries(queryClient);
        },
      });
    },
  });
  const restore = useMutation({
    mutationFn: () =>
      api.post<Record<string, never>, Transaction>(`/api/v1/transactions/${id}/restore`, {}),
    onSuccess: async (item) => {
      queryClient.setQueryData(["transaction", id], item);
      await invalidateTransactionQueries(queryClient);
      showToast({ message: messages.transactionDetails.restored });
    },
  });
  const removeLocation = useMutation({
    mutationFn: () => api.delete<Transaction>(`/api/v1/transactions/${id}/location`),
    onSuccess: async (item) => {
      queryClient.setQueryData(["transaction", id], item);
      await invalidateTransactionQueries(queryClient);
      showToast({ message: messages.transactionDetails.locationRemoved });
    },
  });
  const retryLocation = useMutation({
    mutationFn: async () => {
      if (!("geolocation" in navigator)) {
        return {
          item: await api.post<Record<string, string>, Transaction>(
            `/api/v1/transactions/${id}/location-failure`,
            { reason: "unsupported" },
          ),
          attached: false,
        };
      }
      try {
        const position = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 3000,
            maximumAge: 60_000,
          }),
        );
        const item = await api.put<Record<string, unknown>, Transaction>(
          `/api/v1/transactions/${id}/location`,
          {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyM: position.coords.accuracy,
            capturedAt: new Date(position.timestamp).toISOString(),
          },
        );
        return { item, attached: true };
      } catch (error) {
        const code = typeof error === "object" && error && "code" in error ? Number(error.code) : 0;
        const reason =
          code === 1
            ? "permission_denied"
            : code === 2
              ? "position_unavailable"
              : code === 3
                ? "timeout"
                : "unknown";
        return {
          item: await api.post<Record<string, string>, Transaction>(
            `/api/v1/transactions/${id}/location-failure`,
            { reason },
          ),
          attached: false,
        };
      }
    },
    onSuccess: async ({ item: updated, attached }) => {
      queryClient.setQueryData(["transaction", id], updated);
      await invalidateTransactionQueries(queryClient);
      showToast({
        message: attached
          ? messages.transactionDetails.locationAttached
          : messages.transactionDetails.locationUnavailable,
      });
    },
  });
  if (!/^\d+$/.test(id))
    return <ErrorState error={new Error(messages.transactionDetails.invalidId)} />;
  if (transaction.isPending) return <PageLoading />;
  if (transaction.isError)
    return <ErrorState error={transaction.error} onRetry={() => void transaction.refetch()} />;
  const item = transaction.data;
  const amountBounds = moneyInputBounds(foreign.exponent);
  const editFields = edit.error instanceof ApiError ? edit.error.fields : {};
  const occurred = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(item.occurredAt));
  const locationRetryEligible =
    item.source === "manual" &&
    item.locationStatus === "failed" &&
    !item.deletedAt &&
    !item.location &&
    Date.now() - new Date(item.createdAt).getTime() <= 5 * 60_000;
  const categoryOptions = (categories.data ?? []).map((category) => ({
    value: String(category.id),
    label: category.name,
  }));
  return (
    <>
      <PageHeader
        title={item.title || item.category.name}
        description={`${item.category.name} · ${occurred}`}
        record={false}
        actions={
          <Button variant="tonal" size="small" type="button" onClick={() => navigate(-1)}>
            <Icon name="chevronLeft" size={18} />
            {messages.transactionDetails.back}
          </Button>
        }
      />
      {item.deletedAt ? (
        <p className={styles.formError}>{messages.transactionDetails.deletedNotice}</p>
      ) : null}
      {editing ? (
        <Card>
          <form
            className={styles.form}
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (amountMinor) edit.mutate();
            }}
          >
            <SegmentedControl
              label={messages.common.transactionType}
              value={kind}
              onValueChange={(value) => {
                setKind(value);
                setCategoryId(undefined);
              }}
              options={[
                { value: "expense", label: messages.common.expense },
                { value: "income", label: messages.common.income },
              ]}
            />
            <CurrencySelectField
              settings={settings}
              currency={currency}
              onCurrencyChange={setCurrency}
              foreign={foreign}
            />
            <NumericField
              label={messages.common.amount}
              value={amount}
              onValueChange={setAmount}
              prefix={currencySymbol(locale, currency)}
              min={amountBounds.min}
              max={amountBounds.max}
              step={amountBounds.step}
              fractionDigits={foreign.exponent}
              required
              supportingText={
                foreign.isForeign && amountMinor !== undefined
                  ? `≈ ${formatMoneyMinor(amountMinor, settings.currencyCode, settings.currencyExponent, locale)}`
                  : undefined
              }
              error={
                editFields.amountMinor ||
                editFields["foreign.amountMinor"] ||
                editFields["foreign.currencyCode"] ||
                (amount && entryMinor === undefined
                  ? messages.common.invalidAmountForCurrency(currency, foreign.exponent)
                  : entryMinor !== undefined && foreign.rateValid && amountMinor === undefined
                    ? messages.travel.outOfRange
                    : undefined)
              }
              amount
            />
            {foreign.isForeign ? (
              foreign.rate === undefined && foreign.live.loading ? (
                <p className={styles.rateLine}>{messages.travel.loading}</p>
              ) : (
                <RateField
                  settings={settings}
                  currency={currency}
                  foreign={foreign}
                  error={editFields["foreign.rate"]}
                />
              )
            ) : null}
            <SelectField
              label={messages.common.category}
              value={categoryId ? String(categoryId) : ""}
              onValueChange={(value) => setCategoryId(Number(value) || undefined)}
              options={categoryOptions}
              required
              disabled={categories.isPending}
            />
            <TextField
              label={messages.common.optionalTitle}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={80}
            />
            <TextField
              label={messages.common.dateTime}
              type="datetime-local"
              value={occurredAt}
              onChange={(event) => setOccurredAt(event.target.value)}
              required
            />
            <SettlementFields
              enabled={settlementEnabled}
              onEnabled={setSettlementEnabled}
              counterparty={counterparty}
              onCounterparty={setCounterparty}
              dueOn={dueOn}
              onDueOn={setDueOn}
              kind={kind}
              errors={editFields}
            />
            {edit.error ? <p className={styles.formError}>{errorMessage(edit.error)}</p> : null}
            <div className={styles.actions}>
              <Button
                type="submit"
                loading={edit.isPending}
                disabled={!categoryId || amountMinor === undefined}
              >
                {messages.transactionDetails.saveChanges}
              </Button>
              <Button variant="text" type="button" onClick={() => setEditing(false)}>
                {messages.common.cancel}
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <Card padded={false}>
          <dl className={styles.detailsGrid}>
            <dt>{messages.common.amount}</dt>
            <dd>
              <MoneyText
                amount={item.amountMinor}
                currency={item.currencyCode}
                exponent={settings.currencyExponent}
                kind={item.kind}
              />
            </dd>
            {item.foreign && (
              <>
                <dt>{messages.travel.foreignAmount}</dt>
                <dd>
                  <MoneyText
                    amount={item.foreign.amountMinor}
                    currency={item.foreign.currencyCode}
                    exponent={item.foreign.exponent}
                    kind={item.kind}
                  />
                </dd>
                <dt>{messages.travel.exchangeRate}</dt>
                <dd>
                  {messages.travel.rateEquation(
                    item.foreign.currencyCode,
                    item.foreign.rate,
                    item.currencyCode,
                  )}
                  {" · "}
                  {item.foreign.rateSource === "manual"
                    ? messages.travel.manual
                    : messages.travel.live}
                  {item.foreign.rateAsOf
                    ? ` · ${messages.travel.asOf(formatRateDate(item.foreign.rateAsOf, locale))}`
                    : ""}
                </dd>
              </>
            )}
            {item.settlement && (
              <>
                <dt>{messages.settlement.counterparty}</dt>
                <dd>{item.settlement.counterparty}</dd>
                <dt>{messages.settlement.status}</dt>
                <dd>
                  {item.kind === "income"
                    ? messages.settlement.receivable
                    : messages.settlement.payable}{" "}
                  ·{" "}
                  {item.settlement.status === "pending"
                    ? messages.settlement.pending
                    : messages.settlement.completed}
                </dd>
                {item.settlement.dueOn && (
                  <>
                    <dt>{messages.settlement.dueOn}</dt>
                    <dd>{item.settlement.dueOn}</dd>
                  </>
                )}
              </>
            )}
            <dt>{messages.common.category}</dt>
            <dd>
              {item.category.name}
              {item.category.archivedAt ? ` (${messages.common.archived})` : ""}
            </dd>
            <dt>{messages.transactionDetails.title}</dt>
            <dd>{item.title || "—"}</dd>
            <dt>{messages.transactionDetails.occurredAt}</dt>
            <dd>{occurred}</dd>
            <dt>{messages.transactionDetails.source}</dt>
            <dd>
              {item.source === "manual"
                ? messages.transactionDetails.manualSource
                : messages.transactionDetails.recurringSource}
            </dd>
            <dt>{messages.transactionDetails.entryLocation}</dt>
            <dd>
              {item.location ? (
                <>
                  {item.location.latitude.toFixed(5)}, {item.location.longitude.toFixed(5)}
                  {item.location.accuracyM ? (
                    <small className={styles.locationAccuracy}>
                      {messages.transactionDetails.approximateMeters(
                        Math.round(item.location.accuracyM),
                      )}
                    </small>
                  ) : null}
                </>
              ) : item.locationStatus === "pending" ? (
                messages.transactionDetails.locationPending
              ) : item.locationStatus === "failed" ? (
                messages.transactionDetails.locationFailed
              ) : (
                messages.transactionDetails.locationNone
              )}
            </dd>
          </dl>
          {item.location ? <OpenStreetMapLocation location={item.location} /> : null}
        </Card>
      )}
      {complete.error && (
        <p className={styles.formError} role="alert">
          {errorMessage(complete.error)}
        </p>
      )}
      {!editing ? (
        <section className={styles.section}>
          <div className={styles.actions}>
            {!item.deletedAt ? (
              <>
                <Button variant="outlined" type="button" onClick={() => setEditing(true)}>
                  <Icon name="edit" size={19} />
                  {messages.transactionDetails.edit}
                </Button>
                {item.settlement && (
                  <Button
                    variant="outlined"
                    loading={complete.isPending}
                    onClick={() => complete.mutate()}
                  >
                    {item.settlement.status === "pending"
                      ? messages.settlement.complete
                      : messages.settlement.reopen}
                  </Button>
                )}
                {item.location ? (
                  <Button
                    variant="text"
                    type="button"
                    loading={removeLocation.isPending}
                    onClick={() => removeLocation.mutate()}
                  >
                    {messages.transactionDetails.removeLocation}
                  </Button>
                ) : null}
                {locationRetryEligible ? (
                  <Button
                    variant="text"
                    type="button"
                    loading={retryLocation.isPending}
                    onClick={() => retryLocation.mutate()}
                  >
                    {messages.transactionDetails.retryLocation}
                  </Button>
                ) : null}
                <Button
                  variant="danger"
                  type="button"
                  loading={remove.isPending}
                  onClick={() => remove.mutate()}
                >
                  <Icon name="delete" size={19} />
                  {messages.transactionDetails.delete}
                </Button>
              </>
            ) : (
              <Button type="button" loading={restore.isPending} onClick={() => restore.mutate()}>
                <Icon name="restore" size={19} />
                {messages.transactionDetails.restoreTransaction}
              </Button>
            )}
          </div>
          {remove.error || restore.error || removeLocation.error || retryLocation.error ? (
            <p className={styles.formError}>
              {errorMessage(
                remove.error || restore.error || removeLocation.error || retryLocation.error,
              )}
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
