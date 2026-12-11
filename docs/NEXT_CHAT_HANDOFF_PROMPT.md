# Next Chat Handoff Prompt — Phase 5 QA & Kite Reconciliation (`U26`)

Copy and paste the prompt below into your new chat inside `D:\AI Projects\Trading Log\Indian Stocks`:

```text
Read GEMINI.md, lines 1-80 of docs/PROGRESS_LOG.md, and requirements/REQ-001_Kite_Sync_GSheet_TV_Journal.md to restore full context.

We have completed Phase 5 (U21-U25 + Journal Cutoff Date + TV Extension APIs & prompt). Now I want to:
1. Verify all new Phase 5 features in the running app (127.0.0.1:3020) and run U26 Live Kite Catch-Up Reconciliation for Kite - Father (5-6 year Tradebook CSV + current Holdings CSV using Journal Cutoff Date 2025-03-01).
2. Walk me step-by-step through:
   - Ingesting pre-2025-03-01 executions into the FIFO/CA Tax ledger
   - Reviewing & approving post-2025-03-01 buys/splits/sells/transfers until Matched Holdings = Kite (0 delta)
   - Verifying Dual Accounting (HIFY Non-FIFO vs Kite FIFO Avg Price & CA Tax STCG/LTCG CSV)
   - Testing Opportunities % Allocation -> Qty and Weekly Review Queue
3. Log any issues in issue_log/ via issue-resolver, or once verified, commit & push Phase 5 to happyinvestingwithsan/hify-swing-india.
```
