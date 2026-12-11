---
name: tv-extension-journal-bridge
description: Defines the read-only integration contract between Indian Stocks APIs and TradingView Extension Drawer Page 3 (content.js).
---

# TradingView Extension Journal Bridge Skill

## Read-Only Reference Targets (DO NOT MODIFY)
- `D:\AI Projects\hify-nexus\dev1\tools\tradingview\extension\content.js` (L7003–7029 `[TV:DrawerPage3]`, L49–70 `MASTER_WATCHLISTS`, L613–625 `STRATEGY_LIST_MATRIX`, L1198 `screenerMetricsCache`, L7031–7071 `[TV:DrawerPage4]`)
- `D:\AI Projects\hify-nexus\dev1\tools\tradingview\EXTENSION_CODE_MAP.md`

## Integration Contract (Owned Inside `Indian Stocks` `src/app/api/extension/`)
1. **`GET /api/extension/ticker?symbol=<NSE_SYMBOL>&accountId=<optional>`:**
   - Returns: `held` (boolean), `capType`, `list` (`F40|E40|S200`), `capLimitPct`, `allocatedPct` (`0` if not held), `remainingPct`, `tradeCount`, `lineItems[]` (each with `tradeUuid`, `account`, `buyDate`, `buyPrice`, `qty`, `strategy`, `targetPrice`, `currentPnlInr`, `currentPnlPct`), `consolidatedView` (`totalQty`, `weightedAvgPrice`), `openOpportunities[]`, and `remarksHistory[]`.
2. **`POST /api/extension/opportunity`:**
   - Accepts inline entry from Drawer Page 3 (`symbol`, `allocPct` e.g. `1%`, `strategy` e.g. `ABCD`, `limitPrice`, `targetPrice`, `accountId`, `remark`).
   - Persists to `opportunities` + `journal_notes` so remarks are immediately visible in the Opportunity Pool and when revisiting the chart next week.
3. **Strict Write Boundary:** Never edit `hify-nexus\dev1\tools\tradingview\extension\content.js` without explicit user permission.
