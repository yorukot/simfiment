import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import type { Meta, Session } from "../api/types";
import { EntryPage } from "../features/transactions/EntryPage";
import { BudgetsPage } from "../features/budgets/BudgetsPage";
import { SettlementsPage } from "../features/settlements/SettlementsPage";
import { TodayPage } from "../features/dashboards/TodayPage";
import { MonthPage } from "../features/dashboards/MonthPage";
import { RecurringPage } from "../features/recurring/RecurringPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { TransactionDetails } from "../features/transactions/TransactionDetails";
import { TransactionEntry } from "../features/transactions/TransactionEntry";
import { InboxPage } from "../features/inbox/InboxPage";
import { PlanPage } from "../features/inbox/PlanPage";
import { CommandMenu } from "../features/command/CommandMenu";
import { useInboxCount } from "../features/inbox/useInbox";
import { errorMessage } from "../api/client";
import { BrandMark } from "../components/Brand";
import { Button, Icon, StrokeIcon, type StrokeIconName } from "../components/ui";
import { useI18n } from "../i18n";
import { ShellContext } from "./shellContext";
import styles from "../styles/ui.module.css";

type BootstrapState = {
  readOnly: boolean;
  showPending: boolean;
  error?: unknown;
  onRetry: () => Promise<void>;
};

type NavItem = {
  to: string;
  label: string;
  icon: StrokeIconName;
  count?: number;
  match?: (path: string) => boolean;
};

const planPaths = ["/plan", "/budgets", "/recurring", "/settlements", "/settings"];

