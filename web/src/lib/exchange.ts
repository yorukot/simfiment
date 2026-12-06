import { MAX_AMOUNT_MINOR } from "./money";

const ratePattern = /^(0|[1-9]\d{0,8})(?:\.(\d{1,12}))?$/;

/** Parses the decimal rate format the server accepts: positive, up to 12 decimals. */
function parseRate(value: string): { numerator: bigint; scale: number } | undefined {
  const match = ratePattern.exec(value);
  if (!match) return undefined;
  const fraction = match[2] ?? "";
  const numerator = BigInt(`${match[1]}${fraction}`);
  if (numerator <= 0n) return undefined;
  return { numerator, scale: fraction.length };
}

export function isValidRate(value: string): boolean {
  return parseRate(value) !== undefined;
}

/**
 * Converts a foreign minor-unit amount into ledger minor units, rounding half up exactly
 * like the server. Returns undefined when the rate is invalid or the result is out of range.
 */
export function convertMinor(
  foreignMinor: number,
  foreignExponent: number,
  rate: string,
  baseExponent: number,
): number | undefined {
  const parsed = parseRate(rate);
  if (!parsed || !Number.isSafeInteger(foreignMinor) || foreignMinor <= 0) return undefined;
  const value = BigInt(foreignMinor) * parsed.numerator * 10n ** BigInt(baseExponent);
  const denominator = 10n ** BigInt(parsed.scale + foreignExponent);
  let quotient = value / denominator;
  if ((value % denominator) * 2n >= denominator) quotient += 1n;
  if (quotient < 1n || quotient > BigInt(MAX_AMOUNT_MINOR)) return undefined;
  return Number(quotient);
}

/** Keeps a typed rate to digits and one decimal point. */
export function normalizeRateInput(value: string): string {
  const cleaned = value.replace(/[，,]/g, ".").replace(/[^0-9.]/g, "");
  const [whole = "", ...rest] = cleaned.split(".");
  return rest.length ? `${whole}.${rest.join("")}` : whole;
}
