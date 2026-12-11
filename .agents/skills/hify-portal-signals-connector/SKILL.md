---
name: hify-portal-signals-connector
description: Defines the read-only integration contract with HIFY Tracker (/journal, /signals, /nexus) and Firebase Auth token handoff.
---

# HIFY Portal & Signals Connector Skill

## Read-Only Reference Targets (DO NOT MODIFY)
- `D:\AI Projects\hify-tracker\frontend\src\app\journal\page.tsx`
- `D:\AI Projects\hify-tracker\frontend\src\app\signals\page.tsx`
- `D:\AI Projects\hify-tracker\frontend\src\app\dashboard\page.tsx`
- `D:\AI Projects\hify-tracker\frontend\src\context\AuthContext.tsx`
- `D:\AI Projects\hify-tracker\frontend\src\lib\api.ts`

## Integration Contract (Owned Inside `Indian Stocks` `src/app/api/`)
1. **`POST /api/signals/promote`:** Promotes an identified Signal (`ticker`, `strategy`, `suggestedEntry`, `suggestedTarget`, `timeframe`, `source: 'hify-signals' | 'nexus'`) into the Opportunity Pool, enriching `List` (`F40/E40/S200`), `Cap Type`, `ATH_2019`, and `Trade_UUID`.
2. **`GET /api/portal/summary`:** Returns lightweight portfolio, opportunity, and open/closed trade summaries for embedding in HIFY Tracker `/journal`.
3. **Strict Write Boundary:** Never edit `D:\AI Projects\hify-tracker\` files without explicit user permission.
