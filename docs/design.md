# Simfiment design

Simfiment should feel like a quiet ledger: paper, blue ink, and only as much on screen as
the decision at hand needs. This document describes the visual language, the screen
layouts, and the rules that keep new screens consistent with them.

The values here come from the redesign canvas "Simfiment 重新設計". The code is the source
of truth for exact values:

| What                         | Where                                                |
| ---------------------------- | ---------------------------------------------------- |
| Colour, shape, motion tokens | `web/src/styles/tokens.css`                          |
| Base type and focus styles   | `web/src/styles/global.css`                          |
| Screen layout and motion     | `web/src/styles/ui.module.css`                       |
| Shared controls              | `web/src/components/ui/` and `primitives.module.css` |
| Brand mark                   | `web/src/components/Brand.tsx`, `web/public/`        |

`docs/wireframes.md` predates this redesign and no longer matches the navigation or the
screens below.

## Principles

1. **Record first.** The app opens on the amount with the keypad up. Saving needs an
   amount and a category; everything else is optional and one tap away.
2. **One big number per screen.** Today shows what you can still spend; Month shows what
   you spent. Supporting figures are smaller and sit beside it, not in boxes.
3. **Expenses are ink, income is teal.** Spending is the normal case, so it is not
   coloured. Colour is reserved for income, warnings, and going over budget.
4. **Decisions in one place.** Recurring items to confirm and money owed to settle are
   gathered in 待處理 (Inbox) instead of being spread across settings pages.

## Colour

The palette is "ledger paper and blue ink". Four source colours derive both themes: navy
`#0C2C55`, deep teal `#296374`, slate blue `#629FAD`, and cream `#EDEDCE`.

| Role                   | Token           | Light     | Dark      |
| ---------------------- | --------------- | --------- | --------- |
| Page (phone)           | `--sim-bg`      | `#F7F7EE` | `#071A33` |
| Desktop window chrome  | `--sim-chrome`  | `#F0F0E2` | `#06152A` |
| Desktop panel, dialogs | `--sim-panel`   | `#FBFBF5` | `#0A2140` |
| Tonal fill (pressable) | `--sim-fill`    | `#EDEDCE` | `#102B4E` |
| Selected nav item      | `--sim-sel`     | `#EFEFDD` | `#102B4E` |
| Hairline               | `--sim-line`    | `#DCDCC4` | cream 13% |
| Input outline          | `--sim-outline` | `#7F8C98` | `#5A7290` |
| Text                   | `--sim-text`    | `#0C2C55` | `#EDEDCE` |
| Secondary text         | `--sim-text-2`  | `#3F5269` | `#B8C4CC` |
| Captions               | `--sim-text-3`  | `#5E6C7C` | `#8D9DAA` |
| Primary button         | `--sim-primary` | `#0C2C55` | `#EDEDCE` |
| Income                 | `--sim-income`  | `#296374` | `#629FAD` |
| Warning (little left)  | `--sim-warn`    | `#8A6A12` | `#D9B45A` |
| Over budget, errors    | `--sim-over`    | `#A8471E` | `#E89A6C` |

Rules:

- Use tokens, never literal colours, in components. The Material roles
  (`--md-sys-color-*`) that the shared primitives read are mapped onto these tokens.
- Expense amounts use `--sim-text`. Income uses `--sim-income` and always carries a `+`
  sign, so colour is never the only signal.
- `--sim-text-3` passes 4.5:1 on `--sim-bg` and `--sim-panel` but not on `--sim-fill`.
  Use `--sim-text-2` or `--sim-text` for text on a tonal fill.
- Charts run from few to many: `--sim-heat-0` to `--sim-heat-4` for the month calendar,
  `--sim-chart` for bars, and `--sim-chart-soft` for days under the daily allowance.

## Type

- Font stack: Inter for Latin and figures, Noto Sans TC for Chinese, then system fonts.
  The fonts are not bundled; devices without them fall back to the system UI font.
