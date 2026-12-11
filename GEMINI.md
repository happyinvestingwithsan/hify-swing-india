# GEMINI.md — HIFY Indian Stocks Trading Journal & Execution Control

> **Read this file first** at the start of any task in `D:\AI Projects\Trading Log\Indian Stocks`.
> **Strict Write-Boundary Rule:** You have **NO permission** to create, modify, or delete any file outside `D:\AI Projects\Trading Log\Indian Stocks\`. All external folders (`US Stocks`, `OptionSelling`, `HIFY-Hub`, `HIFY-TradingJournal`, `hify-tracker`, `hify-nexus/dev1`) are **READ-ONLY references**.

---

## 1. Purpose, Scope & Stack

A self-contained **Indian Stocks Swing Trading Journal, Opportunity Pool & Kite/Dhan Execution Control** module (`127.0.0.1:3020` / `/swing`), designed for multi-account personal use (Self Kite, Father's Kite, Father's Dhan) and future community scale via user-owned Google Drive storage.

* **Scope:** Indian Equities **only** (`F40`, `E40`, `S200` universes). No F&O or US Stocks logic here.
* **Tech Stack:** Next.js 15 (`port 3020`), React 19, TypeScript, Tailwind CSS v4, local SQLite (`data/indian_stocks_journal.db`), Excel/CSV importer (`xlsx`), and REST/JSON API contracts for TradingView Extension & HIFY Tracker/Signals.
* **UI Structure & Brand Alignment:** Mirror the **US Stocks** & **OptionSelling** dashboard structure using **HIFY Gold Identity + Neutral Intelligence** (`BRAND_TOKENS.md` & `D:\AI Projects\Trading Log\HIFY_COLOR_PALETTE.md`).
* **Non-FIFO Line-Item Rule (Critical):** Every buy execution is an independent line item (`Trade_UUID`, Account, Date, Buy Price, Qty, Strategy, Target). Never auto-consolidate into FIFO. Provide a separate read-only **Ticker Consolidated View** (weighted avg price) for Kite/Dhan matching and cap-allocation checks.

---

## 2. Authoritative Reference Documents (Read-Only Unless Inside `Indian Stocks`)

1. **Micro-Planned Roadmap (Atomic Units):** `docs/IMPLEMENTATION_PLAN.md`
2. **Chat-Independent Resume State:** `docs/PROGRESS_LOG.md` (read lines `1–80` at start of every session)
3. **Mother-Chat Orchestration Workflow:** `agents/WORKFLOW.md`
4. **UI & Brand Tokens:** `BRAND_TOKENS.md` + `D:\AI Projects\Trading Log\HIFY_COLOR_PALETTE.md` (read-only)
5. **9-Part Trading Journal PRD (Read-Only):** `D:\AI Projects\HIFY-TradingJournal\prd-Trading JOurnal\` (`opportunity/`, `open_trades/`, `closed_trades/`)
6. **1.5-Year Reference Workbook (Read-Only Seed):** `D:\AI Projects\Trading Log\Indian Stocks\SanSPF_latest.xlsx` (`Ops_0509`, `Ops_0510`, `Open Trades`, `ClosedTrades`, `Strategy`, `Portfolio`, `Analysis`, `GTT`)
7. **UI Reference Patterns (Read-Only):** `D:\AI Projects\Trading Log\US Stocks\src\` & `D:\AI Projects\Trading Log\OptionSelling\frontend\`
8. **Ecosystem Integration Contracts (Read-Only):**
   * TradingView Extension Drawer Page 3: `D:\AI Projects\hify-nexus\dev1\tools\tradingview\extension\content.js` (L7003–7029)
   * HIFY Tracker Journal & Signals: `D:\AI Projects\hify-tracker\frontend\src\app\journal\page.tsx`, `signals\page.tsx`
   * Zero-Cost Google Drive Master JSON Spec: `D:\AI Projects\hify-nexus\dev1\tools\tradingview\trading_journal_google_api\TRADING_JOURNAL_GOOGLE_API_ARCHITECTURE.md`

---

## 3. Role-Based Agent System (15 Skills in `.agents/skills/`)

All work is orchestrated by the **Mother Agent (`product-owner`)** in the main chat, delegating 1–3 file atomic units to specialist subagents:

| Category | Skill Path | Ownership |
| :--- | :--- | :--- |
| **Orchestration** | `.agents/skills/product-owner/SKILL.md` | Mother Agent: owns backlog, 90% Confidence Gate, atomic delegation |
| **Orchestration** | `.agents/skills/prompt-agent/SKILL.md` | Converts raw thoughts/units into crisp subagent briefs |
| **Orchestration** | `.agents/skills/planner-agent/SKILL.md` | Maintains atomic units in `docs/IMPLEMENTATION_PLAN.md` |
| **Continuity** | `.agents/skills/session-historian/SKILL.md` | Updates `docs/PROGRESS_LOG.md` (zero memory in chat) |
| **Design** | `.agents/skills/ui-ux-designer/SKILL.md` | Enforces US Stocks/OptionSelling layout + HIFY Gold tokens |
| **Build** | `.agents/skills/execution-agent/SKILL.md` | Implements 1 scoped atomic unit at a time |
| **Quality** | `.agents/skills/qa-validation-agent/SKILL.md` | Runs tests, `tsc`, `next build`, verifies lot/XIRR/cap math |
| **Security** | `.agents/skills/security-auditor-agent/SKILL.md` | Audits OAuth scopes, API validation, zero-secret hygiene |
| **Audit** | `.agents/skills/reconciliation-auditor/SKILL.md` | 3-way parity: SQLite vs `SanSPF_latest.xlsx` vs Kite/Dhan CSVs |
| **Git** | `.agents/skills/git-safe-commit/SKILL.md` | Polyrepo isolation (`hify-swing-india` only) |
| **Domain** | `.agents/skills/indian-journal-domain/SKILL.md` | Non-FIFO rules, Cap % limits, ABCD staging, `F40 > E40 > S200`, FY months |
| **Broker** | `.agents/skills/kite-dhan-broker-bridge/SKILL.md` | Kite/Dhan CSV parsing, symbol normalization, Buy/Sell GTT payloads |
| **Extension** | `.agents/skills/tv-extension-journal-bridge/SKILL.md` | API contract for TV Extension Drawer Page 3 |
| **Portal** | `.agents/skills/hify-portal-signals-connector/SKILL.md` | API contract for HIFY Tracker `/journal` & `/signals` |
| **Cloud Sync** | `.agents/skills/google-drive-sovereign-sync/SKILL.md` | `$0` User-owned Google Drive Master JSON + Sheet sync |

---

## 4. Non-Negotiable Rules

1. **90% Confidence Gate:** Any agent with `< 90%` certainty must stop and escalate (`subagent -> Mother Agent -> User`).
2. **Local Progress Memory:** Never rely on chat memory. Every completed unit and blocker must be recorded in `docs/PROGRESS_LOG.md` by `session-historian`.
3. **Strict Write Boundary:** Never write outside `D:\AI Projects\Trading Log\Indian Stocks\`.
4. **Zero-Secret & Polyrepo Gate:** Never commit `.env*`, `*.db`, `*.sqlite*`, `data/`, `Reports/`, `node_modules/`, `.next/`.
5. **Tailscale One-Link Contract:** `127.0.0.1:3020` -> `/swing`.
