# Issue Register — Indian Stocks Trading Journal

> **Maintained by:** `issue-resolver` (`.agents/skills/issue-resolver/SKILL.md`)  
> **Rule:** Every manual testing issue gets a unique `ISS-XXX` ID, a dedicated instruction file in `issue_log/ISS-XXX.md`, and a single-line dispatch message for the responsible team to read that file and fix it.

---

## Status Legend
- `OPEN` — Logged from manual testing, awaiting team dispatch
- `IN_PROGRESS` — Assigned to respective team (`execution-agent` / `ui-ux-designer` / etc.)
- `READY_FOR_RETEST` — Code fixed & QA build/tests passed; awaiting user manual re-test
- `CLOSED` — Verified fixed by user

---

## Issue Register

| ID | Stage | Severity | Status | Owner Team | Summary | Instruction File |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ISS-001` | `Stage 2` | `P0-Blocker` | `CLOSED` | `reconciliation-auditor + execution-agent` | `SanSPF_latest.xlsx` default import returns 500 (`XLSX.readFile` in Next.js bundle) & parity table not shown | [ISS-001.md](ISS-001.md) |
| `ISS-002` | `Stage 3` | `P1-High` | `READY_FOR_RETEST` | `execution-agent + qa-validation-agent` | Refresh CMP does not flag failed ticker names (`Missing CMP: LTIM`) & `todayChangePct` uses `range=max` `chartPreviousClose` | [ISS-002.md](ISS-002.md) |
