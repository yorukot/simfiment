import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Dialog } from "@base-ui/react/dialog";
import { api, errorMessage } from "../../api/client";
import type { Category, Kind, Settings, Transaction } from "../../api/types";
import { useToast } from "../../components/Toast/ToastProvider";
import { CategoryIcon, StrokeIcon, type StrokeIconName } from "../../components/ui";
import { dateTimeInputInTimezone, zonedLocalToISO } from "../../lib/date";
import { currencySymbol, formatMinorBare } from "../../lib/money";
import { completeCategory, parseQuickEntry } from "../../lib/quickEntry";
import { useI18n } from "../../i18n";
import { usePendingOccurrences } from "../inbox/useInbox";
import { budgetForDay, useBudgets } from "../budgets/BudgetBalance";
import { invalidateTransactionQueries } from "../transactions/TransactionEntry";
import styles from "../../styles/ui.module.css";

type Item = {
  id: string;
  group: string;
  label: string;
  detail?: string;
  right?: string;
  keys?: string[];
  icon?: StrokeIconName;
  categoryIcon?: string;
  primary?: boolean;
  disabled?: boolean;
  run: () => void;
};

/**
 * ⌘K: type “item amount #category” and press ↵ to record without leaving the keyboard, or
 * jump anywhere.
 */
