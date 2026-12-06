import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, errorMessage } from "../../api/client";
import type {
  Category,
  EntryLocation,
  ForeignAmountInput,
  Kind,
  Settings,
  Transaction,
} from "../../api/types";
import { useToast } from "../../components/Toast/ToastProvider";
import {
  AdaptiveModal,
  Button,
  CategoryIcon,
  ChoiceChipGroup,
  SegmentedControl,
  StrokeIcon,
  TextField,
} from "../../components/ui";
import { dateTimeInputInTimezone, todayInTimezone, zonedLocalToISO } from "../../lib/date";
import { cssVars } from "../../lib/cssVars";
import { evaluateAmount, isExpression, normalizeAmountInput } from "../../lib/expression";
import { convertMinor } from "../../lib/exchange";
import { currencySymbol, formatMinorBare } from "../../lib/money";
import { keypadQuery, useMediaQuery } from "../../lib/useMediaQuery";
import { useI18n } from "../../i18n";
import styles from "../../styles/ui.module.css";
import { BudgetLine } from "../budgets/BudgetBalance";
import { CurrencyPill, RateField, RateLine } from "../exchangeRates/ForeignAmountFields";
import { useForeignAmount } from "../exchangeRates/useForeignAmount";
import { SettlementFields } from "../settlements/SettlementFields";
import { AmountKeypad } from "./AmountKeypad";
import { useChipRows } from "./useChipRows";
import { useEntryLocation } from "./useEntryLocation";

type Props = {
  open: boolean;
  settings: Settings;
  onClose: () => void;
  inline?: boolean;
};

/** What the entry page shows, in place of a toast, after a save on the page itself. */
type SavedEntry = {
  id: number;
  kind: Kind;
  amountMinor: number;
  label: string;
  undone: boolean;
};

