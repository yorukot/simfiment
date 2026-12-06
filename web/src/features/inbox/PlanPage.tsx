import { useId } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/PageHeader";
import { StrokeIcon, type StrokeIconName } from "../../components/ui";
import { useI18n } from "../../i18n";
import styles from "../../styles/ui.module.css";

/** The fifth phone tab: the things you set up once and revisit. */
export function PlanPage() {
  const { messages } = useI18n();
  const id = useId();
  const items: Array<{ to: string; label: string; description: string; icon: StrokeIconName }> = [
    {
      to: "/budgets",
      label: messages.budget.title,
      description: messages.plan.budgets,
      icon: "budget",
    },
    {
      to: "/recurring",
      label: messages.nav.recurringRules,
      description: messages.plan.recurring,
      icon: "repeat",
    },
    {
      to: "/settlements",
      label: messages.settlement.title,
      description: messages.plan.settlements,
      icon: "settle",
    },
    {
      to: "/settings/categories",
      label: messages.settings.categories,
      description: messages.plan.categories,
      icon: "grid",
    },
    {
      to: "/settings",
      label: messages.nav.settings,
      description: messages.plan.settings,
      icon: "plan",
    },
  ];
  return (
    <>
      <PageHeader title={messages.plan.title} />
      <nav className={`${styles.pageBody} ${styles.list}`} aria-label={messages.plan.title}>
        {items.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className={styles.planRow}
            aria-label={item.label}
            aria-describedby={`${id}${item.to}`}
          >
            <span className={styles.rowCategoryIcon}>
              <StrokeIcon name={item.icon} size={18} />
            </span>
            <span className={styles.rowBody}>
              <span className={styles.rowMain}>
                <span className={styles.rowTitle}>{item.label}</span>
                <span className={styles.rowMeta} id={`${id}${item.to}`}>
                  {item.description}
                </span>
              </span>
              <StrokeIcon name="chevronRight" size={18} className={styles.planChevron} />
            </span>
          </Link>
        ))}
      </nav>
    </>
  );
}
