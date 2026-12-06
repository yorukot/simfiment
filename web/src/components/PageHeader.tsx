import type { ReactNode } from "react";
import { useShell } from "../app/shellContext";
import { useI18n } from "../i18n";
import { StrokeIcon } from "./ui/strokeIcons";
import styles from "../styles/ui.module.css";

type Step = { label: string; onClick: () => void; disabled?: boolean };

/**
 * One header for every page. Phone: a large title with the date beside it. Desktop: a
 * 52 px bar along the top of the panel with the record button on the right.
 */
export function PageHeader({
  title,
  titleLabel,
  meta,
  previous,
  next,
  actions,
  description,
  record = true,
}: {
  title: ReactNode;
  titleLabel?: string;
  meta?: ReactNode;
  previous?: Step;
  next?: Step;
  actions?: ReactNode;
  description?: ReactNode;
  record?: boolean;
}) {
  const { messages } = useI18n();
  const shell = useShell();
  return (
    <>
      <header className={styles.pageHeader}>
        <div className={styles.pageTitle}>
          <h1 key={typeof title === "string" ? title : undefined} aria-label={titleLabel}>
            {title}
          </h1>
          {meta ? <span className={styles.pageMeta}>{meta}</span> : null}
        </div>
        {previous || next ? (
          <div className={styles.pageStepper}>
            {previous ? <StepButton step={previous} icon="chevronLeft" /> : null}
            {next ? <StepButton step={next} icon="chevronRight" /> : null}
          </div>
        ) : null}
        <div className={styles.pageActions}>
          {actions}
          {record && !shell.readOnly ? (
            <button
              type="button"
              className={`${styles.recordButton} ${styles.desktopOnly}`}
              onClick={shell.openEntry}
            >
              {messages.dashboard.recordCompact}
              <kbd aria-hidden="true">N</kbd>
            </button>
          ) : null}
        </div>
      </header>
      {description ? <p className={styles.pageLead}>{description}</p> : null}
    </>
  );
}

function StepButton({ step, icon }: { step: Step; icon: "chevronLeft" | "chevronRight" }) {
  return (
    <button
      type="button"
      className={styles.stepButton}
      aria-label={step.label}
      onClick={step.onClick}
      disabled={step.disabled}
    >
      <StrokeIcon name={icon} size={22} strokeWidth={2} />
    </button>
  );
}
