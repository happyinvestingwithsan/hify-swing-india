# Multi-Agent Execution Workflow — Indian Stocks

> **Core Principle:** Zero memory in chat. All state, decisions, and next-unit pointers live in `docs/IMPLEMENTATION_PLAN.md` and `docs/PROGRESS_LOG.md`. Any new chat or interrupted session resumes cleanly by reading `GEMINI.md` and lines `1–80` of `docs/PROGRESS_LOG.md`.

---

## 1. Mother-Chat Delegation Loop

For every unit `Uxx` in `docs/IMPLEMENTATION_PLAN.md`:
1. **Session Open:** `session-historian` reads `GEMINI.md` + `docs/PROGRESS_LOG.md` (lines `1–80`) and identifies the next pending unit.
2. **90% Confidence Check:** `product-owner` checks if any open question or ambiguity blocks `Uxx`. If `< 90%` sure, STOP and ask the user.
3. **Brief Generation (`prompt-agent`):** Convert `Uxx` into a crisp, minimal-token subagent prompt containing ONLY:
   * Exact files to read (with line ranges) and exact files to create/edit (strictly inside `D:\AI Projects\Trading Log\Indian Stocks\`).
   * Relevant domain/design skill to follow.
   * Verifiable acceptance criteria.
4. **UI Gate (`ui-ux-designer`):** Mandatory before any UI/chart unit (`U09`–`U15`) to lock layout, HIFY Gold tokens, and 3-tier disclosure.
5. **Implementation (`execution-agent`):** Executes the single atomic unit (`1–3` files).
6. **Verification (`qa-validation-agent` + `security-auditor-agent` / `reconciliation-auditor`):**
   * `qa-validation-agent` runs `npm test`, `npx tsc --noEmit`, `npm run build` as applicable.
   * `reconciliation-auditor` runs after importer/broker units (`U05`, `U16`).
   * `security-auditor-agent` runs after API/extension/Drive-sync units (`U17`–`U20`).
7. **Persist Progress (`session-historian`):** Prepend a timestamped (IST) entry to `docs/PROGRESS_LOG.md` with exact files changed, test counts, and the next pending unit `Uxx+1`.

---

## 2. Subagent Brief Template (Token-Efficient)
```text
Role: <skill-name>
Unit: <Uxx — Title>
Write Scope: ONLY D:\AI Projects\Trading Log\Indian Stocks\<exact target files>
Read-Only References: <exact paths & line ranges>
Requirements: <3-6 bullet points>
Acceptance Criteria: <exact test/build/output checks>
Escalate if < 90% sure.
```
