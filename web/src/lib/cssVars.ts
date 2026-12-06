import type { CSSProperties } from "react";

/** Typed helper for CSS custom properties in a `style` prop, such as `--i` for stagger. */
export function cssVars(values: Record<`--${string}`, string | number>): CSSProperties {
  return values as CSSProperties;
}