- All figures use tabular numerals (`font-feature-settings: "tnum"` on `body`) so
  columns of amounts line up.
- Phone page titles are 30 px / 650. Desktop panel titles are 15 px / 620, because the
  page's big number carries the hierarchy there.
- Section titles (`h2`) are 15 px / 600 in `--sim-text-2` on phones, 13 px in
  `--sim-text-3` on desktop.
- Hero figures are 56 px on phones and 44 px on desktop, weight 620, letter spacing
  −0.04 em. The currency sits before the number at about 43% of its size in
  `--sim-text-3` (`HeroMoney`).
- Everywhere else amounts are bare, without the currency symbol: `−180`, `+500`. The
  currency is set once for the whole ledger, so repeating it only adds noise.

## Containers

These rules replace cards as the default way to group content.

1. **Whitespace groups.** Sections are separated by space (36 px on phones, 44 px on
   desktop), not by boxes.
2. **A tonal fill means "you can press this".** Chips, keypad operators, secondary
   buttons, and icon circles use `--sim-fill`. Do not use it for static panels.
3. **Lines are for specific jobs:** inputs and focus rings, floating layers (dialogs,
   menus, ⌘K), tables, and the edges of navigation. Lists use 0.5 px hairlines that start
   where the text starts, not under the icon.
4. **Big numbers are never framed.**
5. **No frame inside a frame.** A dialog does not contain cards.

Shapes: 12 px for buttons, inputs, and the desktop panel; 14 px for dialogs and the ⌘K
menu; 20 px (full pill) for chips; circles for category icons and avatars.

## Brand

The mark is a double-arc S: two half circles of radius 4.5 that meet at the centre, drawn
with a 3.6 stroke and butt caps. The upper arc (money coming in) uses `--sim-mark-1`, the
lower arc (money going out) `--sim-mark-2`. `BrandMark` draws it in the sidebar and on
the sign-in pages.

App icons use the same geometry on a navy square with cream and slate-blue arcs. The
favicon inverts this to navy and teal on cream so it stays legible at 16 px. The PNG
sizes in `web/public/` were rendered from those SVGs. If you change the mark, re-render
`apple-touch-icon.png` (180), `pwa-192x192.png`, `pwa-512x512.png`,
`pwa-maskable-512x512.png` (full bleed), and `favicon-64x64.png`. The PWA manifest's
background and theme colour is `#071A33`.

## Layout

The layout switches at 900 px.

**Phone (below 900 px).** Content is one column, 20 px from the edges. A five-tab bar sits
at the bottom: 記帳 (entry), 今天 (today), 月份 (month), 待處理 (inbox), and 規劃 (plan).
The inbox tab shows a teal dot when something waits; its accessible name includes the
count. The page header is a large title with the date beside it and the previous and
next buttons on the right.

**Desktop (900 px and wider).** A 232 px sidebar sits on the window chrome colour: the
mark, a search button that opens ⌘K, then 待處理 (with its count), 今天, and 本月. Below
a 規劃 label come 預算, 週期規則, 借還款, and 分類, with 設定 at the bottom. Pages render
in a rounded panel that scrolls on its own. Its 52 px header holds the title, the date,
the steppers, and a 記一筆 button that shows its `N` shortcut. The header stays in place
while the panel scrolls.

Keyboard shortcuts on desktop: `N` records, `⌘K` or `Ctrl+K` opens the command menu, and
`G` then `T`, `M`, `I`, or `P` goes to today, month, inbox, or plan.

## Screens

### 記帳 (record)

From top to bottom: an expense or income switch; the amount, very large, with the
currency in front; one budget line ("今天剩 615，記下後剩 435"); category chips; a row of
options (標題, time, location, 借還款); then the keypad and the save button. The save
button repeats the amount, such as "儲存支出 −NT$ 180".

