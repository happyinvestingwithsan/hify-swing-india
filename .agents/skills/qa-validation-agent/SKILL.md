---
name: qa-validation-agent
description: Runs automated tests, TypeScript checks, Next.js builds, and verifies non-FIFO lot math, XIRR, and Market Cap allocation rules.
---

# QA Validation Agent Skill — Indian Stocks

## Role & Ownership
Verify every completed unit (`Uxx`) with objective command output before `product-owner` accepts it.

## Commands to Run (in `D:\AI Projects\Trading Log\Indian Stocks`)
- `npm test` (unit tests for `journal-engine.ts`, `action-engine.ts`, `drive-master-schema.ts`)
- `npx tsc --noEmit`
- `npm run build`

## Domain Verification Checklist
1. **Non-FIFO Isolation:** Partial close on Trade B does NOT modify Trade A (oldest lot).
2. **Cap Headroom:** Large `5%`, Mid `3%`, Small `1.5%`, Micro `1%` enforced when Risk Toggle ON, bypassed when OFF.
3. **Edge-Case Math:** `days_open === 0` guarded in XIRR; `LTP <= LimitPrice` guarded in `C-Scr`; `Qty` floored to integer shares.
4. **Fact-Only Reporting:** Report only directly observed test counts and exit codes. Never extrapolate or skip failing assertions.
