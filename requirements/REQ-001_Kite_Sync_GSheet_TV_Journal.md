# REQ-001: Kite Reconciliation, Google Sheet Sync & TradingView Extension Journal

> **Status:** `CRYSTALLIZED / AWAITING FINAL GO` (Plan Mode Only — No code changes until user says GO)
> **Created:** 2026-12-11 10:34 IST
> **Updated:** 2026-12-11 10:34 IST

---

## 1. Raw User Input (Word-for-Word)

```text
Ok from here we have following request

1. All th trades needs to be completly syced with kite balance, i can pull as manay report for reconcilation - i need to make it right with kite. catch is SansPF is base, it is not updated for feww weeks , i can say i sarted and followed it deligently for 18 montyhs and in last few months i could not update teh trade and the tredes were less - burt i want the data base to consist of only correct data as per kite - where ever confilist is there we will reveiw abnd fix

for example kite trade book can say many line item for one day - since it ihas prucahsaed in different price we need to averge for that day and log it in the datat base, in teh same time some time 100qty will be bought in same day buty 50 will be for different trarget with different strtaetegy we need to deal that also, you can see some examples in sans pf

First we need to arrive a method sto do this. and set the final data base equal to kite and a sync mechanism to be followed

Think and explore teh workflow if this is finalised while taking this product to other community memeber there should be easy few clisk sync that will give equal to kite or any dmat data adn also pair with their google sheet trading journal

In short as i said database is soruce, but if they want to see they should be also seeing in UI, Google sheet in their drive in teh fixed format which we can finalise but mostly it is as per Sans PFG with some minor modification. when erver we modify the template teh export sjould automatically accomodatye. 

Also thios shuld be used in tradingview extension for exampel if i am seeing chart of Stock A - i might built a section which is alreadyt a place holder in trading view in drawer trding Journal , there i want to see how mych of this sticok i already hold , did i purchase how many times and each time how muych is PNL and is it workth adding now can be estimated, as per rules i want to bring teh ideal as much as input i mught think form data base to trading view trading journal sectiopn and i have notes section in traidng view extension , if i update it should populate in the dat base and serve as one soure of truth for UI , Google sheet and traing view extension date wise it should journal. 

This is what i sexpect but uyou can add more features if you think i am missing , what all can make this tiool valuable for users you can sugest 

I have given you more inpout do not act first ask me quyestion and clrify until we are aligned on all aspect we dont start activity. 

first log this full chat inpuyt  i have given workd by word as requirement text in some fodler crate a folder and contunitye to amned the requirement as and when we criystalise this  -we are only on plan mode no action on code, you can read any file sin trading log not act now until i give fibal go

clear - now you can start asking uestions
```

---

## 2. Crystallized Requirements & Q&A Log

### Round 1 Decisions (2026-12-11)
1. **Accounts & Tax Safety:**
   - Active accounts: **Kite Father** (main consolidated holdings), **Kite Mother**, and **Kite Self**.
   - Historical closed trades from **Dhan** (via Dhan statement or `SanSPF_latest.xlsx`) must be preserved accurately for **CA / Tax filing**.
2. **Dual Accounting Engine (CRITICAL):**
   - **HIFY Method (Non-FIFO / Specific Lot):** Trade-to-trade lot tracking (user picks which lot is closed for quick targets vs positional holds).
   - **FIFO / CA Tax Method (Broker-Aligned):** Standard FIFO matching on the same underlying executions to match **Kite Holdings Avg Price**, **Kite Realized P&L**, and **CA Tax Statements**.
3. **Same-Day Averaging & Split Lots:**
   - Default: auto-average multiple Kite Tradebook fills on the same day for the same stock (`Weighted Avg Price`, `Total Qty`).
   - Optional: user can **split** a single day's aggregated buy (e.g. `100 qty` → `50 qty Strategy A / Target 1` + `50 qty Strategy B / Target 2`).
4. **Conflict Review Workflow:**
   - Interactive **Review & Approve Queue** (`Kite | DB | Delta | Action`) before committing changes to SQLite.
5. **Sync Architecture & Scaling:**
   - **Option A (CSV-first, $0 cost)** is the primary path: streamline for **1 account (`Kite Self` / `Kite Father`) in Phase 1**, designed cleanly so multi-broker CSVs + community scaling plug in naturally in Phase 2.
6. **Google Sheet Template & Adaptive Export:**
   - Keep `~85%` of `SanSPF_latest.xlsx` structure; in **Opportunities**, flip input from `Qty -> % Alloc` to **`% Alloc -> Qty`**.
   - **Template-adaptive export:** Modifying the template should automatically be accommodated by the exporter.
   - **$0-Cost Sovereign Storage:** User's own Google Drive stores their personal trade data; HIFY provides the UI/view/actions without owning/hosting user data. Two-way sync if $0 cost.
7. **TradingView Extension Drawer ("Trading Journal"):**
   - Show Holding Status (lots, buy dates, prices, qty, strategy, target, per-lot P&L), Cap Headroom, and **"Worth Adding?"** estimator.
   - **Date-wise notes (`YYYY-MM-DD`)** synced across TV Drawer, Web UI, and Google Sheet (single source of truth).
   - Quick actions in TV Drawer: **Add to Opportunity Pool (ABCD)** and **Generate Kite Buy/Sell GTT**.
8. **Approved Value-Add Features:**
   - Auto-detect partial/full exits in Tradebook (prompt which non-FIFO lot was closed).
   - Corporate Action Guard (Splits / Bonus detection).
   - Weekly Review Queue (`> 7 days` since last dated note).
   - Multi-Broker CSV Adapter (Kite, Dhan, Groww, Angel One).

