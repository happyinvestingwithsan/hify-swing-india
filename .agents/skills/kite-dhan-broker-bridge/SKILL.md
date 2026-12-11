---
name: kite-dhan-broker-bridge
description: Handles Zerodha Kite and Dhan tradebook/holdings CSV parsing, NSE symbol normalization, and Buy/Sell GTT payload generation.
---

# Kite & Dhan Broker Bridge Skill — Indian Stocks

## Read-Only Reference Targets
- `D:\AI Projects\Trading Log\Indian Stocks\SanSPF_latest.xlsx` (`GTT`, `Open Trades`, `ClosedTrades`)
- `D:\AI Projects\HIFY-TradingJournal\prd-Trading JOurnal\open_trades\01_Data_Transition_and_Onboarding.md`
- `D:\AI Projects\hify-nexus\dev1\tools\tradingview\test_procedure\TEST_44_PHASE_H_CANONICAL_SYMBOL_M_AND_M.md` through `TEST_48` (canonical NSE symbol handling)

## Core Responsibilities
1. **Multi-Account Attribution:** Tag every imported/executed record with exact `account_id` (`Kite - Self`, `Kite - Father`, `Dhan - Father`, etc.).
2. **Symbol Normalization:** Preserve canonical NSE symbols (`M&M`, `M&MFIN`, `J&KBANK`, `BAJAJ-AUTO`, `NAM-INDIA`) across Kite, Dhan, Yahoo Finance (`.NS`), and TradingView (`NSE:`).
3. **GTT Limit Pricing Rule:** Mirror `SanSPF_latest.xlsx` `GTT` sheet: Buy/Sell limit price = `Math.ceil(triggerPrice * 1.001)` (configurable buffer).
4. **Lifecycle Linkage:** Link every Buy GTT to its Opportunity `Trade_UUID` and every Sell GTT to its Open Trade `Trade_UUID`.
