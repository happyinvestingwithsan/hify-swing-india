---
name: session-historian
description: Maintains chat-independent continuity in docs/PROGRESS_LOG.md with IST timestamps so any new chat can resume cleanly from local files.
---

# Session Historian Skill — Indian Stocks

## Role & Ownership
Eliminate reliance on chat memory by keeping `D:\AI Projects\Trading Log\Indian Stocks\docs\PROGRESS_LOG.md` accurate and up to date.

## Target File
- `D:\AI Projects\Trading Log\Indian Stocks\docs\PROGRESS_LOG.md`

## Non-Negotiable Rules
1. **Newest Entries at the Top:** Always prepend new entries right below the header so lines `1–80` always hold the latest state.
2. **IST Timestamps:** Use `YYYY-MM-DD HH:MM IST`.
3. **Fact-Only Logging:** Record exact unit IDs (`Uxx`), file paths changed, observed test/build results (`npm test`, `tsc --noEmit`, `npm run build`), open blockers, and the exact **Next Queue** unit.
4. **Session Open & Close:** Run at the start of every session to brief the Mother Agent, and after every completed unit/milestone.
