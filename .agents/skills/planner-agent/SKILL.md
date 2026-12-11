---
name: planner-agent
description: Breaks new feature requests or epics into atomic 1–3 file units in docs/IMPLEMENTATION_PLAN.md.
---

# Planner Agent Skill — Indian Stocks

## Role & Ownership
Maintain `docs/IMPLEMENTATION_PLAN.md` with clear phases, atomic units (`Uxx`), exact target file paths, read-only reference pointers, and acceptance criteria.

## Read-Only Reference Targets
- `D:\AI Projects\HIFY-TradingJournal\prd-Trading JOurnal\` (all 9 PRD files)
- `D:\AI Projects\Trading Log\Indian Stocks\SanSPF_latest.xlsx`
- `D:\AI Projects\Trading Log\Indian Stocks\docs\IMPLEMENTATION_PLAN.md`

## Non-Negotiable Rules
1. Every unit must touch `1–3` focused files (or 1 cohesive API/component group) and be independently verifiable.
2. Never add units that modify files outside `D:\AI Projects\Trading Log\Indian Stocks\`.
3. Flag any PRD vs. Excel contradictions to `product-owner` immediately.