function newRequestID() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `request-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function TransactionEntry({ open, settings, onClose, inline = false }: Props) {
  const amountRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const savedRef = useRef<HTMLDivElement>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);
  const submittedAtRef = useRef<string | undefined>(undefined);
  // The live rate sent with the first attempt, so a retry sends the same body.
  const frozenRateRef = useRef<
    Pick<ForeignAmountInput, "currencyCode" | "rate" | "rateAsOf"> | undefined
  >(undefined);
  const amountId = useId();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { locale, messages } = useI18n();
  const showKeypad = useMediaQuery(keypadQuery);
  const [kind, setKind] = useState<Kind>("expense");
  const [amount, setAmount] = useState("");
  const defaultCurrency = settings.travelCurrencyCode || settings.currencyCode;
  const [currency, setCurrency] = useState(defaultCurrency);
  const [rateOpen, setRateOpen] = useState(false);
  const foreign = useForeignAmount(settings, currency);
  useEffect(() => setCurrency(defaultCurrency), [defaultCurrency]);
  const [categoryId, setCategoryId] = useState<number>();
  const [settlementEnabled, setSettlementEnabled] = useState(false);
  const [counterparty, setCounterparty] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [title, setTitle] = useState("");
  const [titleOpen, setTitleOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [occurredAt, setOccurredAt] = useState(() =>
    dateTimeInputInTimezone(new Date(), settings.timezone),
  );
  const [dateEdited, setDateEdited] = useState(false);
  const [locationEnabled, setLocationEnabled] = useState(settings.automaticLocationEnabled);
  const [addingCategory, setAddingCategory] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [requestId, setRequestId] = useState(newRequestID);
  const [saved, setSaved] = useState<SavedEntry>();
  // Starting the next amount retires the confirmation of the last one.
  useEffect(() => {
    if (amount) setSaved(undefined);
  }, [amount]);
  useEffect(() => {
    if (!saved) return;
    let timeout = 0;
    const hide = () => {
      // Never pull the undo button out from under keyboard focus.
      if (savedRef.current?.contains(document.activeElement))
        timeout = window.setTimeout(hide, 1500);
      else setSaved(undefined);
    };
    timeout = window.setTimeout(hide, saved.undone ? 3000 : 8000);
    return () => window.clearTimeout(timeout);
  }, [saved]);
  // Capture only for an active, verified entry, and refresh for each new transaction.
  const locationCapture = useEntryLocation(open && locationEnabled, requestId);
  const categoriesQuery = useQuery({
    queryKey: ["categories", kind],
    queryFn: ({ signal }) =>
      api.get<Category[]>(`/api/v1/categories?kind=${kind}&includeArchived=false`, signal),
    enabled: open,
  });
  // Bring the chosen category into view in the sideways-scrolling row on phones.
  useEffect(() => {
    chipsRef.current
      ?.querySelector("[data-pressed]")
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [categoryId]);
  useEffect(() => {
    if (!open) return;
    const timeout = window.setTimeout(() => amountRef.current?.focus(), 80);
    return () => window.clearTimeout(timeout);
  }, [open, requestId]);

  const createCategory = useMutation({
    mutationFn: () =>
      api.post<{ kind: Kind; name: string; iconKey: string }, Category>("/api/v1/categories", {
        kind,
        name: categoryName,
        iconKey: "",
      }),
    onSuccess: async (category) => {
      await queryClient.invalidateQueries({ queryKey: ["categories", kind] });
      setCategoryId(category.id);
      setCategoryName("");
      setAddingCategory(false);
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      const immediateLocation: EntryLocation | undefined = locationCapture.location;
      submittedAtRef.current ??= zonedLocalToISO(
        dateEdited ? occurredAt : dateTimeInputInTimezone(new Date(), settings.timezone),
        settings.timezone,
      );
      const entryAmount = evaluateAmount(amount, foreign.exponent) ?? 0;
      let foreignAmount = entryAmount ? foreign.payload(entryAmount) : undefined;
      if (foreignAmount?.rateSource === "live") {
        const frozen = frozenRateRef.current;
        if (frozen?.currencyCode === foreignAmount.currencyCode)
          foreignAmount = { ...foreignAmount, rate: frozen.rate, rateAsOf: frozen.rateAsOf };
        else frozenRateRef.current = foreignAmount;
      }
      const ledgerAmount = foreignAmount
        ? convertMinor(entryAmount, foreign.exponent, foreignAmount.rate, settings.currencyExponent)
        : entryAmount;
      return api.post<Record<string, unknown>, Transaction>("/api/v1/transactions", {
        clientRequestId: requestId,
        kind,
        amountMinor: ledgerAmount ?? 0,
        ...(foreignAmount ? { foreign: foreignAmount } : {}),
        categoryId,
        title,
        occurredAt: submittedAtRef.current,
        ...(settlementEnabled ? { settlement: { counterparty, dueOn } } : {}),
        locationIntent: !locationEnabled
          ? settings.automaticLocationEnabled
            ? "skip"
            : "none"
          : "capture",
        ...(immediateLocation ? { location: immediateLocation } : {}),
      });
    },
    onSuccess: async (transaction) => {
      await invalidateTransactionQueries(queryClient);
      if (transaction.locationStatus === "pending") {
        void locationCapture.capturePromise.current.then(async (result) => {
          try {
            if (result.ok)
              await api.put(`/api/v1/transactions/${transaction.id}/location`, result.location);
            else
              await api.post(`/api/v1/transactions/${transaction.id}/location-failure`, {
                reason: result.reason,
              });
            await invalidateTransactionQueries(queryClient);
          } catch {
            /* Location never changes the successful save outcome. */
          }
        });
      }
      closeDialog(true);
      resetAfterSuccess();
      if (inline) {
        // The page stays open for the next entry, so confirm in place instead of covering it.
        setSaved({
          id: transaction.id,
          kind: transaction.kind,
          amountMinor: transaction.amountMinor,
          label: transaction.title || transaction.category?.name || selectedCategory?.name || "",
          undone: false,
        });
        return;
      }
      showToast({
        message: messages.transactionEntry.recorded,
        actionLabel: messages.common.restore,
        onAction: async () => {
          await api.delete(`/api/v1/transactions/${transaction.id}`);
          await invalidateTransactionQueries(queryClient);
        },
      });
    },
    onError: (error) => {
      submittingRef.current = false;
      // A validation rejection has not created a transaction; allow correcting its date.
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 409
      ) {
        submittedAtRef.current = undefined;
        frozenRateRef.current = undefined;
      }
    },
  });
  const undoSaved = useMutation({
    mutationFn: (id: number) => api.delete(`/api/v1/transactions/${id}`),
    onSuccess: async (_, id) => {
      await invalidateTransactionQueries(queryClient);
      setSaved((current) => (current?.id === id ? { ...current, undone: true } : current));
      amountRef.current?.focus();
    },
    onError: (error) => showToast({ message: errorMessage(error), tone: "error" }),
  });
  function closeDialog(force = false) {
    if (create.isPending && !force) return;
    if (!inline) onClose();
  }
  function resetAfterSuccess() {
    submittedAtRef.current = undefined;
    frozenRateRef.current = undefined;
    setCurrency(defaultCurrency);
    setRateOpen(false);
    foreign.resetRate();
    submittingRef.current = false;
    setKind("expense");
    setAmount("");
    setCategoryId(undefined);
    setTitle("");
    setTitleOpen(false);
    setTimeOpen(false);
    setSettlementEnabled(false);
    setCounterparty("");
    setDueOn("");
    setDateEdited(false);
    setOccurredAt(dateTimeInputInTimezone(new Date(), settings.timezone));
    setLocationEnabled(settings.automaticLocationEnabled);
    setAddingCategory(false);
    setCategoryName("");
    setRequestId(newRequestID());
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!open || submittingRef.current) return;
    if (!create.isPending && amountMinor && categoryId) {
      submittingRef.current = true;
      create.mutate();
    }
  }
  const fields = create.error instanceof ApiError ? create.error.fields : {};
  // The typed amount is in the entry currency; amountMinor is what the ledger records.
  const entryMinor = evaluateAmount(amount, foreign.exponent);
  const amountMinor = foreign.toLedgerMinor(entryMinor);
  const expression = isExpression(amount);
  const localAmountError =
    amount.trim() && entryMinor === undefined && !/[+−×÷]\s*$/.test(amount)
      ? expression
        ? messages.entry.expressionInvalid
        : messages.common.invalidAmountForCurrency(currency, foreign.exponent)
      : entryMinor !== undefined && foreign.rateValid && amountMinor === undefined
        ? messages.travel.outOfRange
        : undefined;
  const amountError =
    fields.amountMinor ||
    fields["foreign.amountMinor"] ||
    fields["foreign.currencyCode"] ||
    localAmountError;
  const rateFieldOpen =
    foreign.isForeign &&
    (rateOpen || Boolean(fields["foreign.rate"]) || (!foreign.rate && !foreign.live.loading));
  const symbol = currencySymbol(locale, settings.currencyCode);
  const entrySymbol = currencySymbol(locale, currency);
  const statusText = !locationEnabled
    ? messages.transactionEntry.locationOff
    : locationCapture.status === "finding"
      ? messages.transactionEntry.locationFinding
      : locationCapture.status === "ready"
        ? messages.transactionEntry.locationReady
        : locationCapture.status === "permission_denied"
          ? messages.transactionEntry.locationDenied
          : messages.transactionEntry.locationUnavailable;
  const effectiveDateTime = dateEdited
    ? occurredAt
    : dateTimeInputInTimezone(new Date(), settings.timezone);
  const timeLabel =
    effectiveDateTime.slice(0, 10) === todayInTimezone(settings.timezone)
      ? effectiveDateTime.slice(11, 16)
      : `${Number(effectiveDateTime.slice(5, 7))}/${Number(effectiveDateTime.slice(8, 10))} ${effectiveDateTime.slice(11, 16)}`;
  const selectedCategory = categoriesQuery.data?.find((category) => category.id === categoryId);
  useChipRows(
    chipsRef,
    fieldsRef,
    `${open}:${showKeypad}:${(categoriesQuery.data ?? []).map((category) => category.name).join("|")}`,
  );
  const showSaved = saved && !amount && !amountError;
  const saveLabel =
    kind === "expense"
      ? messages.transactionEntry.saveExpense
      : messages.transactionEntry.saveIncome;
  const form = (
    <form
      className={`${styles.entryForm} ${inline ? styles.entryInline : ""}`}
      onSubmit={submit}
      noValidate
    >
      <div className={styles.entryFields} ref={fieldsRef}>
        <div className={styles.entryKind}>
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
        </div>
        <div className={styles.amountBlock}>
          <label className={styles.srOnly} htmlFor={amountId}>
            {messages.common.amount}
          </label>
          <div
            className={`${styles.amountDisplay} ${expression ? styles.amountDisplayExpression : ""}`}
          >
            <CurrencyPill
              settings={settings}
              currency={currency}
              onCurrencyChange={(code) => {
                setCurrency(code);
                setRateOpen(false);
              }}
              foreign={foreign}
              disabled={!open}
            />
            <input
              key={requestId}
              id={amountId}
              ref={amountRef}
              className={styles.amountInput}
              style={cssVars({ "--chars": Math.max(1, amount.length) })}
              value={amount}
              onChange={(event) => setAmount(normalizeAmountInput(event.target.value))}
              inputMode={showKeypad ? "none" : foreign.exponent > 0 ? "decimal" : "numeric"}
              autoComplete="off"
              placeholder="0"
              aria-invalid={amountError ? true : undefined}
              aria-describedby={amountError ? `${amountId}-error` : undefined}
              enterKeyHint="done"
            />
          </div>
          {expression ? (
            <output className={styles.amountResult} htmlFor={amountId} aria-live="polite">
              <span className={styles.amountSymbol}>{entrySymbol}</span>
              {entryMinor ? formatMinorBare(entryMinor, foreign.exponent, locale) : "—"}
            </output>
          ) : null}
          <div ref={savedRef} aria-live="polite">
            {showSaved ? (
              <p className={styles.savedLine}>
                {saved.undone ? (
                  messages.transactionEntry.undone
                ) : (
                  <>
                    <StrokeIcon name="check" size={16} className={styles.savedCheck} />
                    <span>{messages.transactionEntry.savedLine(saved.label)}</span>
                    <strong className={saved.kind === "income" ? styles.incomeText : undefined}>
                      {saved.kind === "income" ? "+" : "−"}
                      {formatMinorBare(saved.amountMinor, settings.currencyExponent, locale)}
                    </strong>
                    <button
                      type="button"
                      className={styles.savedUndo}
                      disabled={undoSaved.isPending}
                      onClick={() => undoSaved.mutate(saved.id)}
                    >
                      {messages.common.restore}
                    </button>
                  </>
                )}
              </p>
            ) : null}
          </div>
          {amountError ? (
            <span id={`${amountId}-error`} className={styles.fieldError}>
              {amountError}
            </span>
          ) : showSaved ? null : (
            <>
              <RateLine
                settings={settings}
                currency={currency}
                foreign={foreign}
                ledgerMinor={amountMinor}
                rateOpen={rateFieldOpen}
                onToggleRate={() => setRateOpen((value) => !value)}
              />
              <BudgetLine
                settings={settings}
                kind={kind}
                amountMinor={amountMinor}
                categoryId={categoryId}
                categoryName={selectedCategory?.name}
                enabled={open}
              />
            </>
          )}
        </div>
        {rateFieldOpen ? (
          <RateField
            settings={settings}
            currency={currency}
            foreign={foreign}
            error={fields["foreign.rate"]}
          />
        ) : null}
        <fieldset className={styles.choiceFieldset}>
          <legend className={styles.srOnly}>{messages.common.category}</legend>
          <div className={styles.categoryChips} ref={chipsRef}>
            <ChoiceChipGroup
              label={messages.common.category}
              value={categoryId ? String(categoryId) : undefined}
              onValueChange={(value) => setCategoryId(Number(value))}
              options={(categoriesQuery.data ?? []).map((category) => ({
                value: String(category.id),
                label: category.name,
                icon: <CategoryIcon iconKey={category.iconKey} width={18} height={18} />,
              }))}
            >
              <button
                type="button"
                className={styles.ghostChip}
                aria-expanded={addingCategory}
                onClick={() => setAddingCategory((value) => !value)}
              >
                {messages.transactionEntry.newCategory}
              </button>
            </ChoiceChipGroup>
          </div>
          {fields.categoryId ? (
            <span className={styles.fieldError}>{fields.categoryId}</span>
          ) : null}
          {addingCategory ? (
            <div className={styles.inlineForm}>
              <TextField
                label={messages.transactionEntry.newCategoryName}
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                maxLength={30}
                autoFocus
              />
              <Button
                variant="tonal"
                type="button"
                loading={createCategory.isPending}
                disabled={!categoryName.trim()}
                onClick={() => createCategory.mutate()}
              >
                {messages.transactionEntry.create}
              </Button>
            </div>
          ) : null}
          {createCategory.error ? (
            <span className={styles.fieldError}>{errorMessage(createCategory.error)}</span>
          ) : null}
        </fieldset>
        <div className={styles.entryOptions}>
          <button
            type="button"
            className={styles.optionButton}
            aria-expanded={titleOpen || Boolean(title)}
            onClick={() => {
              setTitleOpen((value) => !value || Boolean(title));
              window.setTimeout(() => titleRef.current?.focus(), 0);
            }}
          >
            <StrokeIcon name={title ? "title" : "plus"} size={17} strokeWidth={2} />
            <span className={styles.optionText}>{title || messages.entry.titleOption}</span>
          </button>
          <button
            type="button"
            className={styles.optionButton}
            aria-expanded={timeOpen}
            aria-label={messages.entry.timeOption(timeLabel)}
            onClick={() => setTimeOpen((value) => !value)}
          >
            <StrokeIcon name="clock" size={17} strokeWidth={2} />
            {timeLabel}
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={locationEnabled}
            className={styles.optionButton}
            aria-label={messages.transactionEntry.locationStatus(statusText)}
            title={messages.transactionEntry.attachLocationDescription}
            onClick={() => setLocationEnabled((value) => !value)}
          >
            <StrokeIcon name="pin" size={17} strokeWidth={2} />
            <span
              className={`${styles.statusDot} ${
                locationEnabled && locationCapture.status === "ready"
                  ? styles.statusReady
                  : locationEnabled && locationCapture.status === "finding"
                    ? styles.statusFinding
                    : ""
              }`}
              aria-hidden="true"
            />
            {statusText}
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={settlementEnabled}
            className={styles.optionButton}
            onClick={() => setSettlementEnabled((value) => !value)}
          >
            <StrokeIcon name="settle" size={17} strokeWidth={2} />
            {messages.entry.settlementOption}
          </button>
        </div>
        {titleOpen || title ? (
          <div className={styles.reveal}>
            <TextField
              ref={titleRef}
              label={messages.common.optionalTitle}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={80}
              placeholder={messages.transactionEntry.titlePlaceholder}
              error={fields.title}
            />
          </div>
        ) : null}
        {timeOpen ? (
          <div className={styles.reveal}>
            <TextField
              label={messages.common.dateTime}
              type="datetime-local"
              value={effectiveDateTime}
              max={dateTimeInputInTimezone(new Date(Date.now() + 5 * 60_000), settings.timezone)}
              onChange={(event) => {
                setDateEdited(true);
                setOccurredAt(event.target.value);
              }}
              error={fields.occurredAt}
            />
          </div>
        ) : null}
        <SettlementFields
          showSwitch={false}
          enabled={settlementEnabled}
          onEnabled={setSettlementEnabled}
          counterparty={counterparty}
          onCounterparty={setCounterparty}
          dueOn={dueOn}
          onDueOn={setDueOn}
          kind={kind}
          errors={fields}
        />
        {create.error ? (
          <p className={styles.formError} role="alert">
            {errorMessage(create.error)}
          </p>
        ) : null}
      </div>
      <div className={styles.entryActions}>
        {showKeypad ? (
          <AmountKeypad
            value={amount}
            onChange={(next) => setAmount(next)}
            fractionDigits={foreign.exponent}
          />
        ) : null}
        <Button
          fullWidth
          size="large"
          type="submit"
          loading={create.isPending}
          disabled={
            !open ||
            !categoryId ||
            amountMinor === undefined ||
            (settlementEnabled && !counterparty.trim())
          }
        >
          {saveLabel}
          {amountMinor ? (
            <span className={styles.saveAmount} aria-hidden="true">
              {kind === "expense" ? "−" : "+"}
              {symbol} {formatMinorBare(amountMinor, settings.currencyExponent, locale)}
            </span>
          ) : null}
        </Button>
      </div>
    </form>
  );
  if (inline) return form;
  return (
    <AdaptiveModal
      open={open}
      onOpenChange={(next) => {
        if (!next) closeDialog();
      }}
      title={messages.transactionEntry.title}
      description={messages.transactionEntry.description}
    >
      {form}
    </AdaptiveModal>
  );
}

export async function invalidateTransactionQueries(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    queryClient.invalidateQueries({ queryKey: ["budgets"] }),
    queryClient.invalidateQueries({ queryKey: ["transactions"] }),
    queryClient.invalidateQueries({ queryKey: ["transaction"] }),
    queryClient.invalidateQueries({ queryKey: ["recurring-occurrences"] }),
  ]);
}
