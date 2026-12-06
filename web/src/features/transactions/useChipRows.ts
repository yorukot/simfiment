import { useLayoutEffect, type RefObject } from "react";

/** How many rows of chips fit when `spare` pixels are left over with one row showing. */
export function chipRowsFor(spare: number, rowHeight: number, max = 3) {
  if (!(rowHeight > 0)) return 1;
  return Math.max(1, Math.min(max, 1 + Math.floor(spare / rowHeight)));
}

/** Wraps chips of these widths left to right at `width` and reports the result. */
export function wrapChips(widths: number[], width: number, gap: number) {
  let rows = 0;
  let line = 0;
  let widest = 0;
  for (const chip of widths) {
    if (rows === 0 || line + gap + chip > width) {
      rows += 1;
      line = chip;
    } else {
      line += gap + chip;
    }
    widest = Math.max(widest, line);
  }
  return { rows, widest };
}

/**
 * The width for a block of chips that wraps them into at most `rows` rows. It is the
 * visible width when that is enough, and wider (scrolling sideways) when it is not.
 * Returns undefined when the chips should stay in a single scrolling row.
 */
export function chipRowsWidth(widths: number[], visible: number, rows: number, gap: number) {
  if (rows <= 1 || widths.length < 2) return undefined;
  const total = widths.reduce((sum, chip) => sum + chip, 0) + gap * (widths.length - 1);
  if (total <= visible) return undefined;
  let width = Math.max(visible, Math.ceil(total / rows));
  while (wrapChips(widths, width, gap).rows > rows) width += 4;
  // Trim to the longest row so the scroll does not end in empty space; +1 absorbs rounding.
  return Math.ceil(wrapChips(widths, width, gap).widest) + 1;
}

/** Bottom edge of the area's content, measured from the top of its scrollable content. */
function contentHeight(area: HTMLElement) {
  const top = area.getBoundingClientRect().top - area.scrollTop;
  let bottom = 0;
  for (const child of Array.from(area.children)) {
    const rect = child.getBoundingClientRect();
    if (rect.height > 0) bottom = Math.max(bottom, rect.bottom - top);
  }
  return bottom + parseFloat(getComputedStyle(area).paddingBottom || "0");
}

/** Height a sheet could still grow by before it reaches its maximum. */
function sheetSpare(area: HTMLElement) {
  const sheet = area.closest<HTMLElement>("[role='dialog']");
  if (!sheet) return 0;
  const max = parseFloat(getComputedStyle(sheet).maxHeight);
  return Number.isFinite(max) ? max - sheet.getBoundingClientRect().height : 0;
}

/**
 * On phones the category chips scroll sideways. When the entry form has room to spare,
 * this lays them out in two or three rows instead, so more categories are in reach;
 * they still scroll when even three rows are not enough. It measures once per screen
 * size and category list, so opening a field never reshuffles the chips.
 */
export function useChipRows(
  scrollerRef: RefObject<HTMLElement | null>,
  areaRef: RefObject<HTMLElement | null>,
  layoutKey: string,
) {
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const area = areaRef.current;
    if (!scroller || !area) return;
    const layout = () => {
      scroller.style.removeProperty("--chip-rows-width");
      const block = scroller.firstElementChild;
      // Wider screens wrap the chips normally and do not scroll them.
      if (!block || getComputedStyle(scroller).overflowX !== "auto") return;
      const chips = Array.from(block.children);
      if (chips.length < 2) return;
      const widths = chips.map((chip) => chip.getBoundingClientRect().width);
      const blockStyle = getComputedStyle(block);
      const columnGap = parseFloat(blockStyle.columnGap) || 0;
      const rowHeight =
        chips[0]!.getBoundingClientRect().height + (parseFloat(blockStyle.rowGap) || 0);
      const scrollerStyle = getComputedStyle(scroller);
      const visible =
        scroller.clientWidth -
        parseFloat(scrollerStyle.paddingLeft || "0") -
        parseFloat(scrollerStyle.paddingRight || "0");
      const spare = area.clientHeight - contentHeight(area) + Math.max(0, sheetSpare(area));
      const width = chipRowsWidth(widths, visible, chipRowsFor(spare, rowHeight), columnGap);
      if (width) scroller.style.setProperty("--chip-rows-width", `${width}px`);
    };
    layout();
    let active = true;
    void document.fonts?.ready.then(() => {
      if (active) layout();
    });
    // Only a new screen size re-measures: the fields area itself grows as fields open.
    window.addEventListener("resize", layout);
    return () => {
      active = false;
      window.removeEventListener("resize", layout);
    };
  }, [scrollerRef, areaRef, layoutKey]);
}
