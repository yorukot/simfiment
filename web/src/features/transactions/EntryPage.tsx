import type { Settings } from "../../api/types";
import { useI18n } from "../../i18n";
import { TransactionEntry } from "./TransactionEntry";
import styles from "../../styles/ui.module.css";

/** The app opens here: the amount is focused and the keypad is already up. */
export function EntryPage({
  settings,
  readOnly = false,
}: {
  settings: Settings;
  readOnly?: boolean;
}) {
  const { messages } = useI18n();
  return (
    <div className={styles.entryPage}>
      <h1 className={styles.srOnly}>{messages.entry.title}</h1>
      <TransactionEntry inline open={!readOnly} settings={settings} onClose={() => {}} />
    </div>
  );
}
