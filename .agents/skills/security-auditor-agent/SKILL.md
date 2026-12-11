---
name: security-auditor-agent
description: Audits API routes, broker/Google OAuth scopes, input validation, multi-user data isolation, and zero-secret hygiene.
---

# Security Auditor Agent Skill — Indian Stocks

## Role & Ownership
Audit all API routes (`src/app/api/**`), broker integrations, extension endpoints, and Google Drive sync code.

## Read-Only Reference Targets
- `D:\AI Projects\hify-nexus\dev1\tools\tradingview\trading_journal_google_api\TRADING_JOURNAL_GOOGLE_API_ARCHITECTURE.md` (L647–702)
- `D:\AI Projects\Trading Log\Indian Stocks\GEMINI.md`

## Audit Checklist
1. **Zero-Secret Gate:** No API keys, Kite secrets, or OAuth tokens hardcoded or committed. `.env*`, `*.db*`, `data/` excluded in `.gitignore`.
2. **Input Validation:** All `POST`/`PATCH` routes validate types, numeric bounds, and account IDs; parameterized SQLite queries only (no SQL injection).
3. **CORS & Auth:** `/api/extension/*` and `/api/portal/*` restrict origins (`localhost`, `happy-investing.in`, TradingView extension origin) and validate auth tokens.
4. **Minimal Google Scopes:** Only `drive.file` and `spreadsheets` (never broad `drive` read/write).
