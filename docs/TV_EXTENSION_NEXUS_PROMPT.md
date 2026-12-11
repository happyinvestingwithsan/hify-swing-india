# Execution Prompt for `D:\AI Projects\Trading Log\tradingview` — Drawer Page 3 & Page 4 Sync

> **Target Workspace:** `D:\AI Projects\Trading Log\tradingview\extension\`
> **Backend Source of Truth:** `http://127.0.0.1:3020` (HIFY Indian Stocks)

---

## Prompt to Run in `D:\AI Projects\Trading Log\tradingview`

```text
Wire TradingView Extension Drawer Page 3 (#hify-drawer-page-3 in D:\AI Projects\Trading Log\tradingview\extension\content.js, lines 7427-7452) and sync Page 4 Date-Wise Notes (#hify-drawer-page-4, lines 7454+ and JS handler at line 10821+) with the live HIFY Indian Stocks API at http://127.0.0.1:3020.

1. Background Service Worker Proxy (extension/manifest.json + extension/background.js):
   - Ensure host_permissions includes "http://127.0.0.1:3020/*" and "http://localhost:3020/*".
   - Route all fetch calls to 127.0.0.1:3020 through background.js message passing to avoid HTTPS->HTTP mixed-content blocks on tradingview.com.

2. Drawer Page 3 (#hify-drawer-page-3, content.js L7427-7452, page titles at L9611):
   Replace the WIP placeholder ("WIP — HIFY Nexus Journal") with live journal context loaded via:
   GET http://127.0.0.1:3020/api/extension/ticker?symbol=<ACTIVE_TV_SYMBOL>&accountId=<SELECTED_ACCOUNT>

   Display:
   - Account selector: ALL | KITE_FATHER | KITE_MOTHER | KITE_SELF
   - Holding Summary: Held badge, Total Qty, Consolidated Weighted Avg Price, Trade Count (number of buys)
   - Non-FIFO Line Items Table: Buy Date | Qty | Buy Price | Strategy | Target | P&L (₹ & %)
   - "Worth Adding?" Estimator Card:
     - Status badge (worthAdding.status: ALLOWED / OVER_CAP / RISK_OVERRIDE / UNRANKED)
     - Cap Limit % vs Allocated % vs Remaining % (and remainingHeadroomInr)
     - Distance from ATH_2019 (worthAdding.athFallPct %)
     - Weekly Review badge if weeklyReview.due === true ("Review Due >7d")
   - Quick Actions:
     - "Add to Opportunity Pool (ABCD)" -> POST /api/extension/opportunity { symbol, accountId, abcdStage, strategy, limitPrice, targetPrice, remark }
     - "Generate Kite Buy/Sell GTT" -> POST /api/extension/gtt { symbol, accountId, side, triggerPrice, qty, lastPrice }

3. Date-Wise Notes Sync (#hify-drawer-page-4, content.js L7454+ & L10821+):
   - Merge/render remarksHistory chronologically (YYYY-MM-DD — content) from GET /api/extension/ticker.
   - On note submit in Page 4 (or Page 3), also POST http://127.0.0.1:3020/api/extension/note { symbol, accountId, noteDate: "YYYY-MM-DD", content } so SQLite, Web UI, and Google Sheet stay 100% synced.
```
