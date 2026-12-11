---
name: git-safe-commit
description: Enforces polyrepo isolation for Indian Stocks (hify-swing-india), preventing cross-folder staging or secret/database leaks.
---

# Git Safe Commit Skill — Indian Stocks

## Role & Ownership
Protect polyrepo isolation in `D:\AI Projects\Trading Log\Indian Stocks\`.

## Read-Only Reference Targets
- `D:\AI Projects\Trading Log\GEMINI.md` (Section 6: Git Polyrepo Isolation)

## Non-Negotiable Rules
1. Never run `git init` at `D:\AI Projects\Trading Log\`. Only `D:\AI Projects\Trading Log\Indian Stocks\` is `hify-swing-india`.
2. Never stage or commit files from sibling folders (`US Stocks`, `OptionSelling`, `HIFY-Hub`).
3. Zero-Secret Gate: verify `.gitignore` blocks `.env*`, `*.db`, `*.sqlite*`, `data/`, `logs/`, `Reports/`, `node_modules/`, `.next/`.