---

### Round 2 Decisions (2026-12-11)
9. **Dual Accounting (`HIFY Non-FIFO` vs `Kite FIFO / CA Tax`):**
   - Store raw broker executions in an immutable ledger (`broker_executions`).
   - Compute **both views** from the same underlying trades:
     - **HIFY Non-FIFO View:** Daily trading journal, Strategy P&L, Targets, TV Drawer, "Worth Adding?".
     - **FIFO / CA Tax View:** Broker-aligned FIFO matching for quick 0-delta reconciliation against Kite Holdings Avg Price, Kite Realized P&L, and year-end CA Tax Statement export.
10. **Accounts & Discrepant/Transfer Trades:**
    - Active accounts: **`Kite - Father`**, **`Kite - Mother`**, **`Kite - Self`**.
    - Archived/Historical account: **`Dhan - Father`** (retained for historical closed trades & CA/tax statements).
    - Transferred / discrepant Kite trades: Marked as `TRANSFER` / `DISCREPANT` in DB (kept for CA/FIFO accuracy, hidden from main daily trading UI).
11. **Opportunities `% Allocation → Qty` Formula:**
    - Effective Price = `MIN(LTP, Limit_Price)` (whichever is lower; falls back to `LTP` if no limit price is set).
    - `Qty = FLOOR((Account_Capital * Target_Alloc_Pct / 100) / Effective_Price)`.
    - `Actual_Alloc_Pct = (Qty * Effective_Price) / Account_Capital * 100`.
12. **Zero-Cost 2-Way Google Sheet Sync & Template-Adaptive Export:**
    - $0-cost user-owned Google Drive (`drive.file` + `spreadsheets` OAuth).
    - Triggered via explicit **"Sync with Google Sheet"** button + auto-sync on app open / after DB save.
    - **Template-Adaptive Export:** Reads Row 1 header names from the Google Sheet template and maps fields by header name (so renaming, reordering, or adding columns works automatically without breaking export).
13. **TradingView Extension Boundary:**
    - Finalize & build all backend APIs + contract inside `Indian Stocks` (`/api/extension/ticker`, `/api/extension/opportunity`, `/api/extension/note`, `/api/extension/gtt`).
    - Once complete, inspect `hify-nexus` TV extension files (read-only) and generate a ready-to-execute prompt/spec for the `hify-nexus` workspace.

### Round 3 Decisions (2026-12-11) — Historical Cutoff & Community Onboarding Benchmark
14. **Two-Layer Ledger + Journal Cutoff Date (e.g., `2025-03-01`):**
    - **Layer 1 (`broker_executions`):** Ingest full 5–6 year historical Tradebook CSV into immutable `broker_executions` for 100% accurate FIFO Holdings Avg Price and CA Tax (`STCG` / `LTCG`).
    - **Layer 2 (`open_trades` / `closed_trades`):** Only post-cutoff Tradebook executions (`>= journalCutoffDate`) + current Holdings deltas enter the interactive Review & Approve Queue.
    - **Pre-Cutoff Still-Open Holdings:** Keep their assigned strategy & target price; if no specific strategy was applied, default to **`SUPPORT_RESISTANCE`** with a sell target (so Holdings = Kite `0` delta without polluting post-cutoff strategy analytics).

---

## 3. Finalized Architecture & Phased Plan (`U21`–`U27`)

- **U21 — Accounts (`Kite Mother`, `Dhan Archived`), Immutable `broker_executions` Ledger & Dual FIFO/Non-FIFO Engine:**
  - Add `KITE_MOTHER` account, mark `DHAN_FATHER` archived/historical, add `is_transfer` / `is_discrepant` flags, and build `fifo-tax-engine.ts` alongside `journal-engine.ts`.
- **U22 — Kite Tradebook & Holdings Reconciler (Same-Day Averaging, Split-Lot & Review Queue):**
  - Multi-broker CSV adapter (Kite first, Dhan/Groww/Angel pluggable), same-day weighted averaging, interactive **Split Lot** (e.g., 100 qty → 50 Strategy A + 50 Strategy B), **Partial/Full Sell Lot Picker**, **Corporate Action Guard**, and **Review & Approve Queue** (`Kite | DB | Delta | Action`) + CA Tax Export.
- **U23 — Opportunities `% Allocation → Qty` & Weekly Review Queue:**
  - Flip Opportunity sizing to `% Alloc → Qty` using `MIN(LTP, Limit_Price)` and surface **Weekly Review Queue** (`> 7 days` since last dated note).
- **U24 — Template-Adaptive Google Sheet Exporter & $0-Cost 2-Way Sync:**
  - Row-1 header-mapped exporter/importer + explicit **"Sync with Google Sheet"** button & auto-sync hooks (preserving user columns & formulas).
- **U25 — TradingView Extension Journal APIs (`ticker`, `opportunity`, `note`, `gtt`):**
  - Upgrade `/api/extension/ticker` with per-lot P&L, "Worth Adding?" estimator, Weekly Review flag; add `/api/extension/note` (date-wise `YYYY-MM-DD`) and `/api/extension/gtt`.
- **U26 — Full Kite Catch-Up Reconciliation & 0-Delta Verification:**
  - Run live reconciliation against your exported Kite Holdings + Tradebook CSVs (`Kite Father`, `Kite Mother`, `Kite Self`) until DB = Kite (`0` qty delta, `0` FIFO avg-price delta).
- **U27 — `hify-nexus` TV Extension Prompt & Final QA:**
  - Read `hify-nexus` TV extension files (read-only), generate the exact execution prompt for `hify-nexus`, and run `npm test`, `tsc --noEmit`, `npm run build`.
