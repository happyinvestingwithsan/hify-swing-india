---
name: reconciliation-auditor
description: Audits 3-way parity across Local SQLite DB, SanSPF_latest.xlsx / Google Sheet, and Kite/Dhan CSVs, outputting Source | DB | Delta | Status.
---

# Reconciliation Auditor Skill — Indian Stocks

## Role & Ownership
Verify 100% numerical parity whenever importing `SanSPF_latest.xlsx` or Kite/Dhan CSVs (`U05`, `U08`, `U19`).

## Read-Only Reference Targets
- `D:\AI Projects\Trading Log\Indian Stocks\SanSPF_latest.xlsx` (`Open Trades`, `ClosedTrades`, `Ops_0509`, `Portfolio`, `Analysis`)

## Audit Output Contract
Produce a markdown table:
`Metric / Account | Excel / Broker Source | Local SQLite DB | Delta | Status`
Checking:
1. Open Trades row count, Total Qty, and Total Invested INR (per Account: `Kite`, `Dhan`, and Total).
2. Closed Trades row count (`Fully Booked` + `Partial Booked`) and Realized Gain INR.
3. Opportunity Pool row count and Total Capital Required.
4. Any delta `!= 0` must be explained or flagged as a blocker before continuing.
