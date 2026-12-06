import { useEffect, useRef, useState } from "react";

/** easeOutCubic: fast at first, settling gently on the target. */
export function easeOutCubic(progress: number) {
  const clamped = Math.min(1, Math.max(0, progress));
  return 1 - (1 - clamped) ** 3;
}

/** The whole-number value between `from` and `to` at `progress` (0–1) of the tween. */
export function tweenValue(from: number, to: number, progress: number) {
  return Math.round(from + (to - from) * easeOutCubic(progress));
}

function prefersReducedMotion() {
  return (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Shows the first value as is, then rolls smoothly to each new value, so a total that
 * changes after recording or stepping a day counts towards its new figure instead of
 * jumping. Reduced motion shows the new value at once.
 */
export function useTweenedNumber(value: number, duration = 480) {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    if (prefersReducedMotion() || typeof requestAnimationFrame !== "function") {
      shownRef.current = value;
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = (now - start) / duration;
      const next = progress >= 1 ? value : tweenValue(from, value, progress);
      shownRef.current = next;
      setShown(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return shown;
}
