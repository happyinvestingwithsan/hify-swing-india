---
name: google-drive-sovereign-sync
description: Implements the $0-cost user-owned Google Drive Master JSON (hify_trading_journal_master_v1.json) and bidirectional Google Sheet sync engine.
---

# Google Drive Sovereign Sync Skill — Indian Stocks

## Read-Only Reference Targets
- `D:\AI Projects\hify-nexus\dev1\tools\tradingview\trading_journal_google_api\TRADING_JOURNAL_GOOGLE_API_ARCHITECTURE.md` (L184–702)

## Core Architecture Rules
1. **Zero Server DB Cost & User Sovereignty:** User trade data lives in the user's personal `My Drive/HIFY Nexus/hify_trading_journal_master_v1.json` (NOT `appDataFolder`, so TV Extension + Web Portal + Google Sheet all share it).
2. **Minimal OAuth Scopes:** Request ONLY `https://www.googleapis.com/auth/drive.file` and `https://www.googleapis.com/auth/spreadsheets`.
3. **Bidirectional Google Sheet Projection:**
   - Visible `Trades Log` tab: Columns `A:P` are system-managed; Columns `Q:Z` are untouched user sandbox.
   - Hidden `_HIFY_SYSTEM_METADATA` tab tracks `Row Index`, `Trade UUID`, `Row Content Hash`, `Last Projected`.
   - Use `2.5s` idle debounce + `spreadsheets.values.batchUpdate` + exponential backoff.
4. **3-Way LWW & Tombstones:** Never hard-delete records; set `deleted_at` ISO timestamp and resolve conflicts via `updated_at` LWW.
5. **Client-Side Analytics:** Offload equity curve, XIRR, and drawdown math to `src/workers/journal_analytics.worker.ts`.
