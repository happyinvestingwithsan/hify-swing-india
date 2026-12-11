# Stage-by-Stage Manual Validation Guide — Indian Stocks

> **How to use this guide:** Test **one stage at a time**. Whenever anything looks off (UI, numbers, sorting, missing fields, errors), reply with the stage number and what you saw. The `issue-resolver` skill will log it as `issue_log/ISS-XXX.md`, update `issue_log/ISSUE_REGISTER.md`, and send a targeted fix prompt to the right team.

---

## Stage 1 — Startup, Health & Theme Check
1. Open terminal in `D:\AI Projects\Trading Log\Indian Stocks` and run:
   ```powershell
   npm run dev
   ```
2. Visit `http://127.0.0.1:3020/api/health` -> Confirm `200 OK` with `"ok": true`, `"port": 3020`, `"dbReady": true`.
3. Open `http://127.0.0.1:3020` in your browser.
4. **Check:**
   - Top bar shows **HIFY · Indian Stocks** + `INDIAN SWING` badge + Account Switcher (`All Accounts`, `Self Kite`, `Father Kite`, `Father Dhan`).
   - Toggle **Light / Dark** theme and refresh the page — verify theme persists.
   - Verify Gold accent is subtle (`<= 4%`), numbers use monospace `tabular-nums`, and no horizontal overflow.

---

## Stage 2 — `SanSPF_latest.xlsx` Import & Parity Audit
1. Go to the **Admin / Config** tab (`ShieldCheck`).
2. Under **Workbook & Broker Importer**, click **Import Default `SanSPF_latest.xlsx`**.
3. **Check:**
   - Parity Report table displays **6 metrics** (`Opportunities 166`, `Open Trades 272`, `Open Trades Buy Value ₹64,92,625.87`, `Closed Trades 179`, `Closed Trades Realized Gain ₹7,07,608.54`, `Strategy Matrix 12`) — all showing **`MATCH`** (`delta: 0`).
   - Click **Import Default `SanSPF_latest.xlsx`** a *second* time -> verify closed trades are skipped (`0` duplicates) and parity still shows `MATCH`.

---

## Stage 3 — Live NSE Quote Refresh (`CMP`, `Today %`, `ATH`)
1. Click **Refresh CMP** in the top navigation bar.
2. **Check:**
   - Live quotes update for `.NS` tickers and `Last: HH:MM:SS` updates.
   - Any ticker that fails Yahoo fetch is flagged in **Missing CMP** (never silently set to `0`).

---

## Stage 4 — Overview & Action for the Day
1. Open the **Overview** tab.
2. **Check:**
   - **KPI Strip:** Capital Base, Deployed Cost, Unrealized P&L, Realized P&L, Available Cash update when switching `All Accounts` vs `Self Kite` / `Father Kite` / `Father Dhan`.
   - **Exposure Charts:** Market Cap vs Limit (`5% / 3% / 1.5% / 1%`), List Universe (`F40 / E40 / S200`), and Account Allocation bars render cleanly.
   - **Action for the Day:** Try clicking **Complete** on an item *without* a justification note -> verify it blocks you; enter a Strategy + Justification note and click **Complete** -> verify it saves and updates.

---

## Stage 5 — Opportunity Pool, 3-Condition Sort & Kite Buy GTT
1. Open the **Opportunities** tab.
2. **Check:**
   - Default sort order: **1) ATH Fall % DESC → 2) Potential Gain % DESC → 3) % to Trigger ASC**.
   - **Available Cash Fit:** Items fitting within available cash show `READY`; others show `WAIT_FOR_CAPITAL` or `CAP_BLOCKED`.
   - **Risk-Management Toggle:** With Risk Guard **ON**, try adding/editing an opportunity exceeding Cap % (`5%/3%/1.5%/1%`) -> blocked. Toggle **OFF** -> override allowed.
   - **Kite Buy GTT Modal:** Click **Kite Buy GTT**, enter a Final Justification note, generate payload -> verify `price = ceil(trigger * 1.001)` and copyable JSON. Test **Remarks** timeline (`Add Remark`).

---

## Stage 6 — Open Trades (Non-FIFO vs Consolidated View) & Partial Close
1. Open the **Open Trades** tab.
2. **Check:**
   - **Line Items (Non-FIFO)** is default: expand a row (Tier 2) to check `Trade UUID`, `Strategy`, `Days Held`, `Annualized Return %`; toggle **Tier 3: Full View** for all columns.
   - Switch to **Ticker Consolidated (Read-Only)**: verify weighted avg price, Cost-based `% Allocated`, and `% Alloc Left`.
   - **Non-FIFO Partial Close Test:** Pick a stock with 2+ lots (e.g., Lot A & Lot B). Click **Close Lot** on **Lot B** and sell 50% of its qty. Verify **Lot A is untouched**, Lot B's remaining qty reduced, and a `PARTIAL_BOOKED` record appears in **Closed Trades**.

---

## Stage 7 — Closed Trades & Analytics
1. Open the **Closed Trades** tab.
2. **Check:**
   - 4 KPIs (`Total Realized P&L`, `Avg Annualized %`, `Win Rate %`, `Avg Gain After Booking %`).
   - Diverging charts for **FY-Month** (`FY2526-08` etc.) and **Strategy-Wise** P&L; click any bar to filter the table below and click `Clear` to reset.
   - Verify `SortableTh` sorting and numeric filters (e.g. `>1000` in P&L filter).

---

## Stage 8 — Admin Config, Kite/Dhan CSV & Ecosystem APIs
1. In **Admin / Config**:
   - Edit a Cap % or Account Capital Base -> click **Save** -> verify Opportunity & Open Trades `% Allocated` recalculate immediately.
   - Add a custom **Action Filter** status -> verify it saves.
   - Upload a Kite or Dhan `HOLDINGS` / `TRADEBOOK` CSV -> verify holdings reconciliation table.
2. Optional API smoke check:
   - `GET http://127.0.0.1:3020/api/extension/ticker?symbol=EIHOTEL`
   - `GET http://127.0.0.1:3020/api/portal/summary`
