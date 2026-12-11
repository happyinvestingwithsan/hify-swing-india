---
name: indian-journal-domain
description: Authoritative domain rules for Indian Stocks non-FIFO line-item tracking, Market Cap limits, ABCD staging, F40>E40>S200 priority, and SanSPF_latest.xlsx schema.
---

# Indian Journal Domain Skill

## Read-Only Reference Targets
- `D:\AI Projects\HIFY-TradingJournal\prd-Trading JOurnal\opportunity\01_Nexus_to_Opportunity.md` through `06_Journaling_and_Action_Workflow.md`
- `D:\AI Projects\HIFY-TradingJournal\prd-Trading JOurnal\open_trades\01_Data_Transition_and_Onboarding.md`, `02_Live_Tracking_and_Risk_Analytics.md`
- `D:\AI Projects\HIFY-TradingJournal\prd-Trading JOurnal\closed_trades\01_Closure_Logic_and_Performance.md`
- `D:\AI Projects\Trading Log\Indian Stocks\SanSPF_latest.xlsx` (`Ops_0509`, `Open Trades`, `ClosedTrades`, `Strategy`, `GTT`)

## Core Domain Rules
1. **Non-FIFO Line Items:** Every buy is an independent row (`Trade_UUID`, `Acc`, `Buy Date`, `Buy Price`, `Qty`, `Strategy`, `Target`). Partial/Full exits close against that specific `Trade_UUID`—never auto-FIFO. Provide a separate read-only **Ticker Consolidated View** (weighted avg price for Kite matching).
2. **List Priority:** `F40 > E40 > S200`.
3. **Configurable Market Cap Thresholds (Admin Config defaults):**
   - Large Cap (Rank 1–100): `5.0%` (ABCD: `2–3% / 1% / 1% / 1%`)
   - Mid Cap (Rank 101–250): `3.0%` (ABCD: `1–1.5% / 0.5–0.75% / ...`)
   - Small Cap (Rank 251–500): `1.5%` (configurable)
   - Micro Cap (Rank 501+): `1.0%` (configurable)
   - **Risk-Management Toggle:** Blocks exceeding cap limit when ON; allows override when OFF.
4. **Integer Shares:** `Qty = floor(TargetCapital / ReferencePrice)`, where `ReferencePrice = min(LimitPrice, LTP)`.
5. **Indian FY Month Format:** `FY2526-E08` / `FY2425-L03` (Apr–Mar financial year).
6. **XIRR & Scoring Guards:** Guard `days_open === 0` in `(365 / days_open)`; clamp `% to Trigger` in `C-Scr` to avoid divide-by-zero when `LTP <= LimitPrice`.
