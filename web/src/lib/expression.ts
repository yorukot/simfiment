import { MAX_AMOUNT_MINOR, majorToMinor } from "./money";

export const operatorSymbols = { add: "+", subtract: "−", multiply: "×", divide: "÷" } as const;

const operatorPattern = /[+\-−×÷*/]/;

/** True when the amount contains an operator after its first character. */
export function isExpression(value: string): boolean {
  return operatorPattern.test(value.trim().slice(1));
}

/**
 * Keeps only what the amount field understands and writes operators as the keypad shows them.
 */
export function normalizeAmountInput(value: string): string {
  return value
    .replace(/[*xX]/g, "×")
    .replace(/\//g, "÷")
    .replace(/-/g, "−")
    .replace(/[，,]/g, "")
    .replace(/[^0-9.+−×÷ ]/g, "");
}

type Token = { type: "number"; text: string } | { type: "op"; op: "+" | "−" | "×" | "÷" };

function tokenize(value: string): Token[] | undefined {
  const source = normalizeAmountInput(value).replace(/\s+/g, "");
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index]!;
    if (char === "+" || char === "−" || char === "×" || char === "÷") {
      tokens.push({ type: "op", op: char });
      index += 1;
      continue;
    }
    const match = /^(\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(index));
    if (!match) return undefined;
    tokens.push({ type: "number", text: match[1]! });
    index += match[1]!.length;
  }
  return tokens;
}

/**
 * Evaluates an amount such as `120 + 60` or `350 ÷ 2` into minor units.
 *
 * Terms that are added or subtracted are money and must respect the currency's decimals.
 * The right side of × and ÷ is a plain factor. A trailing operator is ignored so the total
 * stays visible while someone is still typing. Returns undefined for anything that is not
 * a positive amount within range.
 */
export function evaluateAmount(value: string, exponent: number): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!isExpression(trimmed)) return majorToMinor(normalizeAmountInput(trimmed), exponent);
  const tokens = tokenize(trimmed);
  if (!tokens?.length) return undefined;
  while (tokens.length && tokens[tokens.length - 1]!.type === "op") tokens.pop();
  if (!tokens.length || tokens[0]!.type !== "number") return undefined;

  let total = 0;
  let term: number | undefined;
  let sign = 1;
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index]!;
    if (token.type === "number") {
      const minor = majorToMinorAllowZero(token.text, exponent);
      if (minor === undefined) return undefined;
      term = minor;
      index += 1;
      continue;
    }
    const next = tokens[index + 1];
    if (!next || next.type !== "number" || term === undefined) return undefined;
    if (token.op === "×" || token.op === "÷") {
      const factor = Number(next.text);
      if (!Number.isFinite(factor)) return undefined;
      if (token.op === "÷" && factor === 0) return undefined;
      term = roundHalfAwayFromZero(token.op === "×" ? term * factor : term / factor);
      index += 2;
      continue;
    }
    total += sign * term;
    sign = token.op === "+" ? 1 : -1;
    term = undefined;
    index += 1;
  }
  if (term === undefined) return undefined;
  total += sign * term;
  if (!Number.isSafeInteger(total) || total < 1 || total > MAX_AMOUNT_MINOR) return undefined;
  return total;
}

function majorToMinorAllowZero(text: string, exponent: number): number | undefined {
  if (/^0*(?:\.0*)?$/.test(text)) return 0;
  return majorToMinor(text.startsWith(".") ? `0${text}` : text, exponent);
}

function roundHalfAwayFromZero(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value));
}
