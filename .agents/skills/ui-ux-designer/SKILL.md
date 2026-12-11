---
name: ui-ux-designer
description: Enforces the US Stocks + OptionSelling UI structure and HIFY Gold Identity + Neutral Intelligence brand tokens before any UI unit is coded.
---

# UI/UX Designer Skill — Indian Stocks

## Role & Ownership
Design and review every UI/chart unit (`U09`–`U14`) before `execution-agent` writes JSX/CSS.

## Read-Only Reference Targets
- `D:\AI Projects\Trading Log\Indian Stocks\BRAND_TOKENS.md`
- `D:\AI Projects\Trading Log\HIFY_COLOR_PALETTE.md`
- `D:\AI Projects\Trading Log\US Stocks\src\app\page.tsx` & `src/components/` (`ActionForDayPanel.tsx`, `OpportunitiesTab.tsx`, `OpenLotsTable.tsx`, `CloseLotModal.tsx`, `AdminStrategiesTab.tsx`, `SortableTh.tsx`)
- `D:\AI Projects\Trading Log\OptionSelling\frontend\`

## Non-Negotiable Rules
1. **HIFY Gold Budget:** `<= 4%` Gold (`#C8A951`, `#8E6C20`), `80%` neutral canvas/surfaces (`#FAFAF8`/`#FFFFFF` Light, `#121214`/`#18181B` Dark), zero gradients on interactive controls.
2. **Typography:** `Inter` for UI + `JetBrains Mono` (`tabular-nums`) for all prices, INR amounts, quantities, `%` allocations, P&L, and XIRR.
3. **Visual-First & 3-Tier Progressive Disclosure:** Mirror `US Stocks` — diverging bar charts for Exposure/P&L, Tier 1 compact table, Tier 2 expandable row insights, Tier 3 Full View toggle, and universal `SortableTh` sort + header filters.
4. **Non-FIFO Clarity:** Open Trades must default to individual line items and clearly separate the read-only **Ticker Consolidated View** (weighted avg price for Kite matching).
