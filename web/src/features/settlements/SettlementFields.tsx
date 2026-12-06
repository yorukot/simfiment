import type { Kind } from "../../api/types";
import { SwitchField, TextField } from "../../components/ui";
import { useI18n } from "../../i18n";
import styles from "../../styles/ui.module.css";

export function SettlementFields({
  enabled,
  onEnabled,
  counterparty,
  onCounterparty,
  dueOn,
  onDueOn,
  kind,
  errors = {},
  showSwitch = true,
}: {
  enabled: boolean;
  onEnabled: (value: boolean) => void;
  counterparty: string;
  onCounterparty: (value: string) => void;
  dueOn: string;
  onDueOn: (value: string) => void;
  kind: Kind;
  errors?: Record<string, string>;
  /** False when an option chip elsewhere already turns tracking on and off. */
  showSwitch?: boolean;
}) {
  const {
    messages: { settlement: m },
  } = useI18n();
  return (
    <>
      {showSwitch ? (
        <SwitchField
          label={m.enabled}
          description={
            enabled
              ? `${kind === "income" ? m.receivable : m.payable} · ${m.description}`
              : undefined
          }
          checked={enabled}
          onCheckedChange={onEnabled}
        />
      ) : enabled ? (
        <p className={styles.hint}>
          {kind === "income" ? m.receivable : m.payable} · {m.description}
        </p>
      ) : null}
      {enabled && (
        <div className={styles.reveal}>
          <TextField
            label={m.counterparty}
            value={counterparty}
            onChange={(e) => onCounterparty(e.target.value)}
            maxLength={80}
            required
            error={errors["settlement.counterparty"]}
          />
          <TextField
            label={m.dueOn}
            type="date"
            value={dueOn}
            onChange={(e) => onDueOn(e.target.value)}
            error={errors["settlement.dueOn"]}
          />
        </div>
      )}
    </>
  );
}