- The keypad is a calculator. `120 + 60` shows the expression small above a large `180`,
  and saves 180. Holding ⌫ clears the amount. The keypad appears on phones and on touch
  screens; with a hardware keyboard the amount field takes typed input, including
  operators. `web/src/lib/expression.ts` evaluates it: added and subtracted terms are
  money, the right side of × and ÷ is a plain factor, and the result is rounded half away
  from zero.
- On phones the keypad and save button stay fixed at the bottom, and the fields above
  the keypad scroll if they don't fit. Categories wrap into two or three rows when the
  screen has room and scroll sideways for the rest (`useChipRows`). On short screens they
  stay in one sideways row. The row count is measured once per screen size, so opening a
  field never reshuffles the chips.
- Options open in place: 標題 reveals the title field, the time opens a date and time
  field, location is a switch that shows its status, and 借還款 reveals the counterparty
  and due date.
- The currency in front of the amount is a tonal pill that opens a searchable currency
  list, with the ledger and travel currencies first. Travel mode only changes the default.
  With a foreign currency, the line under the amount reads "≈ NT$ 253 · 1 JPY = 0.2105 TWD
  · 12/6 更新"; the rate is a quiet text button that opens a manual rate field, and the
  save button shows the converted ledger amount. Rows add the original amount to their
  meta line ("飲食 · 12:31 · ¥1,200").
- After a save the form resets to an expense and stays open for the next entry. The
  budget line briefly becomes "✓ 已記下 飲食 −180 [復原]" instead of a toast, so nothing
  covers the keypad. Typing the next amount, or eight seconds, clears it.

### 今天 (today)

- Hero: "今天還可以花" with the amount left for the day, a "剩 15%" badge (warning colour
  at 20% or less, over colour when negative), a progress bar, and the formula ("今日額度
  500 ＋ 昨日結餘 180 − 已花 580"). Without a budget the hero shows the day's spending and
  a link to set a budget.
- Beside or below it: income, expense, and net as three plain figures.
- 交易: the day's transactions as a hairline list, followed by 今日支出分布 (spending by
  category).

### 月份 (month)

- Hero: the month's spending, with "預算 15,000，省下 1,140" (or 超支) underneath.
- Figures: income, net, number of entries, and the number of days over the daily
  allowance when a budget exists.
- Daily spending: on phones, a heat-map calendar. Each day is tappable, and a small dot
  marks days over the allowance. On desktop, a bar chart with a dashed line at the daily
  allowance. Both have text alternatives: link labels on the calendar, and a hidden list
  beside the chart.
- 分類 bars and 最大的幾筆 (the largest expenses) side by side on desktop, then the
  month's transactions.

### 待處理 (inbox)

- 週期項目: each due recurring item, with 確認記帳, 調整 (adjust and confirm), and
  略過這次. Nothing is recorded until it is confirmed.
- 借還款: open debts, with a summary ("別人欠我 320 · 我欠 450"), the due date in the
  warning colour within a week and in the over colour when late, and a ✓ button to mark
  the debt settled.
- 接下來 30 天: what the recurring rules will bring.

### 規劃 (plan)

A list of 預算, 週期規則, 借還款, 分類, and 設定, each with a one-line description. The
recurring rules page now holds only the rules. Due items live in the inbox.

### ⌘K command menu

Typing "品名 金額 #分類" (for example `牛肉麵 180 #飲食`) and pressing ↵ records the
transaction without opening the form. The first row previews the result, including the
budget effect. Tab completes a category from its prefix. The same box offers actions
(switch to income, open the full form, confirm recurring items), destinations, and
earlier transactions with the same title. `web/src/lib/quickEntry.ts` parses the input;
the last number-like token is the amount, so `7-11 85` keeps "7-11" as the title.

## Notifications

A toast is one small ink pill: `--sim-toast-bg` with `--sim-toast-fg` text, the inverse of
the page in both themes, and an accent `--sim-toast-accent` action such as 復原.

