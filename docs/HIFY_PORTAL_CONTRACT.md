# HIFY Tracker & Signals API Contract

> **Ownership & Write Boundary:** This contract is owned and served by the **Indian Stocks** module (`127.0.0.1:3020` / `/swing`). `D:\AI Projects\hify-tracker` is a **strictly read-only** consumer reference; do not modify `hify-tracker` files from this repository.

---

## 1. `POST /api/signals/promote`

Promotes an identified swing signal from HIFY Signals, TradingView Extension, or manual entry into the Indian Stocks **Opportunity Pool**, enriches it with Market Cap headroom and planned quantity via `scoreOpportunity(...)`, and optionally records a `SIGNAL_PROMOTE` journal note.

### Request Body (`application/json`)

| Field | Type | Required | Default | Validation / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `ticker` | `string` | **Yes** | — | Non-empty string; normalized via `normalizeBrokerSymbol` (strips `NSE:`/`BSE:`, `.NS`/`.BO`, `-EQ`). |
| `strategy` | `string` | **Yes** | — | Non-empty trimmed strategy name (e.g. `"ABCD"`, `"C-Scr"`). |
| `suggestedEntry` | `number \| null` | No | `null` | Positive finite number (`> 0`) or `null`. Persisted as `limitPrice`. |
| `suggestedTarget` | `number \| null` | No | `null` | Positive finite number (`> 0`) or `null`. Persisted as `targetPrice`. |
| `timeframe` | `string \| null` | No | `null` | Non-empty string (e.g. `"1D"`, `"1W"`) or `null`. Appended to `analysisNotes` / note metadata. |
| `accountId` | `AccountId` | No | `"KITE_SELF"` | One of `"KITE_SELF" \| "KITE_FATHER" \| "DHAN_FATHER"`. |
| `listUniverse` | `ListUniverse` | No | `"OTHER"` | One of `"F40" \| "E40" \| "S200" \| "OTHER"`. |
| `marketCapTier` | `MarketCapTier \| null` | No | `null` | One of `"LARGE" \| "MID" \| "SMALL" \| "MICRO" \| null`. |
| `source` | `SignalSource` | No | `"HIFY_SIGNALS"` | One of `"HIFY_SIGNALS" \| "TV_EXTENSION" \| "MANUAL"`. |
| `note` | `string \| null` | No | `""` | Optional string. When non-empty after trim, creates a `JournalNote` with `noteType: "SIGNAL_PROMOTE"`. |
| `tradeUuid` | `string \| null` | No | `sig:{ticker}:{timestamp}` | Optional non-empty string for idempotent updates. |

### Response (`201 Created` on insert, `200 OK` on existing `tradeUuid`)

```json
{
  "ok": true,
  "opportunity": {
    "tradeUuid": "sig:RELIANCE:1733124600000",
    "accountId": "KITE_SELF",
    "ticker": "RELIANCE",
    "listUniverse": "F40",
    "marketCapTier": "LARGE",
    "strategy": "ABCD",
    "limitPrice": 1280,
    "targetPrice": 1450,
    "source": "HIFY_SIGNALS"
  },
  "scored": {
    "referencePrice": 1280,
    "athFallPct": 0,
    "potentialGainPct": 13.28125,
    "pctToTrigger": 0,
    "executionHint": "WAIT_FOR_GTT",
    "cScr": 6.984375,
    "plannedQty": 39,
    "requiredCapitalInr": 49920,
    "capCheck": {
      "allowed": true,
      "reason": "OK",
      "remainingHeadroomInr": 50000
    },
    "existingExposureInr": 0,
    "isExistingTicker": false
  },
  "note": {
    "id": 1,
    "ticker": "RELIANCE",
    "tradeUuid": "sig:RELIANCE:1733124600000",
    "accountId": "KITE_SELF",
    "noteType": "SIGNAL_PROMOTE",
    "content": "[1D] Breakout retest near 20 EMA",
    "author": "HIFY_SIGNALS"
  }
}
```

### Error Responses
- `400 Bad Request`: `{ "ok": false, "error": "<validation message>" }`
- `500 Internal Server Error`: `{ "ok": false, "error": "Failed to promote signal." }`

---

## 2. `GET /api/portal/summary`

Returns a lightweight portfolio, opportunity, and trade summary for embedding the **Indian Swing** segment inside HIFY Tracker (`/journal` and `/signals`).

### Query Parameters

| Param | Required | Default | Values |
| :--- | :--- | :--- | :--- |
| `accountId` | No | `"ALL"` | `"ALL" \| "KITE_SELF" \| "KITE_FATHER" \| "DHAN_FATHER"` |

### Response (`200 OK`)

```json
{
  "ok": true,
  "segment": "INDIAN_SWING",
  "capitalAllocationMode": "CONSOLIDATED",
  "capitalBaseInr": 1000000,
  "availableCashInr": 350000,
  "deployedCostInr": 650000,
  "unrealizedPnlInr": 42500,
  "realizedPnlInr": 118000,
  "counts": {
    "opportunities": 12,
    "openTrades": 8,
    "closedTrades": 24,
    "dailyActions": 5
  },
  "topOpportunities": [],
  "recentClosedTrades": []
}
```

- `topOpportunities`: Top 5 opportunities sorted by `sortAndFitOpportunities(...)` (ATH fall % DESC, potential gain % DESC, trigger distance ASC, universe priority `F40 > E40 > S200 > OTHER`).
- `recentClosedTrades`: Latest 5 closed trades ordered by `sellDate` DESC, `createdAt` DESC.

### Error Responses
- `400 Bad Request`: `{ "ok": false, "error": "Invalid accountId. Expected ALL, KITE_SELF, KITE_FATHER, or DHAN_FATHER." }`
- `500 Internal Server Error`: `{ "ok": false, "error": "Failed to build portal summary." }`

---

## 3. Firebase Auth Token Handoff & Embedding Notes (`hify-tracker`)

1. **Local / Tailscale Topology (Current):**
   - Indian Stocks runs locally on `127.0.0.1:3020` and is exposed behind the Tailscale `/swing` route.
   - Because it is single-user local-first with SQLite storage (`data/indian_stocks_journal.db`), requests from local HIFY Tracker or Tailscale clients do not currently require a Firebase ID token header.
2. **Firebase Auth Token Handoff (Portal / Multi-User Bridge):**
   - In `hify-tracker` (`AuthContext.tsx`), authenticated users hold a Firebase `User` session (`onIdTokenChanged`).
   - When `hify-tracker` `/journal` or `/signals` calls `/swing/api/portal/summary` or `/swing/api/signals/promote` through a future authenticated gateway/reverse proxy, the caller should attach `Authorization: Bearer <firebaseIdToken>` obtained via `await user.getIdToken()`.
   - Any future server-side token verification must be implemented in the gateway or an explicit auth middleware inside `Indian Stocks` using `firebase-admin` / Google JWKS without hardcoding credentials.
3. **Embedding Contract for `hify-tracker`:**
   - **`/journal`:** Fetches `GET /api/portal/summary?accountId=ALL` to render the Indian Swing summary card (capital base, available cash, deployed cost, unrealized/realized P&L, counts, top 5 opportunities, and latest 5 closed trades) and links out to `/swing` for full non-FIFO lot management.
   - **`/signals`:** Sends `POST /api/signals/promote` with `{ ticker, strategy, suggestedEntry, suggestedTarget, timeframe, listUniverse, marketCapTier, source: "HIFY_SIGNALS", note }` and displays the returned `scored.plannedQty` and `scored.capCheck` headroom feedback inline.