export function CommandMenu({
  open,
  onOpenChange,
  settings,
  onRecordForm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
  onRecordForm: () => void;
}) {
  const { locale, messages } = useI18n();
  const m = messages.command;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<Kind>("expense");
  const [active, setActive] = useState(0);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const categories = useQuery({
    queryKey: ["categories", kind],
    queryFn: ({ signal }) =>
      api.get<Category[]>(`/api/v1/categories?kind=${kind}&includeArchived=false`, signal),
    enabled: open,
  });
  const pending = usePendingOccurrences(open);
  const now = dateTimeInputInTimezone(new Date(), settings.timezone);
  const budgets = useBudgets(now.slice(0, 7), open);
  const parsed = useMemo(
    () => parseQuickEntry(text, settings.currencyExponent, categories.data ?? []),
    [text, settings.currencyExponent, categories.data],
  );
  const category = categories.data?.find((item) => item.id === parsed.category?.id);
  const earlier = useQuery({
    queryKey: ["transactions", "search", parsed.title],
    queryFn: ({ signal }) =>
      api.get<Transaction[]>(
        `/api/v1/transactions?q=${encodeURIComponent(parsed.title)}&limit=3`,
        signal,
      ),
    enabled: open && parsed.title.length > 0,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!open) return;
    setText("");
    setKind("expense");
    setActive(0);
  }, [open]);
  useEffect(() => setActive(0), [text, kind]);

  const record = useMutation({
    mutationFn: () =>
      api.post<Record<string, unknown>, Transaction>("/api/v1/transactions", {
        clientRequestId: requestId,
        kind,
        amountMinor: parsed.amountMinor,
        categoryId: category?.id,
        title: parsed.title,
        occurredAt: zonedLocalToISO(now, settings.timezone),
        locationIntent: settings.automaticLocationEnabled ? "skip" : "none",
      }),
    onSuccess: async (transaction) => {
      await invalidateTransactionQueries(queryClient);
      setRequestId(crypto.randomUUID());
      onOpenChange(false);
      showToast({
        message: m.recorded(transaction.title || transaction.category.name),
        actionLabel: messages.common.restore,
        onAction: async () => {
          await api.delete(`/api/v1/transactions/${transaction.id}`);
          await invalidateTransactionQueries(queryClient);
        },
      });
    },
  });

  const go = (to: string) => {
    onOpenChange(false);
    navigate(to);
  };
  const ready = Boolean(parsed.amountMinor && category);
  const symbol = currencySymbol(locale, settings.currencyCode);
  const amountText = parsed.amountMinor
    ? `${kind === "expense" ? "−" : "+"}${symbol} ${formatMinorBare(parsed.amountMinor, settings.currencyExponent, locale)}`
    : undefined;
  const budget =
    kind === "expense" && budgets.data
      ? budgetForDay(budgets.data.items, now.slice(0, 10), category?.id)
      : undefined;
  const budgetText =
    budget && parsed.amountMinor
      ? messages.entry.budgetLine(
          formatMinorBare(budget.day.availableMinor, settings.currencyExponent, locale),
          formatMinorBare(
            budget.day.availableMinor - parsed.amountMinor,
            settings.currencyExponent,
            locale,
          ),
        )
      : undefined;
  const query = text.trim().toLocaleLowerCase();
  const looksLikeEntry = /\d/.test(text) || text.includes("#");

  const items: Item[] = [];
  if (text.trim()) {
    items.push({
      id: "record",
      group: "",
      primary: true,
      label: kind === "expense" ? m.recordExpense : m.recordIncome,
      detail: ready
        ? [parsed.title, category?.name, now.slice(11, 16), budgetText].filter(Boolean).join(" · ")
        : !parsed.amountMinor
          ? m.needsAmount
          : m.needsCategory,
      right: amountText,
      keys: ["↵"],
      icon: "plus",
      run: () => (ready ? record.mutate() : onRecordForm()),
    });
    if (!category && parsed.suggestions.length > 1)
      for (const suggestion of parsed.suggestions.slice(0, 5)) {
        const full = categories.data?.find((item) => item.id === suggestion.id);
        items.push({
          id: `category-${suggestion.id}`,
          group: messages.common.category,
          label: suggestion.name,
          categoryIcon: full?.iconKey ?? "",
          run: () => {
            setText(completeCategory(text, suggestion.name));
            inputRef.current?.focus();
          },
        });
      }
  }
  const actions: Item[] = [
    {
      id: "kind",
      group: m.actions,
      label: kind === "expense" ? m.switchToIncome : m.switchToExpense,
      keys: ["I"],
      icon: "settle",
      run: () => setKind((value) => (value === "expense" ? "income" : "expense")),
    },
    {
      id: "form",
      group: m.actions,
      label: m.openForm,
      keys: ["N"],
      icon: "entry",
      run: onRecordForm,
    },
  ];
  if (pending.data?.length)
    actions.push({
      id: "confirm",
      group: m.actions,
      label: m.confirmRecurring(pending.data.length),
      keys: ["G", "I"],
      icon: "repeat",
      run: () => go("/inbox"),
    });
  const destinations: Item[] = [
    { id: "today", label: messages.nav.today, keys: ["G", "T"], to: "/today" },
    { id: "month", label: messages.nav.thisMonth, keys: ["G", "M"], to: "/month" },
    { id: "inbox", label: messages.nav.inbox, keys: ["G", "I"], to: "/inbox" },
    { id: "budgets", label: messages.budget.title, to: "/budgets" },
    { id: "recurring", label: messages.nav.recurringRules, to: "/recurring" },
    { id: "settlements", label: messages.settlement.title, to: "/settlements" },
    { id: "categories", label: messages.settings.categories, to: "/settings/categories" },
    { id: "settings", label: messages.nav.settings, to: "/settings" },
  ].map(({ to, ...item }) => ({
    ...item,
    group: m.goTo,
    icon: "arrow" as const,
    run: () => go(to),
  }));
  const matches = (item: Item) =>
    !query || looksLikeEntry || item.label.toLocaleLowerCase().includes(query);
  items.push(...actions.filter(matches));
  if (!looksLikeEntry) items.push(...destinations.filter(matches));
  if (parsed.title && earlier.data?.length)
    for (const item of earlier.data)
      items.push({
        id: `earlier-${item.id}`,
        group: m.earlier(parsed.title),
        label: `${item.title || item.category.name} · ${Number(item.occurredLocalDate.slice(5, 7))}/${Number(item.occurredLocalDate.slice(8, 10))}`,
        right: `${item.kind === "expense" ? "−" : "+"}${formatMinorBare(item.amountMinor, settings.currencyExponent, locale)}`,
        categoryIcon: item.category.iconKey,
        run: () => go(`/transactions/${item.id}`),
      });

  const safeActive = Math.min(active, Math.max(0, items.length - 1));
  function keydown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((safeActive + step + items.length) % Math.max(1, items.length));
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      const item = items[safeActive];
      if (item && !record.isPending) item.run();
    } else if (event.key === "Tab" && parsed.categoryQuery !== undefined && parsed.suggestions[0]) {
      event.preventDefault();
      setText(completeCategory(text, parsed.suggestions[0].name));
    }
  }

  let lastGroup = "";
  return (
    <Dialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.commandBackdrop} />
        <Dialog.Viewport className={styles.commandViewport}>
          <Dialog.Popup
            className={styles.commandPopup}
            aria-label={m.label}
            initialFocus={inputRef}
          >
            <div className={styles.commandInput}>
              <StrokeIcon name="search" size={18} strokeWidth={2} />
              <input
                ref={inputRef}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={keydown}
                placeholder={m.placeholder}
                aria-label={m.input}
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={
                  items[safeActive] ? `${listId}-${items[safeActive].id}` : undefined
                }
                autoComplete="off"
                spellCheck={false}
              />
              <kbd aria-hidden="true">esc</kbd>
            </div>
            <div className={styles.commandList} id={listId} role="listbox" aria-label={m.label}>
              {items.length === 0 ? <p className={styles.commandEmpty}>{m.noMatches}</p> : null}
              {items.map((item, index) => {
                const header =
                  item.group && item.group !== lastGroup ? (
                    <span className={styles.commandGroup} role="presentation">
                      {item.group}
                    </span>
                  ) : null;
                lastGroup = item.group;
                return (
                  <div key={item.id} role="presentation">
                    {header}
                    <div
                      id={`${listId}-${item.id}`}
                      role="option"
                      aria-selected={index === safeActive}
                      className={`${styles.commandItem} ${item.primary ? styles.commandPrimary : ""}`}
                      onMouseMove={() => setActive(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => item.run()}
                    >
                      {item.categoryIcon !== undefined ? (
                        <CategoryIcon iconKey={item.categoryIcon} width={16} height={16} />
                      ) : item.icon ? (
                        <StrokeIcon
                          name={item.icon}
                          size={item.primary ? 18 : 16}
                          strokeWidth={1.9}
                        />
                      ) : null}
                      <span className={styles.commandText}>
                        <span>{item.label}</span>
                        {item.detail ? (
                          <span className={styles.commandDetail}>{item.detail}</span>
                        ) : null}
                      </span>
                      {item.right ? (
                        <span className={styles.commandRight}>{item.right}</span>
                      ) : null}
                      {item.keys ? (
                        <span className={styles.commandKeys} aria-hidden="true">
                          {item.keys.map((key) => (
                            <kbd key={key}>{key}</kbd>
                          ))}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {record.error ? (
                <p className={styles.formError} role="alert">
                  {errorMessage(record.error)}
                </p>
              ) : null}
            </div>
            <div className={styles.commandFooter} aria-hidden="true">
              <span>{m.hint}</span>
              <span className={styles.commandFooterKeys}>
                <span>{m.keysSelect}</span>
                <span>{m.keysRun}</span>
                <span>{m.keysComplete}</span>
              </span>
            </div>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
