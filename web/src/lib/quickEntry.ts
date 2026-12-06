import { evaluateAmount } from "./expression";

export type QuickEntryCategory = { id: number; name: string };

export type QuickEntry = {
  title: string;
  amountMinor?: number;
  /** Text after `#`, as typed. */
  categoryQuery?: string;
  category?: QuickEntryCategory;
  /** Categories that start with the typed text, for tab completion. */
  suggestions: QuickEntryCategory[];
};

const amountToken = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[+\-−×÷*/](?:\d+(?:\.\d+)?|\.\d+))*$/;

/**
 * Reads “item amount #category” in any order, e.g. `牛肉麵 180 #飲食` or `#交通 15`.
 * The last token that looks like an amount (a calculation such as `120+60` counts) is the
 * amount; `#…` picks a category by exact name or by a unique prefix; the rest is the title.
 */
export function parseQuickEntry(
  input: string,
  exponent: number,
  categories: QuickEntryCategory[],
): QuickEntry {
  const tokens = input.trim().split(/\s+/).filter(Boolean);
  let amountIndex = -1;
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    if (amountToken.test(tokens[index]!.replace(/,/g, ""))) {
      amountIndex = index;
      break;
    }
  }
  const categoryIndex = tokens.findIndex(
    (token) => token.startsWith("#") || token.startsWith("＃"),
  );
  const categoryQuery = categoryIndex >= 0 ? tokens[categoryIndex]!.slice(1) : undefined;
  const title = tokens
    .filter((_, index) => index !== amountIndex && index !== categoryIndex)
    .join(" ")
    .slice(0, 80);
  const normalized = categoryQuery?.toLocaleLowerCase();
  const suggestions =
    normalized === undefined
      ? []
      : categories.filter((category) => category.name.toLocaleLowerCase().startsWith(normalized));
  const exact = categories.find((category) => category.name.toLocaleLowerCase() === normalized);
  return {
    title,
    amountMinor:
      amountIndex >= 0
        ? evaluateAmount(tokens[amountIndex]!.replace(/,/g, ""), exponent)
        : undefined,
    categoryQuery,
    category: exact ?? (normalized && suggestions.length === 1 ? suggestions[0] : undefined),
    suggestions,
  };
}

/** Replaces the `#…` token with the chosen category's full name. */
export function completeCategory(input: string, name: string): string {
  if (/[#＃]\S*/.test(input)) return input.replace(/[#＃]\S*/, `#${name}`);
  return `${input.trimEnd()} #${name}`;
}
