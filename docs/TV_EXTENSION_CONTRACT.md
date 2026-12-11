# TradingView Extension API Contract (Drawer Page 3)

This document defines the read-only integration contract between **HIFY Indian Stocks** (`127.0.0.1:3020`) and the **TradingView Extension Drawer Page 3** (`D:\AI Projects\Trading Log\tradingview\extension\content.js`, `#hify-drawer-page-3` L7427–7452).

> **Boundary Note:** All routes documented here live inside `Indian Stocks/src/app/api/extension/`. Do **not** modify `D:\AI Projects\Trading Log\tradingview` from this repository.

---

## Base URL & Local Networking / CORS Notes

- **Local Base URL:** `http://127.0.0.1:3020` (or `http://localhost:3020`)
- **Tailscale One-Link Path:** `/swing/api/extension/...`
- **CORS / Chrome Extension Usage:**
  - TradingView Extension (`content.js` or background service worker `background.js`) runs on `https://www.tradingview.com`.
  - Chrome MV3 extensions should route `fetch("http://127.0.0.1:3020/api/extension/...")` through the extension's background service worker (with `host_permissions` for `http://127.0.0.1:3020/*` / `http://localhost:3020/*`) to avoid mixed-content blocks on HTTPS pages and bypass page-origin CORS restrictions.
  - Both endpoints return standard JSON (`Content-Type: application/json`) and never expose broker secrets or OAuth tokens.

---

## 1. `GET /api/extension/ticker`

Loads full non-FIFO position context, Market Cap headroom, active opportunities, and chronological remarks for the currently viewed TradingView chart symbol.

### Query Parameters

| Parameter | Required | Description |
| :--- | :--- | :--- |
| `symbol` | **Yes** | Raw or canonical symbol (e.g., `NSE:M&M`, `RELIANCE.NS`, `TCS-EQ`). Normalized via `normalizeBrokerSymbol`. |
| `accountId` | No | Filter by `KITE_SELF`, `KITE_FATHER`, `DHAN_FATHER`, or `ALL` (default). |

### Success Response (`200 OK`)

```json
{
  "ok": true,
  "symbol": "RELIANCE",
  "held": true,
  "capType": "LARGE",
  "list": "F40",
  "capLimitPct": 5,
  "allocatedPct": 2.4,
  "remainingPct": 2.6,
  "tradeCount": 2,
  "lineItems": [
    {
      "tradeUuid": "lot-uuid-1",
      "accountId": "KITE_SELF",
      "buyDate": "2026-01-15",
      "buyPrice": 1250,
      "qty": 20,
      "remainingQty": 20,
      "strategy": "ABCD",
      "targetPrice": 1450,
      "currentPnlInr": 1200,
      "currentPnlPct": 4.8
    }
  ],
  "consolidatedView": {
    "totalQty": 20,
    "weightedAvgPrice": 1250
  },
  "openOpportunities": [],
  "remarksHistory": [
    {
      "id": 12,
      "ticker": "RELIANCE",
      "tradeUuid": "opp-uuid-1",
      "accountId": "KITE_SELF",
      "noteType": "TV_EXTENSION_REMARK",
      "content": "Stage C pullback near 20EMA",
      "author": "TV_EXTENSION",
      "createdAt": "2026-02-01T09:15:00.000Z"
    }
  ]
}
```

### Error Responses

- `400 Bad Request`: Missing/empty `symbol` or invalid `accountId`.
- `500 Internal Server Error`: Generic `{ "ok": false, "error": "Failed to load extension ticker context." }`.

---

## 2. `POST /api/extension/opportunity`

Creates or updates an Opportunity Pool entry directly from Drawer Page 3 and optionally appends a `TV_EXTENSION_REMARK` note to `journal_notes` for immediate visibility in the Opportunity Pool and next week's chart review.

### Request Body (`application/json`)

| Field | Type | Required | Default / Validation |
| :--- | :--- | :--- | :--- |
| `symbol` | `string` | **Yes** | Normalized via `normalizeBrokerSymbol`. |
| `allocPct` | `number \| null` | No | Finite number in `(0, 100]`, or `null`. |
| `strategy` | `string` | No | Non-empty string (default `"ABCD"`). |
| `limitPrice` | `number \| null` | No | Positive finite number or `null`. |
| `targetPrice` | `number \| null` | No | Positive finite number or `null`. |
| `accountId` | `AccountId` | No | `"KITE_SELF"` \| `"KITE_FATHER"` \| `"DHAN_FATHER"` (default `"KITE_SELF"`). |
| `abcdStage` | `AbcdStage` | No | `"A"` \| `"B"` \| `"C"` \| `"D"` \| `"NONE"` (default `"NONE"`). |
| `listUniverse` | `ListUniverse` | No | `"F40"` \| `"E40"` \| `"S200"` \| `"OTHER"` (default `"OTHER"`). |
| `marketCapTier` | `MarketCapTier \| null` | No | `"LARGE"` \| `"MID"` \| `"SMALL"` \| `"MICRO"` \| `null` (default `null`). |
| `remark` | `string` | No | Trimmed string. When non-empty, appends a `JournalNote` with `noteType: "TV_EXTENSION_REMARK"`. |
| `tradeUuid` | `string` | No | Optional UUID to update an existing opportunity; auto-generated when omitted. |

> `source` is always forced to `"TV_EXTENSION"` server-side.

### Success Response (`201 Created` or `200 OK`)

```json
{
  "ok": true,
  "opportunity": {
    "tradeUuid": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "accountId": "KITE_SELF",
    "ticker": "RELIANCE",
    "companyName": "RELIANCE",
    "listUniverse": "F40",
    "marketCapTier": "LARGE",
    "abcdStage": "C",
    "strategy": "ABCD",
    "limitPrice": 1240,
    "targetPrice": 1450,
    "source": "TV_EXTENSION",
    "gttStatus": "NONE",
    "analysisNotes": "Alloc: 1% | Stage C pullback near 20EMA"
  },
  "note": {
    "id": 13,
    "ticker": "RELIANCE",
    "tradeUuid": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "accountId": "KITE_SELF",
    "noteType": "TV_EXTENSION_REMARK",
    "content": "Stage C pullback near 20EMA",
    "author": "TV_EXTENSION",
    "createdAt": "2026-02-01T09:20:00.000Z"
  },
  "allocPct": 1
}
```

### Error Responses

- `400 Bad Request`: Invalid JSON or failed field validation.
- `500 Internal Server Error`: Generic `{ "ok": false, "error": "Failed to persist extension opportunity." }`.