export function AppShell({
  session,
  meta,
  bootstrap,
}: {
  session: Session;
  meta: Meta;
  bootstrap?: BootstrapState;
}) {
  const { messages } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const readOnly = Boolean(bootstrap?.readOnly);
  const [entryOpen, setEntryOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const inboxCount = useInboxCount(!readOnly);
  const pendingGo = useRef(0);
  const path = location.pathname;
  const mainRef = useRef<HTMLElement>(null);
  // On desktop the panel scrolls rather than the window; start each page at its top.
  useEffect(() => {
    mainRef.current?.scrollTo?.({ top: 0 });
  }, [path]);
  const shell = useMemo(
    () => ({
      openEntry: () => setEntryOpen(true),
      openCommand: () => setCommandOpen(true),
      readOnly,
    }),
    [readOnly],
  );

  const tabs: NavItem[] = [
    { to: "/entry", label: messages.entry.record, icon: "entry" },
    {
      to: "/today",
      label: messages.nav.today,
      icon: "today",
      match: (value) => value === "/today" || value.startsWith("/day/"),
    },
    { to: "/month", label: messages.nav.month, icon: "month" },
    { to: "/inbox", label: messages.nav.inbox, icon: "inbox", count: inboxCount },
    {
      to: "/plan",
      label: messages.nav.plan,
      icon: "plan",
      match: (value) => planPaths.some((prefix) => value.startsWith(prefix)),
    },
  ];
  const primary: NavItem[] = [
    { to: "/inbox", label: messages.nav.inbox, icon: "inbox", count: inboxCount },
    tabs[1]!,
    { to: "/month", label: messages.nav.thisMonth, icon: "month" },
  ];
  const planning: NavItem[] = [
    { to: "/budgets", label: messages.budget.title, icon: "budget" },
    { to: "/recurring", label: messages.nav.recurringRules, icon: "repeat" },
    { to: "/settlements", label: messages.settlement.title, icon: "settle" },
    {
      to: "/settings/categories",
      label: messages.settings.categories,
      icon: "grid",
      match: (value) => value === "/settings/categories",
    },
  ];

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
        return;
      }
      if (readOnly || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']"))
        return;
      if (Date.now() - pendingGo.current < 1200) {
        pendingGo.current = 0;
        const destination = { t: "/today", m: "/month", i: "/inbox", p: "/plan" }[key];
        if (destination) {
          event.preventDefault();
          navigate(destination);
        }
        return;
      }
      if (key === "g") {
        pendingGo.current = Date.now();
        return;
      }
      if (key === "n" && location.pathname !== "/entry") {
        event.preventDefault();
        setEntryOpen(true);
      }
    }
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [readOnly, location.pathname, navigate]);

  return (
    <ShellContext.Provider value={shell}>
      {bootstrap?.readOnly && !bootstrap.error && !bootstrap.showPending ? (
        <span className={styles.srOnly} role="status">
          {messages.states.checkingLatest}
        </span>
      ) : null}
      {bootstrap?.error || bootstrap?.showPending ? (
        <div
          className={`${styles.syncBanner} ${styles.bootstrapBanner} ${bootstrap.error ? styles.syncBannerError : ""}`}
          role={bootstrap.error ? "alert" : "status"}
        >
          <Icon name={bootstrap.error ? "error" : "sync"} size={18} />
          <span>
            {bootstrap.error
              ? messages.states.cachedReadOnly(errorMessage(bootstrap.error))
              : messages.states.checkingLatest}
          </span>
          {bootstrap.error ? (
            <Button variant="outlined" type="button" onClick={() => void bootstrap.onRetry()}>
              {messages.states.retry}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div
        className={styles.appFrame}
        inert={readOnly || undefined}
        aria-busy={readOnly || undefined}
      >
        <aside className={styles.sidebar}>
          <div className={styles.brand}>
            <BrandMark />
            <span className={styles.brandName}>simfiment</span>
            <button
              type="button"
              className={styles.sidebarSearch}
              aria-label={messages.nav.searchCommand}
              onClick={() => setCommandOpen(true)}
            >
              <StrokeIcon name="search" size={17} strokeWidth={1.9} />
            </button>
          </div>
          <nav className={styles.sidebarNav} aria-label={messages.nav.primary}>
            {primary.map((item) => (
              <SidebarLink
                key={item.to}
                item={item}
                path={path}
                countLabel={messages.nav.inboxCount}
              />
            ))}
            <span className={styles.sidebarGroup}>{messages.nav.plan}</span>
            {planning.map((item) => (
              <SidebarLink
                key={item.to}
                item={item}
                path={path}
                countLabel={messages.nav.inboxCount}
              />
            ))}
          </nav>
          <SidebarLink
            item={{
              to: "/settings",
              label: messages.nav.settings,
              icon: "plan",
              match: (value) => value.startsWith("/settings") && value !== "/settings/categories",
            }}
            path={path}
            countLabel={messages.nav.inboxCount}
            className={styles.sidebarSettings}
          />
        </aside>
        <main className={styles.main} ref={mainRef}>
          <div className={styles.content}>
            <Routes>
              <Route path="/" element={<Navigate to="/entry" replace />} />
              <Route
                path="/entry"
                element={<EntryPage settings={session.settings} readOnly={readOnly} />}
              />
              <Route path="/inbox" element={<InboxPage settings={session.settings} />} />
              <Route path="/plan" element={<PlanPage />} />
              <Route path="/more" element={<Navigate to="/plan" replace />} />
              <Route path="/budgets" element={<BudgetsPage settings={session.settings} />} />
              <Route
                path="/settlements"
                element={<SettlementsPage settings={session.settings} />}
              />
              <Route path="/today" element={<TodayPage session={session} meta={meta} />} />
              <Route path="/day/:date" element={<TodayPage session={session} meta={meta} />} />
              <Route path="/month" element={<MonthPage settings={session.settings} />} />
              <Route path="/month/:month" element={<MonthPage settings={session.settings} />} />
              <Route path="/recurring" element={<RecurringPage settings={session.settings} />} />
              <Route
                path="/settings"
                element={<SettingsPage settings={session.settings} meta={meta} />}
              />
              <Route
                path="/settings/categories"
                element={<SettingsPage settings={session.settings} meta={meta} />}
              />
              <Route
                path="/settings/security"
                element={<SettingsPage settings={session.settings} meta={meta} />}
              />
              <Route
                path="/settings/location"
                element={<SettingsPage settings={session.settings} meta={meta} />}
              />
              <Route
                path="/transactions/:id"
                element={<TransactionDetails settings={session.settings} />}
              />
              <Route path="*" element={<Navigate to="/entry" replace />} />
            </Routes>
          </div>
        </main>
        <nav className={styles.bottomNav} aria-label={messages.nav.primary}>
          {tabs.map((item) => (
            <TabLink key={item.to} item={item} path={path} countLabel={messages.nav.inboxCount} />
          ))}
        </nav>
        <TransactionEntry
          open={entryOpen}
          settings={session.settings}
          onClose={() => setEntryOpen(false)}
        />
        <CommandMenu
          open={commandOpen && !readOnly}
          onOpenChange={setCommandOpen}
          settings={session.settings}
          onRecordForm={() => {
            setCommandOpen(false);
            setEntryOpen(true);
          }}
        />
      </div>
    </ShellContext.Provider>
  );
}

function isActive(item: NavItem, path: string) {
  return item.match ? item.match(path) : path === item.to || path.startsWith(`${item.to}/`);
}

function SidebarLink({
  item,
  path,
  countLabel,
  className = "",
}: {
  item: NavItem;
  path: string;
  countLabel: (label: string, count: number) => string;
  className?: string;
}) {
  const active = isActive(item, path);
  return (
    <Link
      to={item.to}
      className={`${styles.navLink} ${active ? styles.navLinkActive : ""} ${className}`}
      aria-current={active ? "page" : undefined}
      aria-label={item.count ? countLabel(item.label, item.count) : undefined}
    >
      <StrokeIcon name={item.icon} size={17} />
      <span className={styles.navLabel}>{item.label}</span>
      {item.count ? (
        <span className={styles.navCount} aria-hidden="true">
          {item.count}
        </span>
      ) : null}
    </Link>
  );
}

function TabLink({
  item,
  path,
  countLabel,
}: {
  item: NavItem;
  path: string;
  countLabel: (label: string, count: number) => string;
}) {
  const active = isActive(item, path);
  return (
    <Link
      to={item.to}
      className={`${styles.bottomLink} ${active ? styles.navLinkActive : ""}`}
      aria-current={active ? "page" : undefined}
      aria-label={item.count && !active ? countLabel(item.label, item.count) : undefined}
    >
      <StrokeIcon name={item.icon} size={24} />
      <span>{item.label}</span>
      {item.count && !active ? <span className={styles.tabDot} aria-hidden="true" /> : null}
    </Link>
  );
}