- One at a time. A new toast replaces the one showing; toasts never stack.
- Phones show it at the top, centred, because the bottom of the screen is where the next
  entry, the keypad, and the tabs are. Desktop shows it in the bottom-right corner.
- Only the pill takes taps; the page around it stays usable. Swipe it away, or wait
  3.5 seconds (6 seconds when it offers an undo).
- Neutral confirmations have no icon. Errors add an icon in `--sim-toast-over`.
- Don't toast what the screen already shows. A save on the entry page is confirmed in
  place; use a toast when the change happened somewhere the person can no longer see,
  such as after a dialog closes.

## Motion

Motion explains change. It is never decoration, and it never delays input.

| Token             | Value  | Used for                                 |
| ----------------- | ------ | ---------------------------------------- |
| `--motion-fast`   | 140 ms | hover, press, colour changes             |
| `--motion-medium` | 240 ms | dialogs, menus, fields that appear       |
| `--motion-slow`   | 420 ms | page and row entrances, the keypad       |
| `--motion-chart`  | 720 ms | bars and progress growing to their value |

Easing is `--ease-out` for things that arrive, `--ease-in-out` for sheets leaving, and
`--ease-spring` (a slight overshoot) for small marks such as the tab icon and the inbox
dot.

- Pages fade up 6 px. Stepping to the previous or next day or month slides the new page in
  from that side.
- List rows enter in a 28 ms stagger. Calendar days, bars, and the progress bar grow from
  zero.
- Hero figures roll to a new value (`useTweenedNumber`) instead of jumping. The first value
  is shown as is.
- Pressed keys, chips, and buttons scale down slightly. A selected category chip gives a
  small pop.
- Dialogs rise and scale in from 97%; the phone sheet slides up from the bottom.
- With `prefers-reduced-motion: reduce`, durations and delays collapse to nothing and
  figures change at once (`global.css`).

Animations must end in the element's normal state, with `animation-fill-mode: both` and
no lasting transform. Automated checks should wait for them to finish; the Playwright flow
does this in `settleAnimations` before running axe.

## Components

Use the shared controls in `web/src/components/ui` before adding a feature-specific one:
`Button`, `IconButton`, `TextField`, `NumericField`, `SelectField`, `SegmentedControl`,
`ChoiceChipGroup`, `SwitchField`, `CheckboxField`, `AdaptiveModal`, `ActionMenu`, `Card`,
and `Chip`. Navigation and quiet actions use `StrokeIcon`; categories keep Material
Symbols (`CategoryIcon`).

Page-level building blocks:

| Component         | Use                                                         |
| ----------------- | ----------------------------------------------------------- |
| `PageHeader`      | Every page title, with optional date steppers and actions.  |
| `HeroMoney`       | The one big number on a page.                               |
| `MoneyText bare`  | Amounts in lists and figures, without the currency symbol.  |
| `Stat`, `Summary` | Small labelled figures beside a hero.                       |
| `CategoryBars`    | Thin bars scaled to the largest category, with shares.      |
| `TransactionRow`  | A list row: icon circle, title, meta, signed amount.        |
| `BudgetLine`      | The single sentence about today's budget on the entry form. |

`AdaptiveModal` is a dialog on desktop and a bottom sheet on phones. Keep native date and
time inputs inside `TextField`; the platform pickers work better than a custom calendar
here.

## Accessibility

- Every icon-only control has an accessible name. The location and 借還款 options are
  switches (`role="switch"`) whose names include their state.
- Never encode income, expense, warnings, or selection by colour alone. Pair colour with
  a sign, text, shape, or `aria-pressed` and `aria-current`.
- Keep 44 px touch targets on phones, visible focus rings (`--sim-focus`), support for a
  320 px width at 200% text size, and the reduced-motion behaviour above.
- Charts need a text alternative: a labelled `role="img"` with a hidden list of values, or
  labelled links for each day.
- The Playwright flow runs axe on the main screens in both themes. Keep it passing.
