# HIFY Brand Guidelines & UI Structure — Indian Stocks

> **Universal Reference:** Aligns with `D:\AI Projects\Trading Log\HIFY_COLOR_PALETTE.md` (**Gold Identity + Neutral Intelligence**) and mirrors the UI layout of **US Stocks** (`D:\AI Projects\Trading Log\US Stocks\src\components\`) and **OptionSelling** (`D:\AI Projects\Trading Log\OptionSelling\frontend\`).

---

## 1. Color Palette & Typography
* **Light Mode:** `#FAFAF8` canvas, `#FFFFFF` cards, `#E4E4E7` hairline borders, `#C8A951` Primary Gold CTAs (`#18181B` text), `#8E6C20` Deep Gold text.
* **Dark Mode:** `#121214` canvas, `#18181B` surfaces, `#27272A` raised surfaces, `#2E2E33` borders, `#C8A951` Primary Gold CTAs, `#EDEDED` / `#A1A1AA` text.
* **Semantic Financial Colors:** `#10B981` Emerald (Profit / Target Met / GTT Ready), `#EA580C` Warning Orange (Staged GTT / Cap Caution), `#F43F5E` Rose (Loss / Drawdown / Cap Exceeded).
* **Gold Budget:** `<= 4%` of visible UI; zero gradients on interactive controls.
* **Fonts:** `Inter` (UI/headings) + `JetBrains Mono` with `tabular-nums` (prices, INR values, quantities, `%` allocations, P&L, XIRR). Minimum font size floor: `10px`.

---

## 2. Shared UI Structure (Mirrored from US Stocks & OptionSelling)
1. **Top Navigation Bar:** HIFY mark, segment badge (`INDIAN SWING`), **Account Filter Switcher** (`All Accounts` | `Kite - Self` | `Kite - Father` | `Dhan - Father`), Live Quote Refresh Bar, Theme Toggle (Light/Dark).
2. **Primary Tabs:**
   * **Overview / Action for the Day:** Daily priority actions (`GTT Ready`, `Sell @ Target`, `Missing CMP`, `Review Due`), Capital & Exposure breakdown by Cap/List/Account.
   * **Opportunities:** 3-condition sorted Opportunity Pool, ABCD stage badges, Risk-Toggle (`5% / 3% / 1.5% / 1%` guard), `Available Cash` fit highlight, inline remarks timeline, **Kite Buy GTT** trigger.
   * **Open Trades:** 3-tier progressive disclosure table (non-FIFO line items by default) + **Ticker Consolidated View** toggle (weighted avg price for Kite matching, total `% Allocated`, `% Alloc Left`), **Kite Sell GTT** trigger, and **Close Lot Modal** (Partial/Full exit).
   * **Closed Trades & Analytics:** Realized P&L, XIRR, `Gain After Booking %`, Strategy-wise & FY-Month diverging bar charts.
   * **Admin / Config:** Market-cap thresholds & rank cutoffs, Account Capital Bases, Strategy-to-List (`F40`, `E40`, `S200`) matrix, and Excel/CSV Importer + Reconciliation Parity viewer.
3. **Universal Table Controls:** Mirror `SortableTh.tsx` — every column header supports click-to-sort and inline substring/numeric filtering (`>100`, `<=5`).
