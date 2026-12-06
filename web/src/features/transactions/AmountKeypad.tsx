import { useRef } from "react";
import { useI18n } from "../../i18n";
import { operatorSymbols } from "../../lib/expression";
import { StrokeIcon } from "../../components/ui";
import styles from "../../styles/ui.module.css";

type Key = { label: string; insert?: string; aria?: string; kind: "digit" | "op" | "back" };

/**
 * The calculator under the amount. It writes into the amount field so the field stays the
 * single source of truth; pressing ⌫ for half a second clears it.
 */
export function AmountKeypad({
  value,
  onChange,
  fractionDigits,
}: {
  value: string;
  onChange: (value: string) => void;
  fractionDigits: number;
}) {
  const { messages } = useI18n();
  const m = messages.entry;
  const holdTimer = useRef<number | undefined>(undefined);
  const op = (symbol: string, aria: string): Key => ({
    label: symbol,
    insert: ` ${symbol} `,
    aria,
    kind: "op",
  });
  const digit = (label: string): Key => ({ label, insert: label, kind: "digit" });
  const keys: Key[] = [
    digit("1"),
    digit("2"),
    digit("3"),
    op(operatorSymbols.divide, m.divide),
    digit("4"),
    digit("5"),
    digit("6"),
    op(operatorSymbols.multiply, m.multiply),
    digit("7"),
    digit("8"),
    digit("9"),
    op(operatorSymbols.subtract, m.subtract),
    fractionDigits > 0 ? digit(".") : digit("000"),
    digit("0"),
    { label: "", aria: m.backspace, kind: "back" },
    op(operatorSymbols.add, m.add),
  ];
  function press(key: Key) {
    if (key.kind === "back") {
      onChange(value.replace(/\s+$/, "").slice(0, -1).replace(/\s+$/, ""));
      return;
    }
    const trimmed = value.replace(/\s+$/, "");
    if (key.kind === "op") {
      if (!trimmed) return;
      const last = trimmed.at(-1)!;
      const base = /[+−×÷]/.test(last) ? trimmed.slice(0, -1).replace(/\s+$/, "") : trimmed;
      onChange(`${base}${key.insert}`);
      return;
    }
    if (key.label === "." && /\.\d*$/.test(trimmed.split(/[+−×÷]/).at(-1) ?? "")) return;
    onChange(`${value}${key.insert}`);
  }
  return (
    <div className={styles.keypad} role="group" aria-label={m.keypad}>
      {keys.map((key, index) => (
        <button
          key={`${key.label}-${index}`}
          type="button"
          className={`${styles.key} ${key.kind === "op" ? styles.keyOp : ""} ${key.label === "000" ? styles.keySmall : ""}`}
          aria-label={key.aria}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => press(key)}
          onPointerDown={
            key.kind === "back"
              ? () => {
                  holdTimer.current = window.setTimeout(() => onChange(""), 550);
                }
              : undefined
          }
          onPointerUp={
            key.kind === "back" ? () => window.clearTimeout(holdTimer.current) : undefined
          }
          onPointerLeave={
            key.kind === "back" ? () => window.clearTimeout(holdTimer.current) : undefined
          }
        >
          {key.kind === "back" ? <StrokeIcon name="backspace" size={24} /> : key.label}
        </button>
      ))}
    </div>
  );
}
