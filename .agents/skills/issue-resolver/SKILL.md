---
name: issue-resolver
description: Logs manual QA/validation issues into issue_log/ISS-XXX.md, maintains issue_log/ISSUE_REGISTER.md, and generates crisp targeted fix prompts to dispatch to the respective specialist team.
---

# Issue Resolver Skill — Indian Stocks

## Purpose & Ownership
Bridge manual user validation and multi-agent bug fixing without relying on chat memory. Whenever the user reports an issue during manual testing, `issue-resolver` logs it, routes it to the right specialist team, and issues a simple, unambiguous instruction pointing that team to the exact issue markdown file.

## Strict Write Boundary
- All files live strictly inside `D:\AI Projects\Trading Log\Indian Stocks\`.
- Issue Register: `D:\AI Projects\Trading Log\Indian Stocks\issue_log\ISSUE_REGISTER.md`
- Individual Issue Files: `D:\AI Projects\Trading Log\Indian Stocks\issue_log\ISS-XXX.md` (zero-padded 3-digit IDs: `ISS-001`, `ISS-002`, ...)

---

## Workflow (5 Steps)

1. **Triage & Assign ID:**
   - Read `issue_log/ISSUE_REGISTER.md` to get the next sequential ID (`ISS-XXX`).
   - Identify the **Stage** (`Stage 1`–`Stage 8` from `docs/MANUAL_VALIDATION_GUIDE.md`), **Severity** (`P0-Blocker` | `P1-High` | `P2-Medium` | `P3-Low`), and **Owner Team**:
     - UI / Layout / Brand Tokens → `ui-ux-designer` + `execution-agent`
     - Non-FIFO / Cap % / XIRR / Scoring Math → `indian-journal-domain` + `execution-agent` + `qa-validation-agent`
     - Kite / Dhan CSV / GTT Payload → `kite-dhan-broker-bridge` + `execution-agent` + `reconciliation-auditor`
     - `SanSPF_latest.xlsx` Import / Parity → `reconciliation-auditor` + `execution-agent`
     - API Validation / Security / OAuth → `security-auditor-agent` + `execution-agent`
     - TV Extension / HIFY Portal / Drive Sync → `tv-extension-journal-bridge` / `hify-portal-signals-connector` / `google-drive-sovereign-sync`

2. **Create Individual Issue File (`issue_log/ISS-XXX.md`):**
   - Copy structure from `issue_log/_ISSUE_TEMPLATE.md`.
   - Include:
     - Exact **Observed Behaviour** (what the user saw) vs **Expected Behaviour**
     - **Steps to Reproduce**
     - **Suspected / Target Files** (`D:\AI Projects\Trading Log\Indian Stocks\src\...`)
     - **Ready-to-Send Team Prompt** (exact 1-sentence dispatch + acceptance criteria)

3. **Register in `issue_log/ISSUE_REGISTER.md`:**
   - Prepend/append the row to the Active Issues table (`ID | Stage | Severity | Status | Owner Team | Summary | File`).

4. **Dispatch to Respective Team (Simple Message):**
   - Tell the respective team/subagent:
     > *"Read `D:\AI Projects\Trading Log\Indian Stocks\issue_log\ISS-XXX.md` and fix the issue strictly inside `D:\AI Projects\Trading Log\Indian Stocks\`. Run `npm test`, `npx tsc --noEmit`, and `npm run build` after fixing."*

5. **Close & Log:**
   - Once `qa-validation-agent` confirms tests + `tsc` + `build` pass and the user re-verifies, update `Status` in `issue_log/ISS-XXX.md` and `issue_log/ISSUE_REGISTER.md` to `FIXED (Verified)` and have `session-historian` note it in `docs/PROGRESS_LOG.md`.
